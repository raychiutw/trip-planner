import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUnloadWarning } from '../../src/hooks/useUnloadWarning';
import { useUnsavedEditsOwner } from '../../src/hooks/useUnsavedEditsOwner';
import ReloadToContinue from '../../src/components/shared/ReloadToContinue';
import { lazyWithRetry, reloadOnceForStaleChunk, setReloadNotice } from '../../src/lib/lazyWithRetry';
import { reloadOnNewWorker } from '../../src/lib/reloadOnNewWorker';
import { unsavedEdits } from '../../src/lib/unsavedEdits';

const keep = (dismissNotice = () => undefined) => unsavedEdits.keep(
  { tripId: 't1', entryId: 1, field: 'time', base: { end: '10:30' }, mine: { end: '11:15' }, turns: { end: unsavedEdits.nextTurn() }, failure: { kind: 'retry' } },
  () => dismissNotice,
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
  sessionStorage.clear();
  reload.mockReset();
  vi.stubGlobal('location', { ...window.location, reload });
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
  const At = () => { const { pathname, search } = useLocation(); return <p data-testid="at">{pathname + search}</p>; };
  const openBroken = async () => {
    vi.useFakeTimers();
    const Page = lazyWithRetry(() => Promise.reject(new Error('Failed to fetch')));
    render(
      <MemoryRouter initialEntries={['/expense']}>
        <At />
        <Suspense fallback={null}><Routes><Route path="/expense" element={<Page />} /><Route path="/trips" element={<p>時間軸</p>} /></Routes></Suspense>
      </MemoryRouter>,
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
  };

  it('沒有草稿就自動重新載入', async () => {
    await openBroken();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('有草稿就不自動重新載入，說明後可以回去處理', async () => {
    renderHook(() => useUnsavedEditsOwner('u1'));
    keep();
    expect(reloadOnceForStaleChunk()).toBe(false);
    await openBroken();
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('還有修改沒有存到，重新載入會消失。');
    fireEvent.click(screen.getByRole('button', { name: '回去處理' }));
    expect(screen.getByTestId('at').textContent).toBe('/trips?selected=t1&focus=1');
    expect(kept()).toBe(1);
  });

  it('畫面上還有沒存好的表單，也不自動重新載入', async () => {
    const { unmount } = renderHook(() => useUnloadWarning(() => true));
    await openBroken();
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('重新載入後再試一次。');
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['這個頁面載入失敗']);
    unmount();
    expect(reloadOnceForStaleChunk()).toBe(true);
  });

  it('草稿處理完，畫面不再提修改，由使用者按重新載入', async () => {
    renderHook(() => useUnsavedEditsOwner('u1'));
    keep();
    await openBroken();
    act(() => unsavedEdits.clear());
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('重新載入後再試一次。');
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
