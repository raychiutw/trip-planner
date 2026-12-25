import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { chooseFavorite, openFavoriteMenu, startSelecting } from './__helpers__/favorites';

const apiFetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
vi.mock('../../src/lib/apiClient', () => ({ apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init) }));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user: { id: 'u1' }, reload: () => {} }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'u1' }, reload: () => {} }) }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => <span data-testid="bottom-nav" /> }));

import PoiFavoritesPage from '../../src/pages/PoiFavoritesPage';

const makeRow = (id: number, over: Record<string, unknown> = {}) => ({
  id, poiId: id * 100, poiName: `POI ${id}`, poiAddress: '沖縄県那覇市', poiType: 'restaurant',
  favoritedAt: new Date(Date.UTC(2026, 3, 1) + id * 60_000).toISOString(), note: null, usages: [], ...over,
});
const ROWS = [
  makeRow(1, { poiName: '甲', poiType: 'attraction' }),
  makeRow(2, { poiName: '乙', poiAddress: '東京都渋谷区' }),
  makeRow(3, { poiName: '丙', usages: [{ tripId: 't' }, { tripId: 'u' }] }),
];

const realMatchMedia = window.matchMedia;
function setPhone(phone: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: phone && /max-width: (719|760)px/.test(query), media: query,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null,
  })) as typeof window.matchMedia;
}
async function renderPage(rows: unknown[] = ROWS, phone = false) {
  setPhone(phone);
  apiFetchMock.mockImplementation((path) => Promise.resolve(path === '/poi-favorites' ? rows : undefined));
  render(
    <MemoryRouter initialEntries={['/favorites']}>
      <Routes>
        <Route path="/favorites" element={<PoiFavoritesPage />} />
        <Route path="/favorites/:id/add-to-trip" element={<p>加入行程頁</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(cards().length).toBeGreaterThan(0));
}
const cards = () => [...document.querySelectorAll('[data-testid^="favorites-card-"]')].map((el) => Number(el.getAttribute('data-testid')!.replace('favorites-card-', '')));
const sortBy = (label: string) => {
  fireEvent.click(screen.getByTestId('favorites-more-trigger'));
  fireEvent.click(screen.getByRole('menuitemradio', { name: label, hidden: true }));
};

beforeEach(() => { apiFetchMock.mockReset(); });
afterEach(() => { window.matchMedia = realMatchMedia; });

describe('收藏排序（#1921）', () => {
  it('選單有四種排序，預設最近加入；選了就照著排並寫在清單上方', async () => {
    await renderPage();
    expect(cards()).toEqual([3, 2, 1]);
    fireEvent.click(screen.getByTestId('favorites-more-trigger'));
    const options = screen.getAllByRole('menuitemradio', { hidden: true });
    expect(options.map((o) => o.textContent)).toEqual(['最近加入', '最早加入', '名稱', '地區']);
    expect(options.map((o) => o.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false']);
    fireEvent.click(options[1]!);
    expect(cards()).toEqual([1, 2, 3]);
    expect(screen.getByTestId('favorites-section-header').textContent).toBe('最早加入 · 3 個地點');
  });

  it('排序、搜尋與篩選同時成立', async () => {
    await renderPage([...ROWS, makeRow(4, { poiName: '甲二', poiType: 'attraction' }), makeRow(5, { poiName: '甲三' })]);
    sortBy('最早加入');
    fireEvent.click(screen.getByTestId('favorites-type-attraction'));
    fireEvent.change(screen.getByTestId('favorites-search-input'), { target: { value: '甲' } });
    expect(cards()).toEqual([1, 4]);
    expect(screen.getByTestId('favorites-section-header').textContent).toBe('搜尋結果 · 2 個地點');
  });
});

describe('收藏清單的列（#1921）', () => {
  it('一列一筆，操作都在「…」：加入行程、選取｜移除', async () => {
    await renderPage();
    openFavoriteMenu(3);
    expect(screen.getAllByRole('menuitem', { hidden: true }).map((i) => i.textContent)).toEqual(['加入行程', '選取', '移除']);
    expect(screen.queryByTestId('favorites-check-3')).toBeNull();
    expect(screen.getByTestId('favorites-card-3').textContent).toContain('用於 2 個行程');
    fireEvent.click(screen.getByTestId('favorites-menu-add-3'));
    expect(screen.getByText('加入行程頁')).toBeTruthy();
  });
});

describe('收藏篩選（#1921）', () => {
  it('寬螢幕直接用標籤，標題列沒有篩選鈕', async () => {
    await renderPage();
    expect(screen.getByRole('group', { name: '景點類型篩選' })).toBeTruthy();
    expect(screen.getByRole('group', { name: '地區篩選' })).toBeTruthy();
    expect(screen.queryByTestId('favorites-filter-titlebar')).toBeNull();
  });

  it('手機從標題列膠囊開視窗選類型與地區，按套用才生效', async () => {
    await renderPage(ROWS, true);
    expect(screen.queryByTestId('favorites-type-row')).toBeNull();
    const filter = screen.getByTestId('favorites-filter-titlebar');
    expect(filter.closest('.tp-titlebar-group')).toBeTruthy();
    fireEvent.click(filter);
    const sheet = screen.getByRole('dialog', { name: '篩選收藏' });
    expect(within(within(sheet).getByRole('group', { name: '類型' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['全部', '餐廳', '景點', '購物', '住宿']);
    expect(within(within(sheet).getByRole('group', { name: '地區' })).getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual(['全部 3', '沖繩 2', '東京 1']);
    fireEvent.click(within(sheet).getByRole('button', { name: '餐廳' }));
    fireEvent.click(within(sheet).getByRole('radio', { name: /沖繩/ }));
    expect(cards()).toEqual([3, 2, 1]);
    fireEvent.click(within(sheet).getByRole('button', { name: '套用' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(cards()).toEqual([3]);
    expect(screen.getByTestId('favorites-filter-titlebar').getAttribute('aria-label')).toBe('篩選，已套用餐廳、沖繩');
    expect(within(screen.getByRole('group', { name: '套用中的篩選' })).getAllByRole('button')).toHaveLength(2);
  });

  it('重設把兩種條件都改回全部', async () => {
    await renderPage(ROWS, true);
    fireEvent.click(screen.getByTestId('favorites-filter-titlebar'));
    expect((screen.getByRole('button', { name: '重設' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '景點' }));
    fireEvent.click(screen.getByRole('radio', { name: /東京/ }));
    fireEvent.click(screen.getByRole('button', { name: '重設' }));
    fireEvent.click(screen.getByRole('button', { name: '套用' }));
    expect(cards()).toEqual([3, 2, 1]);
    expect(screen.queryByRole('group', { name: '套用中的篩選' })).toBeNull();
  });
});

describe('收藏多選（#1921）', () => {
  it('從「…」開始選取：標題列換成全選與完成，底部分頁讓位；完成後全部還原', async () => {
    await renderPage();
    startSelecting();
    expect(screen.getByRole('heading', { level: 1, name: '選取收藏' })).toBeTruthy();
    expect(screen.queryByTestId('bottom-nav')).toBeNull();
    expect((screen.getByTestId('favorites-delete-selected') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('favorites-check-2'));
    fireEvent.click(screen.getByRole('button', { name: '全選' }));
    expect(screen.getByTestId('favorites-toolbar').textContent).toContain('已選 3 個');
    fireEvent.click(screen.getByRole('button', { name: '取消全選' }));
    expect(screen.getByTestId('favorites-toolbar').textContent).toContain('已選 0 個');
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(screen.queryByTestId('favorites-toolbar')).toBeNull();
    expect(screen.getByTestId('bottom-nav')).toBeTruthy();
    startSelecting();
    expect(screen.getByTestId('favorites-toolbar').textContent).toContain('已選 0 個');
  });

  it('從某一列的「選取」開始，那一筆先勾好；移除完離開多選', async () => {
    await renderPage();
    chooseFavorite(2);
    expect((screen.getByTestId('favorites-check-2') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByTestId('favorites-delete-selected'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(cards()).toEqual([3, 1]));
    expect(screen.queryByTestId('favorites-toolbar')).toBeNull();
  });

  it('手機多選時仍可換篩選，選到的跨篩選保留', async () => {
    await renderPage(ROWS, true);
    chooseFavorite(1);
    fireEvent.click(screen.getByRole('button', { name: '篩選' }));
    fireEvent.click(screen.getByRole('button', { name: '餐廳' }));
    fireEvent.click(screen.getByRole('button', { name: '套用' }));
    expect(screen.getByTestId('favorites-toolbar').textContent).toContain('已選 1 個（含目前未顯示的 1 個）');
  });

  it('按住 Shift 點另一列，選到中間整段', async () => {
    await renderPage([1, 2, 3, 4, 5].map((id) => makeRow(id)));
    chooseFavorite(4);
    fireEvent.click(screen.getByTestId('favorites-check-2'), { shiftKey: true });
    expect(screen.getByTestId('favorites-toolbar').textContent).toContain('已選 3 個');
  });

  it('從「…」移除一筆時，處理中標在那一列', async () => {
    await renderPage();
    apiFetchMock.mockImplementation(() => new Promise(() => {}));
    openFavoriteMenu(2);
    fireEvent.click(screen.getByTestId('favorites-menu-remove-2'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(screen.getByTestId('favorites-card-2').textContent).toContain('移除中…');
    expect(screen.getByTestId('favorites-card-1').textContent).not.toContain('移除中…');
  });
});

describe('超過 200 筆分頁（#1921）', () => {
  const many = Array.from({ length: 241 }, (_, i) => makeRow(i + 1));
  const summary = () => screen.getByTestId('favorites-page-summary').textContent;
  const next = () => fireEvent.click(screen.getByRole('button', { name: '下一頁' }));

  it('每頁 24 筆，寫出範圍與頁數，最後一頁到得了', async () => {
    await renderPage(many);
    expect(cards()).toHaveLength(24);
    expect(summary()).toBe('1-24 / 241第 1 / 11 頁');
    for (let i = 0; i < 10; i++) next();
    expect(summary()).toBe('241-241 / 241第 11 / 11 頁');
    expect(cards()).toEqual([1]);
    expect((screen.getByRole('button', { name: '下一頁' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('換排序、篩選或搜尋回到第一頁；排序是對全部收藏排', async () => {
    await renderPage(many);
    next();
    sortBy('最早加入');
    expect(summary()).toContain('第 1 / 11 頁');
    expect(cards().slice(0, 3)).toEqual([1, 2, 3]);
  });

  it('移除最後一頁僅有的一筆後，停在新的最後一頁', async () => {
    await renderPage(many);
    for (let i = 0; i < 10; i++) next();
    openFavoriteMenu(1);
    fireEvent.click(screen.getByTestId('favorites-menu-remove-1'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(summary()).toBe('217-240 / 240第 10 / 10 頁'));
    expect(cards()).toHaveLength(24);
  });
});
