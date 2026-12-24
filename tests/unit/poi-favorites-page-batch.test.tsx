/**
 * PoiFavoritesPage batch flow delete-only test (DUC1 sign-off)
 *
 * 對齊 DESIGN.md L639-643 「Batch flow（DUC1 sign-off — delete-only）」：
 *   - 多選時只有「全選 / 完成 / 移除」三 action（#1921：全選與完成在標題列）
 *   - SHALL NOT 含 batch add-to-trip button
 *   - 每一列「…」的「加入行程」是唯一 add-to-trip 入口
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const apiFetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init),
}));

vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ user: { id: 'u1', email: 'ray@x.com' }, reload: () => {} }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { id: 'u1', email: 'ray@x.com' }, reload: () => {} }),
}));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => vi.fn() };
});

import { chooseFavorite, openFavoriteMenu } from './__helpers__/favorites';
import PoiFavoritesPage from '../../src/pages/PoiFavoritesPage';

function makeRow(id: number) {
  return {
    id,
    poiId: id * 100,
    poiName: `POI ${id}`,
    poiAddress: 'addr',
    poiType: 'restaurant',
    poiRegion: '沖繩',
    favoritedAt: '2026-04-01T00:00:00Z',
    note: null,
    usages: [],
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/favorites']}>
      <PoiFavoritesPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  apiFetchMock.mockReset();
  window.scrollTo = vi.fn();
});

describe('PoiFavoritesPage — batch flow delete-only (DUC1)', () => {
  it('toolbar SHALL NOT 含 batch add-to-trip button', async () => {
    apiFetchMock.mockResolvedValue([makeRow(1), makeRow(2)]);
    renderPage();
    await waitFor(() => expect(screen.getByTestId('favorites-card-1')).toBeTruthy());
    chooseFavorite(1);
    const toolbar = screen.getByTestId('favorites-toolbar');
    // SHALL NOT 含 batch add-to-trip
    expect(toolbar.querySelector('[data-testid="favorites-add-to-trip-batch"]')).toBeNull();
    // 也不該含舊版「加入行程」batch button (rid of TripPickerPopover trigger)
    expect(toolbar.textContent).not.toContain('加入行程');
  });

  it('多選時只有「全選 / 完成 / 移除」三 action', async () => {
    apiFetchMock.mockResolvedValue([makeRow(1), makeRow(2)]);
    renderPage();
    await waitFor(() => expect(screen.getByTestId('favorites-card-1')).toBeTruthy());
    chooseFavorite(1);
    expect(screen.getByTestId('favorites-select-all')).toBeTruthy();
    expect(screen.getByTestId('favorites-select-done')).toBeTruthy();
    expect(screen.getByTestId('favorites-toolbar').querySelectorAll('button')).toHaveLength(1);
    expect(screen.getByTestId('favorites-delete-selected')).toBeTruthy();
  });

  it('「全選」action 一鍵選全部 visible filter 結果', async () => {
    apiFetchMock.mockResolvedValue([makeRow(1), makeRow(2), makeRow(3)]);
    renderPage();
    await waitFor(() => expect(screen.getByTestId('favorites-card-1')).toBeTruthy());
    chooseFavorite(1);
    fireEvent.click(screen.getByTestId('favorites-select-all'));
    expect((screen.getByTestId('favorites-check-1') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('favorites-check-2') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('favorites-check-3') as HTMLInputElement).checked).toBe(true);
  });

  it('加入行程只在每一列的「…」，一次加入一筆', async () => {
    apiFetchMock.mockResolvedValue([makeRow(1), makeRow(2)]);
    renderPage();
    await screen.findByTestId('favorites-card-1');
    openFavoriteMenu(1);
    expect(screen.getByTestId('favorites-menu-add-1').textContent).toBe('加入行程');
    chooseFavorite(1);
    expect(screen.queryByTestId('favorites-menu-add-1')).toBeNull();
    expect(screen.getByTestId('favorites-page').textContent).not.toContain('加入行程');
  });

  it('跨篩選選取後，全選只加入目前結果，確認框列出完整操作集合', async () => {
    apiFetchMock.mockResolvedValue([
      { ...makeRow(1), poiName: '沖繩餐廳', poiType: 'restaurant' },
      { ...makeRow(2), poiName: '沖繩海灘', poiType: 'attraction' },
      { ...makeRow(3), poiName: '沖繩公園', poiType: 'attraction' },
    ]);
    renderPage();
    await screen.findByTestId('favorites-card-1');
    chooseFavorite(1);
    fireEvent.click(screen.getByTestId('favorites-type-attraction'));
    fireEvent.click(screen.getByTestId('favorites-check-2'));
    fireEvent.click(screen.getByTestId('favorites-select-all'));
    expect(screen.getByTestId('favorites-toolbar').textContent).toContain('已選 3 個');
    fireEvent.click(screen.getByTestId('favorites-delete-selected'));
    const dialog = screen.getByTestId('confirm-modal');
    expect(dialog.textContent).toContain('確定移除 3 筆收藏？');
    expect(screen.getByTestId('confirm-modal-confirm').textContent).toContain('移除');
    expect(dialog.textContent).toContain('沖繩餐廳');
    expect(dialog.textContent).toContain('沖繩海灘');
    expect(dialog.textContent).toContain('沖繩公園');
  });

  it('部分移除成功只保留失敗項，重試不重送已成功項', async () => {
    const rows = [makeRow(1), makeRow(2), makeRow(3)];
    let failTwo = true;
    apiFetchMock.mockImplementation((path, init) => {
      if (path === '/poi-favorites') return Promise.resolve(rows);
      if (init?.method === 'DELETE' && path === '/poi-favorites/2' && failTwo) {
        return Promise.reject(new Error('503'));
      }
      return Promise.resolve(undefined);
    });
    renderPage();
    await screen.findByTestId('favorites-card-1');
    chooseFavorite(1);
    fireEvent.click(screen.getByTestId('favorites-select-all'));
    fireEvent.click(screen.getByTestId('favorites-delete-selected'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => {
      expect(screen.queryByTestId('favorites-card-1')).toBeNull();
      expect(screen.queryByTestId('favorites-card-3')).toBeNull();
      expect((screen.getByTestId('favorites-check-2') as HTMLInputElement).checked).toBe(true);
    });
    expect(screen.getByTestId('favorites-toolbar').textContent).toContain('已選 1 個');
    expect(screen.getByTestId('confirm-modal').textContent).toContain('1 個收藏移除失敗');
    expect(screen.getByTestId('confirm-modal').textContent).toContain('POI 2');
    failTwo = false;
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(screen.getByTestId('favorites-empty')).toBeTruthy());
    const deletes = apiFetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE').map(([path]) => path);
    expect(deletes).toEqual([
      '/poi-favorites/1', '/poi-favorites/2', '/poi-favorites/3', '/poi-favorites/2',
    ]);
  });

  it('伺服器確認前保留收藏，等待時不能重複提交', async () => {
    let completeDelete: (() => void) | undefined;
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([makeRow(1)]);
      return new Promise<void>((resolve) => { completeDelete = resolve; });
    });
    renderPage();
    await screen.findByTestId('favorites-card-1');
    chooseFavorite(1);
    fireEvent.click(screen.getByTestId('favorites-delete-selected'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(screen.getByTestId('favorites-card-1')).toBeTruthy();
    expect(screen.getByTestId('favorites-delete-selected').hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('favorites-delete-selected'));
    expect(apiFetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(1);
    completeDelete?.();
    await waitFor(() => expect(screen.getByTestId('favorites-empty')).toBeTruthy());
  });

  it('批次處理期間宣告數量並停用所有卡片操作', async () => {
    let completeDelete: (() => void) | undefined;
    apiFetchMock.mockImplementation((path) => path === '/poi-favorites'
      ? Promise.resolve([makeRow(1), makeRow(2)])
      : new Promise<void>((resolve) => { completeDelete = resolve; }));
    renderPage();
    await screen.findByTestId('favorites-card-1');
    chooseFavorite(1);
    fireEvent.click(screen.getByTestId('favorites-delete-selected'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(screen.getByTestId('favorites-toolbar').textContent).toContain('移除中 1 筆');
    expect(screen.getByTestId('favorites-toolbar').querySelector('[aria-live="polite"]')).toBeTruthy();
    expect(screen.queryByTestId('favorites-more-2')).toBeNull();
    expect(screen.getByTestId('favorites-check-2').hasAttribute('disabled')).toBe(true);
    completeDelete?.();
    await waitFor(() => expect(screen.queryByTestId('favorites-card-1')).toBeNull());
  });
});
