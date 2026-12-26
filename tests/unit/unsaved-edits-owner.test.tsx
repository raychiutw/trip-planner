import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { Suspense, type ComponentType, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUnloadWarning } from '../../src/hooks/useUnloadWarning';
import { useUnsavedEditsOwner } from '../../src/hooks/useUnsavedEditsOwner';
import ReloadToContinue from '../../src/components/shared/ReloadToContinue';
import { lazyWithRetry, reloadOnceForStaleChunk, setReloadNotice } from '../../src/lib/lazyWithRetry';
import { reloadOnNewWorker } from '../../src/lib/reloadOnNewWorker';
import { dismissToast, getToasts, resetToasts, showToast } from '../../src/lib/toastBus';
import { unsavedEdits, type UnsavedEdit } from '../../src/lib/unsavedEdits';
import { InsideShell } from '../../src/contexts/InsideShellContext';

const keep = (over: Partial<UnsavedEdit<'time'>> = {}) => unsavedEdits.keep(
  { tripId: 't1', entryId: 1, name: '首里城', field: 'time', base: { end: '10:30' }, mine: { end: '11:15' }, turns: { end: unsavedEdits.nextTurn() }, failure: { kind: 'retry' }, ...over },
  () => {
    const id = showToast('沒有存到', 'error');
    return () => dismissToast(id);
  },
);
const kept = () => unsavedEdits.ofTrip('t1').length;
const closing = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

setReloadNotice(ReloadToContinue);

const reload = vi.fn();
beforeEach(() => {
  unsavedEdits.clear();
  resetToasts();
  sessionStorage.clear();
  reload.mockReset();
  vi.stubGlobal('location', { ...window.location, reload });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('較早輸入的比較晚存好：中間輸入的失敗仍算舊的，不留下', () => {
  const target = { tripId: 't1', entryId: 1, field: 'time' } as const;
  const [first, second, third] = [unsavedEdits.nextTurn(), unsavedEdits.nextTurn(), unsavedEdits.nextTurn()];
  unsavedEdits.saved(target, { end: third });
  unsavedEdits.saved(target, { end: first });
  unsavedEdits.keep({ ...target, base: {}, mine: { end: '11:15' }, turns: { end: second }, failure: { kind: 'retry' } }, () => () => undefined);
  expect(kept()).toBe(0);
});

describe('useUnsavedEditsOwner', () => {
  it('確認帳號時留著沒存到的草稿，換帳號才清掉', () => {
    const { rerender } = renderHook(({ userId }) => useUnsavedEditsOwner(userId), { initialProps: { userId: 'u1' as string | undefined } });
    keep();
    rerender({ userId: undefined });
    rerender({ userId: 'u1' });
    expect(kept()).toBe(1);
    rerender({ userId: 'u2' });
    expect(kept()).toBe(0);
  });

  it('有沒存到的草稿時，重新整理或關閉分頁會先提醒；處理完就不提醒', () => {
    renderHook(() => useUnsavedEditsOwner('u1'));
    expect(closing()).toBe(false);
    keep();
    expect(closing()).toBe(true);
    unsavedEdits.take(unsavedEdits.first()!);
    expect(closing()).toBe(false);
  });
});

describe('頁面載入失敗要重新載入時', () => {
  let go: (path: string) => void;
  const At = () => {
    go = useNavigate();
    const { pathname, search } = useLocation();
    return <p data-testid="at">{pathname + search}</p>;
  };
  const Bare = ({ children }: { children: ReactNode }) => children;
  const openBroken = async (path = '/expense', Around: ComponentType<{ children: ReactNode }> = Bare) => {
    vi.useFakeTimers();
    renderHook(() => useUnsavedEditsOwner('u1'));
    const Page = lazyWithRetry(() => Promise.reject(new Error('Failed to fetch')));
    render(
      <MemoryRouter initialEntries={[path]}>
        <At />
        <Suspense fallback={null}><Routes><Route path="/trips" element={<p>時間軸</p>} /><Route path="/map" element={<p>地圖頁</p>} /><Route path="*" element={<Around><Page /></Around>} /></Routes></Suspense>
      </MemoryRouter>,
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
  };

  it('沒有草稿就自動重新載入', async () => {
    await openBroken();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('有草稿就不自動重新載入，說明後可以回去處理', async () => {
    keep();
    await openBroken();
    expect(reloadOnceForStaleChunk()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('「首里城」的時間還沒有存到。先回去處理，重新載入會讓它消失。');
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['這個頁面載入失敗']);
    expect(primary()).toEqual(['回去處理']);
    fireEvent.click(screen.getByRole('button', { name: '回去處理' }));
    expect(screen.getByTestId('at').textContent).toBe('/trips?selected=t1&focus=1');
    expect(kept()).toBe(1);
  });

  const primary = () => [...document.querySelectorAll('[data-testid="reload-to-continue"] .tp-btn-primary')].map((b) => b.textContent);
  const explained = () => screen.getByRole('alert').querySelector('p')!.textContent;
  const nav = () => ({ sidebar: !!document.querySelector('.app-shell-sidebar'), tabs: !!document.querySelector('.app-shell-bottom-nav') });

  it('備註、不知道名稱、有多筆：說法照實際情況', async () => {
    keep({ entryId: 2, name: undefined });
    await openBroken();
    expect(explained()).toBe('停留點的時間還沒有存到。先回去處理，重新載入會讓它消失。');
    act(() => {
      unsavedEdits.clear();
      unsavedEdits.keep({ tripId: 't1', entryId: 1, name: '首里城', field: 'note', poiId: 11, base: {}, mine: { note: '甲' }, turns: { note: unsavedEdits.nextTurn() }, failure: { kind: 'retry' } }, () => () => undefined);
    });
    expect(explained()).toBe('「首里城」的備註還沒有存到。先回去處理，重新載入會讓它消失。');
    act(() => keep());
    expect(explained()).toBe('還有 2 筆修改沒有存到。先回去處理，重新載入會讓它們消失。');
  });

  it.each(['/expense', '/trip/t1/map', '/trip/t1/notes/reservations', '/account/sessions', '/developer/apps/new', '/add-to-trip', '/settings/appearance'])('%s：保留側欄與分頁列', async (path) => {
    keep();
    await openBroken(path);
    expect(nav()).toEqual({ sidebar: true, tabs: true });
  });

  it.each(['/', '/login', '/login/forgot', '/signup/check-email', '/auth/verify-email', '/oauth/authorize', '/invite', '/privacy', '/s/abc', '/trip/t1/print'])('%s：本來就沒有導覽，維持沒有', async (path) => {
    keep();
    await openBroken(path);
    expect(nav()).toEqual({ sidebar: false, tabs: false });
    expect(screen.getByRole('button', { name: '回去處理' })).toBeTruthy();
  });

  it('頁面裡的一塊載入失敗：不再包一層導覽，也不多一個 h1', async () => {
    keep();
    await openBroken('/expense', InsideShell);
    expect(nav()).toEqual({ sidebar: false, tabs: false });
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: '這個頁面載入失敗' })).toBeTruthy();
  });

  it('操作視窗載入失敗：在視窗裡說明，標題不是另一個 h1', async () => {
    keep();
    await openBroken('/trips/new', ({ children }) => <InsideShell kind="sheet">{children}</InsideShell>);
    expect(within(screen.getByRole('dialog', { name: '載入失敗' })).getByRole('button', { name: '回去處理' })).toBeTruthy();
    expect(nav()).toEqual({ sidebar: false, tabs: false });
  });

  it('行程主區載入失敗：說明放在主區裡', () => {
    keep();
    const portalNode = document.body.appendChild(document.createElement('div'));
    render(<MemoryRouter><ReloadToContinue usePortalMain portalNode={portalNode} /></MemoryRouter>);
    expect(within(portalNode).getByRole('button', { name: '回去處理' })).toBeTruthy();
    expect(nav()).toEqual({ sidebar: false, tabs: false });
    portalNode.remove();
  });

  it('畫面已經說明就不另外通知；到別頁才通知；回去處理時只有要回去的停留點不通知', async () => {
    keep();
    expect(getToasts()).toHaveLength(1);
    await openBroken();
    expect(getToasts()).toHaveLength(0);
    act(() => keep({ entryId: 2 }));
    expect(getToasts()).toHaveLength(0);
    await act(async () => go('/map'));
    expect(getToasts()).toHaveLength(2);
    resetToasts();
    await act(async () => go('/expense'));
    fireEvent.click(screen.getByRole('button', { name: '回去處理' }));
    await act(async () => undefined);
    expect(getToasts()).toHaveLength(1);
    expect(kept()).toBe(2);
  });

  it('兩個行程各有一筆沒存到：回去處理其中一筆，另一筆照常通知，離開後還在', async () => {
    const say = (what: string) => () => {
      const id = showToast(what, 'error');
      return () => dismissToast(id);
    };
    const edit = (tripId: string): UnsavedEdit<'time'> => ({ tripId, entryId: 1, field: 'time', base: { end: '10:30' }, mine: { end: '11:15' }, turns: { end: unsavedEdits.nextTurn() }, failure: { kind: 'retry' } });
    unsavedEdits.keep(edit('t1'), say('t1 沒有存到'));
    unsavedEdits.keep(edit('t2'), say('t2 沒有存到'));
    await openBroken();
    fireEvent.click(screen.getByRole('button', { name: '回去處理' }));
    await act(async () => undefined);
    expect(screen.getByTestId('at').textContent).toBe('/trips?selected=t1&focus=1');
    expect(getToasts().map((t) => t.message)).toEqual(['t2 沒有存到']);
    await act(async () => go('/map'));
    expect(getToasts().map((t) => t.message)).toEqual(['t2 沒有存到']);
  });

  it('畫面上還有沒存好的表單，也不自動重新載入', async () => {
    const { unmount } = renderHook(() => useUnloadWarning(() => true));
    await openBroken();
    expect(reload).not.toHaveBeenCalled();
    expect(explained()).toBe('還有修改沒有存到，重新載入會讓它消失。');
    expect(primary()).toEqual([]);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['這個頁面載入失敗']);
    unmount();
    expect(reloadOnceForStaleChunk()).toBe(true);
  });

  it('草稿處理完，畫面不再提修改，由使用者按重新載入', async () => {
    keep();
    await openBroken();
    act(() => unsavedEdits.clear());
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    expect(explained()).toBe('重新載入後再試一次。');
    expect(primary()).toEqual(['重新載入']);
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '重新載入' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('網站更新後自動重新載入', () => {
  const worker = (controller: object | null) => {
    const target = Object.assign(new EventTarget(), { controller });
    reloadOnNewWorker(target as unknown as ServiceWorkerContainer);
    return () => target.dispatchEvent(new Event('controllerchange'));
  };

  it('只重新載入一次；第一次安裝不用', () => {
    worker(null)();
    expect(reload).not.toHaveBeenCalled();
    const updated = worker({});
    updated();
    updated();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('有沒存到的草稿就不重新載入', () => {
    renderHook(() => useUnsavedEditsOwner('u1'));
    const updated = worker({});
    keep();
    updated();
    expect(reload).not.toHaveBeenCalled();
    unsavedEdits.clear();
    updated();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
