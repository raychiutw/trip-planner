import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const apiFetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
vi.mock('../../src/lib/apiClient', () => ({ apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init) }));
vi.mock('../../src/components/shared/Toast', () => ({ default: () => null, showToast: vi.fn() }));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'u1' } }) }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

import ExplorePage from '../../src/pages/ExplorePage';
import { showToast } from '../../src/components/shared/Toast';
import { ApiError } from '../../src/lib/errors';

const poi = (place_id: string) => ({ place_id, name: place_id, address: 'addr', lat: 1, lng: 2, category: 'cafe' });

let observe: ((entries: { isIntersecting: boolean }[]) => void) | undefined;
beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(showToast).mockClear();
  apiFetchMock.mockReset();
  apiFetchMock.mockImplementation((path) => path === '/poi-favorites' ? Promise.resolve([]) : Promise.resolve({ results: [] }));
  class Observer {
    constructor(callback: typeof observe) { observe = callback; }
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', Observer);
});

async function open() {
  const page = render(<MemoryRouter><ExplorePage /></MemoryRouter>);
  await waitFor(() => expect(screen.getByTestId('explore-search-status').textContent).toBe(''));
  return page;
}

function search(q: string) {
  fireEvent.change(screen.getByTestId('explore-search-input'), { target: { value: q } });
  fireEvent.keyDown(screen.getByTestId('explore-search-input'), { key: 'Enter' });
}

/**
 * 觸發「哨兵進入視野」並重試到 check 成立。`observe` 指向最後建出的 observer，但
 * ExplorePage 的 effect 會在 nextPageToken 等變動後重建它；`findByText` 看到 DOM 時
 * effect 可能還沒 flush，第一次呼叫落在舊 closure（nextPageToken 為 null）上會無作用。
 * loadMorePendingRef 擋重入，所以重複呼叫是安全的。
 */
async function loadMoreUntil(check: () => void) {
  await waitFor(async () => {
    await act(async () => { observe?.([{ isIntersecting: true }]); });
    check();
  });
}

describe('Explore search recovery', () => {
  it('keeps the visible query results when a new search fails', async () => {
    let secondCalls = 0;
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')] });
      if (path.includes('q=second')) return ++secondCalls === 1
        ? Promise.reject(new Error('offline')) : Promise.resolve({ results: [poi('second')] });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    search('second');
    await waitFor(() => expect(screen.getByTestId('explore-search-status').textContent).toBe(''));
    expect(screen.getByText('first')).toBeTruthy();
    expect((screen.getByTestId('explore-search-input') as HTMLInputElement).value).toBe('second');
    expect(screen.getByRole('alert').textContent).toContain('仍顯示先前結果');
    fireEvent.click(screen.getByRole('button', { name: '重新搜尋' }));
    await screen.findByText('second');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('distinguishes failed first search from a successful empty result', async () => {
    apiFetchMock.mockImplementation((path) => path === '/poi-favorites' ? Promise.resolve([])
      : Promise.reject(new Error('offline')));
    await open();
    expect(screen.getByText('搜尋暫時失敗')).toBeTruthy();
    expect(screen.queryByText('試試這些')).toBeNull();
  });

  it('shows the maps quota message in the toast and the inline error when search is unavailable', async () => {
    const quota = new ApiError('MAPS_QUOTA_EXHAUSTED', 503, '本月查詢額度已用完', { error: { code: 'MAPS_QUOTA_EXHAUSTED', message: '本月查詢額度已用完', reason: 'monthly_limit', resumeAt: '2027-01-01T08:00:00.000Z', resumeDate: '2027-01-01' } });
    let secondCalls = 0;
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')] });
      if (path.includes('q=second')) return ++secondCalls === 1 ? Promise.reject(quota) : Promise.resolve({ results: [poi('second')] });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    search('second');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('本月查詢額度已用完，1 月 1 日恢復'));
    expect(showToast).toHaveBeenCalledWith('本月查詢額度已用完，1 月 1 日恢復', 'error', 3000);
    fireEvent.click(screen.getByRole('button', { name: '重新搜尋' }));
    await screen.findByText('second');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the maps quota message when the first search is unavailable', async () => {
    apiFetchMock.mockImplementation((path) => path === '/poi-favorites' ? Promise.resolve([])
      : Promise.reject(new ApiError('MAPS_LOCKED', 503, undefined, { error: { code: 'MAPS_LOCKED', message: '地圖查詢暫停中，請稍後再試' } })));
    await open();
    expect(screen.getByText('地圖查詢暫停中，請稍後再試')).toBeTruthy();
  });

  it('keeps prior pages after load-more failure and retries the same cursor on request', async () => {
    let pageCalls = 0;
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path.includes('pageToken=next')) {
        pageCalls++;
        return pageCalls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve({ results: [poi('second')] });
      }
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')], nextPageToken: 'next' });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    await loadMoreUntil(() => { screen.getByRole('button', { name: /重試載入更多/ }); });
    const retry = screen.getByRole('button', { name: /重試載入更多/ });
    expect(screen.getByText('first')).toBeTruthy();
    expect(pageCalls).toBe(1);
    fireEvent.click(retry);
    await screen.findByText('second');
    expect(pageCalls).toBe(2);
    expect(screen.getAllByText('first')).toHaveLength(1);
  });

  it('does not mix a late page from another search into current results', async () => {
    let finishPage!: (value: unknown) => void;
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path.includes('pageToken=next')) return new Promise((resolve) => { finishPage = resolve; });
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')], nextPageToken: 'next' });
      if (path.includes('q=second')) return Promise.resolve({ results: [poi('second')] });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    await loadMoreUntil(() => expect(finishPage).toBeTypeOf('function'));
    search('second');
    await screen.findByText('second');
    await act(async () => { finishPage({ results: [poi('stale')] }); });
    await waitFor(() => expect(screen.queryByText('stale')).toBeNull());
    expect(screen.queryByText('first')).toBeNull();
  });

  it('clears an aborted page spinner when the replacement search fails', async () => {
    apiFetchMock.mockImplementation((path, init) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path.includes('pageToken=next')) return new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')], nextPageToken: 'next' });
      if (path.includes('q=second')) return Promise.reject(new Error('offline'));
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    await loadMoreUntil(() => { screen.getByText('載入更多…'); });
    search('second');
    await waitFor(() => expect(screen.getByTestId('explore-search-status').textContent).toBe(''));
    expect(screen.getByText('first')).toBeTruthy();
    expect(screen.queryByText('載入更多…')).toBeNull();
  });

  it('paginates the displayed search even after the input is edited and deduplicates overlapping places', async () => {
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path.includes('pageToken=next')) return Promise.resolve({ results: [poi('first'), poi('second')] });
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')], nextPageToken: 'next' });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    fireEvent.change(screen.getByTestId('explore-search-input'), { target: { value: 'unsent' } });
    await loadMoreUntil(() => { screen.getByText('second'); });
    expect(apiFetchMock.mock.calls.map((c) => c[0])).toContain('/poi-search?q=first&limit=20&pageToken=next');
    expect(screen.getAllByText('first')).toHaveLength(1);
  });

  it('清空文字：放棄還沒回來的查詢，不重新查就回到推薦景點', async () => {
    let finishSecond: (v: unknown) => void = () => {};
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')] });
      if (path.includes('q=second')) return new Promise((resolve) => { finishSecond = resolve; });
      return Promise.resolve({ results: [poi('landing')] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    search('second');
    const calls = apiFetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '清除文字' }));
    expect(screen.getByText('landing')).toBeTruthy();
    expect(screen.queryByText('first')).toBeNull();
    await act(async () => { finishSecond({ results: [poi('second')] }); });
    expect(screen.queryByText('second')).toBeNull();
    expect(screen.getByTestId('explore-search-status').textContent).toBe('');
    expect(apiFetchMock.mock.calls.length).toBe(calls);
  });

  const pickRegion = (name: string) => {
    fireEvent.click(screen.getByTestId('explore-region-pill'));
    fireEvent.click(screen.getByTestId(`explore-region-option-${name}`));
  };
  const byQuery = (path: string) => {
    if (path === '/poi-favorites') return Promise.resolve([]);
    const params = new URLSearchParams(path.split('?')[1]);
    return Promise.resolve({ results: [poi(`${params.get('q')}@${params.get('region') ?? '全部'}`)] });
  };
  const searches = () => apiFetchMock.mock.calls.map((c) => c[0]).filter((p) => p.startsWith('/poi-search'));
  const heading = () => screen.getByRole('heading', { level: 2 }).textContent;

  it('看推薦時換地區：換成那個地區的推薦，看過的不重查', async () => {
    apiFetchMock.mockImplementation(byQuery);
    await open();
    await screen.findByText('東京@全部');
    pickRegion('沖繩');
    expect(screen.queryByText('東京@全部')).toBeNull();
    await waitFor(() => expect(screen.getAllByRole('article')[0]!.textContent).toContain('沖繩@'));
    expect(heading()).toBe('推薦景點');
    expect(searches()).toHaveLength(2);
    pickRegion('全部地區');
    expect(screen.getByText('東京@全部')).toBeTruthy();
    pickRegion('沖繩');
    expect(screen.getAllByRole('article')[0]!.textContent).toContain('沖繩@');
    expect(searches()).toHaveLength(2);
  });

  it('推薦還沒回來就換地區又換回來：只查一次，晚到的結果不會混進別的地區', async () => {
    const finish: Record<string, () => void> = {};
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      const q = new URLSearchParams(path.split('?')[1]).get('q')!;
      return new Promise((resolve) => { finish[q] = () => resolve({ results: [poi(`${q}推薦`)] }); });
    });
    render(<MemoryRouter><ExplorePage /></MemoryRouter>);
    pickRegion('沖繩');
    await act(async () => { finish['東京']!(); });
    expect(screen.queryByText('東京推薦')).toBeNull();
    pickRegion('全部地區');
    expect(screen.getByText('東京推薦')).toBeTruthy();
    await act(async () => { finish['沖繩']!(); });
    expect(screen.queryByText('沖繩推薦')).toBeNull();
    expect(searches()).toHaveLength(2);
  });

  it('搜尋中換地區：清掉舊地區的結果，使用者按下才以同一個關鍵字查新地區', async () => {
    apiFetchMock.mockImplementation(byQuery);
    await open();
    search('拉麵');
    await screen.findByText('拉麵@全部');
    const before = searches().length;
    pickRegion('東京');
    expect(screen.queryByText('拉麵@全部')).toBeNull();
    expect(screen.queryByText(/沒有找到/)).toBeNull();
    expect(searches()).toHaveLength(before);
    fireEvent.click(screen.getByRole('button', { name: '在「東京」搜尋「拉麵」' }));
    await waitFor(() => expect(screen.getAllByRole('article')[0]!.textContent).toContain('拉麵@'));
    expect(searches()).toHaveLength(before + 1);
    pickRegion('全部地區');
    expect(screen.getByText('拉麵@全部')).toBeTruthy();
    expect(searches()).toHaveLength(before + 1);
  });

  it('打了字還沒送出：清單仍標示為推薦景點', async () => {
    apiFetchMock.mockImplementation(byQuery);
    await open();
    await screen.findByText('東京@全部');
    fireEvent.change(screen.getByTestId('explore-search-input'), { target: { value: '拉麵' } });
    expect(heading()).toBe('推薦景點');
  });

  it('restores read results and query when returning from add-to-trip', async () => {
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')], nextPageToken: 'next' });
      return Promise.resolve({ results: [] });
    });
    const page = await open();
    search('first');
    await screen.findByText('first');
    pickRegion('東京');
    fireEvent.click(screen.getByRole('button', { name: '在「東京」搜尋「first」' }));
    await screen.findByText('first');
    fireEvent.click(screen.getByTestId('explore-cat-咖啡廳'));
    fireEvent.click(screen.getByTestId('explore-add-to-trip-btn-first'));
    // A return to /explore mounts the page again after the add-to-trip flow.
    page.unmount();
    await open();
    expect((screen.getByTestId('explore-search-input') as HTMLInputElement).value).toBe('first');
    expect(screen.getByText('first')).toBeTruthy();
    expect(screen.getByTestId('explore-load-more')).toBeTruthy();
    expect(screen.getByTestId('explore-region-pill').textContent).toContain('東京');
    expect(screen.getByTestId('explore-cat-咖啡廳').getAttribute('aria-pressed')).toBe('true');
  });

  it('confirms a saved favorite without another list read or losing search results', async () => {
    let favoriteReads = 0;
    apiFetchMock.mockImplementation((path, init) => {
      if (path === '/poi-favorites') {
        if (init?.method === 'POST') return Promise.resolve({ id: 71 });
        favoriteReads++;
        return favoriteReads > 1 ? Promise.reject(new Error('offline')) : Promise.resolve([]);
      }
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')] });
      if (path === '/pois/find-or-create') return Promise.resolve({ id: 41 });
      return Promise.resolve({ id: 71 });
    });
    await open();
    search('first');
    await screen.findByText('first');
    fireEvent.click(screen.getByTestId('explore-save-btn-first'));
    await waitFor(() => expect(screen.getByTestId('explore-save-btn-first').getAttribute('aria-label')).toContain('已收藏'));
    expect(screen.getByText('first')).toBeTruthy();
    expect(showToast).toHaveBeenCalledWith('已加入收藏「first」', 'success', 2000);
    expect(favoriteReads).toBe(1);
  });

  it('reconciles an already-saved favorite after duplicate POST', async () => {
    let favoriteReads = 0;
    apiFetchMock.mockImplementation((path, init) => {
      if (path === '/poi-favorites' && init?.method === 'POST') return Promise.reject(new ApiError('DATA_CONFLICT', 409));
      if (path === '/poi-favorites') return Promise.resolve(++favoriteReads === 1 ? [] : [{ id: 71, poiName: 'first', poiType: 'restaurant' }]);
      if (path === '/pois/find-or-create') return Promise.resolve({ id: 41 });
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')] });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    fireEvent.click(screen.getByTestId('explore-save-btn-first'));
    await waitFor(() => expect(screen.getByTestId('explore-save-btn-first').getAttribute('aria-label')).toContain('已收藏'));
    expect(showToast).toHaveBeenCalledWith('「first」已在收藏中', 'info', 2000);
  });

  it('does not report a duplicate favorite as an unsuccessful write when reconciliation is offline', async () => {
    apiFetchMock.mockImplementation((path, init) => {
      if (path === '/poi-favorites' && init?.method === 'POST') return Promise.reject(new ApiError('DATA_CONFLICT', 409));
      if (path === '/poi-favorites') return Promise.reject(new Error('offline'));
      if (path === '/pois/find-or-create') return Promise.resolve({ id: 41 });
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')] });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    fireEvent.click(screen.getByTestId('explore-save-btn-first'));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('「first」已在收藏中，請重整以更新狀態', 'info', 3000));
  });

  it('does not let an older favorite-list response undo a confirmed save', async () => {
    let finishList!: (rows: unknown[]) => void;
    apiFetchMock.mockImplementation((path, init) => {
      if (path === '/poi-favorites' && init?.method === 'POST') return Promise.resolve({ id: 71 });
      if (path === '/poi-favorites') return new Promise((resolve) => { finishList = resolve; });
      if (path === '/pois/find-or-create') return Promise.resolve({ id: 41 });
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')] });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    fireEvent.click(screen.getByTestId('explore-save-btn-first'));
    await waitFor(() => expect(screen.getByTestId('explore-save-btn-first').getAttribute('aria-label')).toContain('已收藏'));
    await act(async () => { finishList([]); });
    expect(screen.getByTestId('explore-save-btn-first').getAttribute('aria-label')).toContain('已收藏');
  });

  it('keeps the place visible and offers another save attempt after favorite failure', async () => {
    apiFetchMock.mockImplementation((path, init) => {
      if (path === '/poi-favorites' && init?.method === 'POST') return Promise.reject(new Error('offline'));
      if (path === '/poi-favorites') return Promise.resolve([]);
      if (path === '/pois/find-or-create') return Promise.resolve({ id: 41 });
      if (path.includes('q=first')) return Promise.resolve({ results: [poi('first')] });
      return Promise.resolve({ results: [] });
    });
    await open();
    search('first');
    await screen.findByText('first');
    fireEvent.click(screen.getByTestId('explore-save-btn-first'));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('加入收藏失敗：offline', 'error', 3000));
    expect(screen.getByText('first')).toBeTruthy();
    expect((screen.getByTestId('explore-save-btn-first') as HTMLButtonElement).disabled).toBe(false);
  });

  it('uses native buttons for region and category filters and returns focus after choosing a region', async () => {
    apiFetchMock.mockImplementation((path) => path === '/poi-favorites' ? Promise.resolve([])
      : Promise.resolve({ results: [poi('first')] }));
    await open();
    search('first');
    await screen.findByText('first');
    const region = screen.getByTestId('explore-region-pill');
    region.focus();
    fireEvent.click(region);
    const option = screen.getByTestId('explore-region-option-東京');
    expect(option.tagName).toBe('BUTTON');
    expect(option.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(option);
    expect(document.activeElement).toBe(region);
    expect(region.textContent).toContain('東京');
    search('first');
    await screen.findByText('first');
    const category = screen.getByTestId('explore-cat-咖啡廳');
    expect(category.tagName).toBe('BUTTON');
    fireEvent.click(category);
    expect(category.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps category focus when Escape closes it while the region picker is open', async () => {
    const categories = ['cafe', 'restaurant', 'museum', 'park', 'hotel'];
    apiFetchMock.mockImplementation((path) => path === '/poi-favorites' ? Promise.resolve([])
      : Promise.resolve({ results: categories.map((category, i) => ({ ...poi(`place-${i}`), category })) }));
    await open();
    search('first');
    await screen.findByText('place-0');
    fireEvent.click(screen.getByTestId('explore-region-pill'));
    const summary = screen.getByTestId('explore-cat-more');
    const details = summary.closest('details')!;
    details.open = true;
    summary.focus();
    fireEvent.keyDown(summary, { key: 'Escape' });
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(summary);
  });
});
