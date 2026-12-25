/** 新增停留點（#1916）：一頁選日期、搜尋／收藏多選、自訂，一次加入。 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import AddStopPage from '../../src/pages/AddStopPage';
import { __resetTravelRecomputeState } from '../../src/lib/travelRecompute';
import { getToasts, resetToasts } from '../../src/lib/toastBus';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';
import { pickMenu } from './__helpers__/tripSelect';

type Call = { path: string; method: string; body: Record<string, unknown> | undefined };
const calls: Call[] = [];
let hold: (path: string) => Promise<void> | undefined = () => undefined;
let respond: (call: Call) => { status: number; body: unknown } | undefined = () => undefined;

const PLACES = [
  { place_id: 'p1', name: '淺草寺', address: '東京都台東區淺草 2-3-1', lat: 35.71, lng: 139.79, category: 'buddhist_temple' },
  { place_id: 'p2', name: '一蘭拉麵', address: '東京都新宿區', lat: 35.69, lng: 139.7, category: 'ramen_restaurant' },
];
const FAVORITES = [
  { id: 9, poiId: 321, poiName: '首里城', poiAddress: '那霸市首里', poiLat: 26.217, poiLng: 127.719, poiType: 'attraction' },
  { id: 10, poiId: 322, poiName: '暖暮拉麵', poiAddress: '那霸市牧志', poiLat: 26.2, poiLng: 127.6, poiType: 'restaurant' },
];
const DAYS = [
  { id: 1, dayNum: 1, date: '2026-07-01', dayOfWeek: '三', timeline: [{ id: 5, master: { lat: 26.1, lng: 127.1 } }, { id: 6, master: { lat: 26.2, lng: 127.2 } }, { id: 7, master: null }] },
  { id: 2, dayNum: 2, date: '2026-07-02', dayOfWeek: '四', timeline: [] },
];
const QUOTA = { error: { code: 'MAPS_LOCKED', message: '地圖查詢暫停中。' } };

function answer(path: string, init?: RequestInit) {
  const call: Call = { path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined };
  calls.push(call);
  const custom = respond(call);
  if (custom) return custom;
  if (path.includes('/days?all=1')) return { status: 200, body: DAYS };
  if (path === '/trips/t1') return { status: 200, body: { destinations: [{ name: '沖繩', lat: 26.5, lng: 127.5 }] } };
  if (path.startsWith('/poi-search')) return { status: 200, body: { results: /q=(?:%E6%9D%B1|東)/.test(path) ? PLACES : [] } };
  if (path === '/poi-favorites') return { status: 200, body: FAVORITES };
  if (path === '/places/autocomplete') return { status: 200, body: { predictions: [{ placeId: 'a1', primaryText: '首里城公園', secondaryText: '沖繩縣那霸市' }] } };
  if (path.startsWith('/places/resolve')) return { status: 200, body: path.includes('a1') ? { lat: 26.217, lng: 127.719 } : { hours: null, priceLevel: 'PRICE_LEVEL_MODERATE' } };
  if (path.endsWith('/entries')) return { status: 201, body: { id: 100 + calls.length } };
  return { status: 200, body: {} };
}
vi.mock('../../src/lib/apiClient', async () => {
  const { ApiError } = await import('../../src/lib/errors');
  return {
    apiFetchRaw: async (path: string, init?: RequestInit) => {
      await hold(path);
      const { status, body } = answer(path, init);
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    },
    apiFetch: async (path: string, init?: RequestInit) => {
      const { status, body } = answer(path, init);
      if (status >= 400) throw new ApiError('SYS_INTERNAL', status, undefined, body);
      return body;
    },
  };
});
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user: { id: 'u1' } }) }));

const listeners = new Map<string, () => void>();
let center = { lat: 0, lng: 0 };
let mapError: Error | null = null;
const mapMounts = vi.fn();
const map = {
  addListener: (name: string, fn: () => void) => { listeners.set(name, fn); return { remove: () => listeners.delete(name) }; },
  getCenter: () => ({ lat: () => center.lat, lng: () => center.lng }),
  getZoom: () => 14,
  setZoom: () => {},
  setCenter: (next: typeof center) => { center = next; },
};
vi.mock('../../src/hooks/useGoogleMap', async () => {
  const { useEffect } = await import('react');
  return {
    useGoogleMap: (opts: { center: typeof center }) => {
      useEffect(() => { mapMounts(opts); }, []); // eslint-disable-line react-hooks/exhaustive-deps
      return { containerRef: { current: null }, map: mapError ? null : map, loadError: mapError };
    },
  };
});

function Outside() {
  const { pathname, search } = useLocation();
  return <p>{`離開到 ${pathname}${search}`}</p>;
}
async function open(query = '?day=1') {
  render(
    <MemoryRouter initialEntries={[`/trip/t1/add-stop${query}`]}>
      <Routes>
        <Route path="/trip/:tripId/add-stop" element={<AddStopPage />} />
        <Route path="*" element={<Outside />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByTestId('add-stop-day');
}
const tab = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const submit = () => screen.getByTestId('add-stop-confirm');
const title = () => within(screen.getByTestId('add-stop-page')).getByRole('heading', { level: 2 }).textContent;
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const posted = () => calls.filter((c) => c.method === 'POST' && c.path.endsWith('/entries'));
const recomputes = () => calls.filter((c) => c.path.includes('recompute-travel'));
const drag = (to: typeof center) => act(() => {
  listeners.get('dragstart')?.();
  center = to;
  listeners.get('idle')?.();
});
const enterSearch = (init = {}) => fireEvent.keyDown(screen.getByLabelText('搜尋地點'), { key: 'Enter', ...init });
const search = (value: string) => { type('搜尋地點', value); enterSearch(); };
const searches = () => calls.filter((c) => c.path.startsWith('/poi-search')).map((c) => {
  const params = new URLSearchParams(c.path.split('?')[1]);
  return [params.get('q'), params.get('region')];
});
async function pickPlaces(...names: string[]) {
  search('東京');
  for (const name of names) fireEvent.click(await screen.findByRole('checkbox', { name }));
}
async function pickFavorites(...names: string[]) {
  tab('收藏');
  for (const name of names) fireEvent.click(await screen.findByRole('checkbox', { name }));
}
function fillCustom(name = '集合點') {
  tab('自訂');
  type('地點名稱', name);
  drag({ lat: 26.3, lng: 127.8 });
}
const pickTime = (row: string, hhmm: string) => {
  const [hour, minute] = hhmm.split(':');
  fireEvent.click(within(screen.getByTestId(row)).getByRole('button'));
  fireEvent.click(document.querySelector(`[data-h="${hour}"]`)!);
  fireEvent.click(document.querySelector(`[data-m="${minute}"]`)!);
};
const failOn = (name: string) => { respond = (c) => (c.path.endsWith('/entries') && c.body?.name === name ? { status: 500, body: {} } : undefined); };

beforeEach(() => {
  calls.length = 0;
  respond = () => undefined;
  listeners.clear();
  center = { lat: 0, lng: 0 };
  mapError = null;
  mapMounts.mockClear();
  window.scrollTo = vi.fn();
  __resetTravelRecomputeState();
  __clearMyTripsCache();
});

describe('檢視成員', () => {
  const openDirect = () => render(<MemoryRouter initialEntries={['/trip/t1/add-stop']}><Routes><Route path="/trip/:tripId/add-stop" element={<AddStopPage />} /></Routes></MemoryRouter>);
  const as = (role: string) => { respond = (c) => (c.path === '/my-trips' ? { status: 200, body: [{ tripId: 't1', name: '沖繩', role }] } : undefined); };

  it('直接開網址只看到說明，不能搜尋也不能加入', async () => {
    as('viewer');
    openDirect();
    expect(await screen.findByText('你是檢視成員，只能看')).toBeInTheDocument();
    expect(screen.queryByLabelText('搜尋地點')).toBeNull();
    expect(screen.queryByTestId('add-stop-confirm')).toBeNull();
  });

  it('還不知道身分時先不顯示表單', async () => {
    as('viewer');
    let release = () => {};
    hold = (path) => (path === '/my-trips' ? new Promise((done) => { release = done; }) : undefined);
    openDirect();
    await waitFor(() => expect(calls.some((c) => c.path.includes('/days'))).toBe(true));
    await act(async () => {});
    expect(screen.queryByLabelText('搜尋地點')).toBeNull();
    hold = () => undefined;
    await act(async () => release());
    expect(await screen.findByText('你是檢視成員，只能看')).toBeInTheDocument();
  });

  it('共編成員照常可以加入', async () => {
    as('member');
    openDirect();
    expect(await screen.findByLabelText('搜尋地點')).toBeInTheDocument();
  });
});

describe('選日期', () => {
  it('沿用網址的日期，可以就地改選；加到改選的那一天', async () => {
    await open('?day=2');
    const day = screen.getByTestId('add-stop-day');
    expect(day).toHaveTextContent('Day 2 · 7/2（四）');
    pickMenu(day, /^加到/, 'Day 1 · 7/1（三）');
    await pickPlaces('淺草寺');
    fireEvent.click(submit());
    await waitFor(() => expect(posted().map((c) => c.path)).toEqual(['/trips/t1/days/1/entries']));
  });

  it('網址沒有日期，或那一天不存在時用第一天', async () => {
    await open('?day=9');
    expect(screen.getByTestId('add-stop-day')).toHaveTextContent('Day 1 · 7/1（三）');
  });

  it('日期載入失敗可以重試；沒有日期時說明', async () => {
    respond = (c) => (c.path.includes('/days') ? { status: 500, body: {} } : undefined);
    render(<MemoryRouter initialEntries={['/trip/t1/add-stop']}><Routes><Route path="/trip/:tripId/add-stop" element={<AddStopPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByText('日期載入失敗，請檢查網路後再試')).toBeInTheDocument();
    respond = (c) => (c.path.includes('/days') ? { status: 200, body: [] } : undefined);
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    expect(await screen.findByText('此行程尚無日期，請先回行程頁建立日期。')).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });
});

describe('搜尋與收藏', () => {
  it('沒輸入時說明怎麼用，沒有「篩選」鈕，也不載入地圖', async () => {
    await open();
    expect(title()).toBe('新增停留點');
    expect(screen.getByText('輸入至少 2 個字，再按「搜尋」。可以一次選好幾個。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /篩選/ })).toBeNull();
    expect(mapMounts).not.toHaveBeenCalled();
    expect(submit()).toBeDisabled();
  });

  it('換關鍵字、換分頁都保留已選；不在結果裡的列在「其他已選的地點」', async () => {
    await open();
    await pickPlaces('淺草寺', '一蘭拉麵');
    expect(title()).toBe('新增 2 個停留點');
    search('沒有');
    expect(await screen.findByText('找不到符合的地點，可以改用「自訂」。')).toBeInTheDocument();
    const earlier = screen.getByRole('group', { name: '其他已選的地點' });
    fireEvent.click(within(earlier).getByRole('checkbox', { name: '一蘭拉麵' }));
    expect(within(earlier).getAllByRole('checkbox')).toHaveLength(1);
    await pickFavorites('首里城');
    expect(title()).toBe('新增 2 個停留點');
    tab('搜尋');
    expect(screen.getByLabelText('搜尋地點')).toHaveValue('沒有');
  });

  it('分類標籤篩選結果；選到的可以改分類，送出改過的那一種', async () => {
    await open();
    await pickPlaces('一蘭拉麵');
    fireEvent.click(screen.getByRole('button', { name: '美食' }));
    expect(within(screen.getByRole('group', { name: '已選 1 個' })).queryByText('淺草寺')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '全部' }));
    expect(screen.getByText('淺草寺')).toBeInTheDocument();
    pickMenu(screen.getByTestId('add-stop-page'), /一蘭拉麵.*餐廳/, '購物');
    fireEvent.click(submit());
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]!.body).toEqual({ name: '一蘭拉麵', note: '消費 ￥￥\n東京都新宿區', lat: 35.69, lng: 139.7, source: 'google', place_id: 'p2', poi_type: 'shopping' });
  });

  it('收藏的搜尋只在本機篩選', async () => {
    await open('?tab=favorites');
    await screen.findByText('首里城');
    const before = calls.length;
    type('搜尋收藏', '牧志');
    expect(screen.queryByText('首里城')).toBeNull();
    expect(screen.getByText('暖暮拉麵')).toBeInTheDocument();
    type('搜尋收藏', 'zzz');
    expect(screen.getByText('找不到符合的收藏')).toBeInTheDocument();
    expect(calls.length).toBe(before);
  });
});

describe('地點搜尋按「搜尋」或 Enter 才查（按次計費，#1935）', () => {
  const region = (name: string) => pickMenu(screen.getByTestId('add-stop-page'), /^地區/, name);
  const submitButton = (name: string) => screen.queryByRole('button', { name });

  it('打字與換地區都不查；Enter 查一次，結果出來前不能重複送出', async () => {
    await open();
    vi.useFakeTimers();
    type('搜尋地點', '東');
    type('搜尋地點', '東京');
    region('沖繩');
    act(() => { vi.advanceTimersByTime(2000); });
    vi.useRealTimers();
    expect(searches()).toEqual([]);
    expect(submitButton('在「沖繩」搜尋「東京」')).toBeInTheDocument();
    let release = () => {};
    hold = (path) => (path.startsWith('/poi-search') ? new Promise((done) => { release = done; }) : undefined);
    enterSearch();
    enterSearch();
    expect(screen.getByText('搜尋中…')).toBeInTheDocument();
    expect(submitButton('在「沖繩」搜尋「東京」')).toBeNull();
    hold = () => undefined;
    await act(async () => release());
    expect(await screen.findByRole('checkbox', { name: '淺草寺' })).toBeInTheDocument();
    expect(searches()).toEqual([['東京', '沖繩']]);
  });

  it('改了文字或地區就收起舊結果，已選的留著；按鈕也能送出，查過的直接顯示不重查', async () => {
    await open();
    await pickPlaces('一蘭拉麵');
    type('搜尋地點', '東京都');
    expect(screen.queryByText('淺草寺')).toBeNull();
    expect(within(screen.getByRole('group', { name: '其他已選的地點' })).getByRole('checkbox', { name: '一蘭拉麵' })).toBeChecked();
    expect(submitButton('搜尋「東京都」')).toBeInTheDocument();
    type('搜尋地點', ' 東京 ');
    expect(screen.getByText('淺草寺')).toBeInTheDocument();
    region('京都');
    expect(screen.queryByText('淺草寺')).toBeNull();
    fireEvent.click(submitButton('在「京都」搜尋「東京」')!);
    expect(await screen.findByText('淺草寺')).toBeInTheDocument();
    region('全部地區');
    expect(screen.getByText('淺草寺')).toBeInTheDocument();
    enterSearch();
    expect(searches()).toEqual([['東京', null], ['東京', '京都']]);
    expect(title()).toBe('新增 1 個停留點');
  });

  it('查詢中改了文字：晚到的結果不會顯示成新文字的結果，改回來就看得到', async () => {
    await open();
    let release = () => {};
    hold = (path) => (path.startsWith('/poi-search') ? new Promise((done) => { release = done; }) : undefined);
    search('東京');
    type('搜尋地點', '京都');
    hold = () => undefined;
    await act(async () => release());
    expect(screen.queryByText('淺草寺')).toBeNull();
    expect(submitButton('搜尋「京都」')).toBeInTheDocument();
    type('搜尋地點', '東京');
    expect(await screen.findByText('淺草寺')).toBeInTheDocument();
    expect(searches()).toHaveLength(1);
  });

  it('清除文字回到起始說明；不足 2 個字按 Enter 也不查', async () => {
    await open();
    await pickPlaces('淺草寺');
    fireEvent.click(screen.getByRole('button', { name: '清除文字' }));
    expect(screen.getByText('輸入至少 2 個字，再按「搜尋」。可以一次選好幾個。')).toBeInTheDocument();
    expect(screen.queryByText('一蘭拉麵')).toBeNull();
    search('京');
    expect(submitButton('搜尋「京」')).toBeNull();
    expect(searches()).toHaveLength(1);
  });

  it.each([['選字中', { isComposing: true }], ['Safari 確認選字', { keyCode: 229 }]])('%s的 Enter 不查', async (_name, init) => {
    await open();
    type('搜尋地點', '東京');
    enterSearch(init);
    await act(async () => {});
    expect(searches()).toEqual([]);
  });
});

describe('讀取失敗', () => {
  it('搜尋失敗與沒結果分開說，可以重試；額度用完時說原因', async () => {
    respond = (c) => (c.path.startsWith('/poi-search') ? { status: 500, body: {} } : undefined);
    await open();
    search('東京');
    expect(await screen.findByText('搜尋失敗，請稍後再試')).toBeInTheDocument();
    respond = (c) => (c.path.startsWith('/poi-search') ? { status: 503, body: QUOTA } : undefined);
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    expect(await screen.findByText('地圖查詢暫停中。')).toBeInTheDocument();
    respond = () => undefined;
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    expect(await screen.findByRole('checkbox', { name: '淺草寺' })).toBeInTheDocument();
    expect(searches()).toHaveLength(3);
  });

  it('收藏載入失敗可以重試', async () => {
    respond = (c) => (c.path === '/poi-favorites' ? { status: 500, body: {} } : undefined);
    await open('?tab=favorites');
    expect(await screen.findByText('載入收藏失敗，請稍後再試')).toBeInTheDocument();
    respond = () => undefined;
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    expect(await screen.findByRole('checkbox', { name: '首里城' })).toBeInTheDocument();
  });
});

describe('一次加入', () => {
  it('加入中說明進度，不能關閉也不能再改', async () => {
    await open();
    await pickPlaces('淺草寺', '一蘭拉麵');
    let finish!: () => void;
    const wait = new Promise<void>((resolve) => { finish = resolve; });
    hold = (path) => (path.endsWith('/entries') ? wait : undefined);
    fireEvent.click(submit());
    expect(await screen.findByText('正在加入第 1／2 筆…')).toBeInTheDocument();
    expect(submit()).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: '取消' })).toBeDisabled();
    expect(screen.getByTestId('add-stop-day').closest('[inert]')).not.toBeNull();
    hold = () => undefined;
    finish();
    expect(await screen.findByText(/^離開到/)).toBeInTheDocument();
  });

  it('三個分頁選的依序全部加入，當天交通只重算一次，然後關閉', async () => {
    await open();
    await pickPlaces('一蘭拉麵', '淺草寺');
    await pickFavorites('首里城');
    fillCustom();
    expect(title()).toBe('新增 4 個停留點');
    fireEvent.click(submit());
    expect(await screen.findByText('離開到 /trips?selected=t1')).toBeInTheDocument();
    expect(posted().map((c) => c.body?.name)).toEqual(['一蘭拉麵', '淺草寺', '首里城', '集合點']);
    expect(posted().map((c) => c.body?.source)).toEqual(['google', 'google', 'favorite', 'custom']);
    expect(recomputes().map((c) => c.path)).toEqual(['/trips/t1/recompute-travel?day=1']);
    expect(calls.findIndex((c) => c.path.includes('recompute'))).toBeGreaterThan(calls.lastIndexOf(posted()[3]!));
  });

  it('部分失敗：說明哪一個沒加入，重試只送沒加入的，也只再重算一次', async () => {
    await open();
    await pickPlaces('淺草寺', '一蘭拉麵');
    failOn('一蘭拉麵');
    fireEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('已加入 1 個，「一蘭拉麵」沒有加入。');
    expect(recomputes()).toHaveLength(1);
    expect(screen.getByRole('checkbox', { name: '淺草寺' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: '一蘭拉麵' })).toBeChecked();
    respond = () => undefined;
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await screen.findByText(/^離開到/);
    expect(posted().map((c) => c.body?.name)).toEqual(['淺草寺', '一蘭拉麵', '一蘭拉麵']);
    expect(recomputes()).toHaveLength(2);
  });

  it('還有好幾個沒加入時逐一列出名稱', async () => {
    await open();
    await pickPlaces('淺草寺', '一蘭拉麵');
    await pickFavorites('首里城');
    failOn('一蘭拉麵');
    fireEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('已加入 1 個，「一蘭拉麵」、「首里城」沒有加入。');
    expect(title()).toBe('新增 2 個停留點');
  });

  it.each([
    ['只有地點', '加入失敗，請稍後再試。你選的地點都還在。', async () => { await pickPlaces('淺草寺'); }],
    ['只有自訂', '加入失敗，請稍後再試。你填的內容都還在。', async () => { fillCustom(); }],
    ['兩者都有', '加入失敗，請稍後再試。你選的地點和填的內容都還在。', async () => { await pickPlaces('淺草寺'); fillCustom(); }],
  ])('全部失敗（%s）：不重算交通，內容都留著', async (_name, message, pick) => {
    await open();
    await pick();
    respond = (c) => (c.path.endsWith('/entries') ? { status: 500, body: {} } : undefined);
    const before = title();
    fireEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(recomputes()).toHaveLength(0);
    expect(title()).toBe(before);
  });

  it('加入成功但交通重算失敗：照常關閉並提醒，不重送', async () => {
    resetToasts();
    respond = (c) => (c.path.includes('recompute-travel') ? { status: 503, body: {} } : undefined);
    await open();
    await pickPlaces('淺草寺');
    fireEvent.click(submit());
    await screen.findByText(/^離開到/);
    await waitFor(() => expect(getToasts().map((toast) => toast.message).join()).toContain('車程更新失敗'));
    expect(posted()).toHaveLength(1);
  });

  it('加入成功的自訂點會清空，不會重複加入', async () => {
    await open();
    fillCustom('甲');
    tab('搜尋');
    await pickPlaces('淺草寺');
    failOn('甲');
    fireEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('已加入 1 個，「甲」沒有加入。');
    expect(title()).toBe('新增 1 個停留點');
  });
});

describe('捨棄', () => {
  it('沒選沒填直接關閉；選過就先問', async () => {
    await open();
    await pickPlaces('淺草寺');
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.getByRole('button', { name: '捨棄變更' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('add-stop-page-discard-scrim'));
    fireEvent.click(screen.getByRole('checkbox', { name: '淺草寺' }));
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.getByText('離開到 /trips?selected=t1')).toBeInTheDocument();
  });
});

describe('自訂', () => {
  it('只填一半：三個分頁都不能送，說明只列缺的；補完或清除後才行', async () => {
    await open('?day=1&tab=custom');
    type('地點名稱', '集合點');
    expect(screen.getByText('自訂停留點還沒填完：缺位置。補完或清除後才能加入。')).toBeInTheDocument();
    type('地點名稱', '');
    type('地址', '首里');
    expect(screen.getByText('自訂停留點還沒填完：缺地點名稱、位置。補完或清除後才能加入。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '繼續填寫' })).toBeNull();
    tab('搜尋');
    await pickPlaces('淺草寺');
    expect(title()).toBe('新增 1 個停留點');
    expect(submit()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '繼續填寫' }));
    expect(screen.getByLabelText('地址')).toHaveValue('首里');
    fireEvent.click(screen.getByRole('button', { name: '清除自訂內容' }));
    expect(screen.getByLabelText('地址')).toHaveValue('');
    expect(submit()).toBeEnabled();
  });

  it('填好時，其他分頁說明會一起加入，可以回去編輯；地圖只載入一次', async () => {
    await open();
    fillCustom();
    tab('收藏');
    expect(screen.getByText('自訂停留點「集合點」也會一起加入。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '編輯' }));
    expect(screen.getByLabelText('地點名稱')).toHaveValue('集合點');
    expect(mapMounts).toHaveBeenCalledTimes(1);
  });

  it('送出名稱、分類、開始、結束與備註；結束要晚於開始', async () => {
    await open('?tab=custom');
    fillCustom();
    pickMenu(screen.getByTestId('add-stop-page'), /^分類/, '交通');
    type('備註', ' 九點半集合 ');
    pickTime('add-stop-custom-start', '10:00');
    pickTime('add-stop-custom-end', '09:00');
    expect(screen.getByRole('alert')).toHaveTextContent('結束時間需晚於開始時間');
    expect(screen.getByText('自訂停留點還沒填完：結束時間需晚於開始時間。補完或清除後才能加入。')).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    fireEvent.click(document.querySelector('[data-h="11"]')!);
    fireEvent.click(submit());
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]!.body).toEqual({ name: '集合點', note: '九點半集合', lat: 26.3, lng: 127.8, source: 'custom', poi_type: 'transport', start_time: '10:00', end_time: '11:00' });
  });

  it('地圖從當天最後一個有座標的停留點開始，沒有就用目的地；起點不算選定', async () => {
    await open('?day=1&tab=custom');
    expect(center).toEqual({ lat: 26.2, lng: 127.2 });
    expect(screen.getByText('還沒選位置。拖動地圖，讓圖釘對準要去的地方。')).toBeInTheDocument();
    act(() => listeners.get('idle')?.());
    expect(screen.getByText(/^還沒選位置/)).toBeInTheDocument();
    const day = screen.getByTestId('add-stop-day');
    pickMenu(day, /^加到/, 'Day 2 · 7/2（四）');
    await waitFor(() => expect(center).toEqual({ lat: 26.5, lng: 127.5 }));
  });

  it('方向鈕也能選位置，並說明移動多遠', async () => {
    await open('?tab=custom');
    const north = screen.getByRole('button', { name: '往北' });
    expect(north).toHaveAccessibleDescription('圖釘移動 200 公尺');
    fireEvent.click(north);
    expect(screen.getByText(/北緯 26\.20180，東經 127\.20000/)).toBeInTheDocument();
    expect(center.lat).toBeCloseTo(26.2018, 4);
  });

  it('地圖載入失敗仍可用地址選位置', async () => {
    mapError = new Error('denied');
    await open('?tab=custom');
    type('地址', '首里城');
    fireEvent.keyDown(screen.getByLabelText('地址'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('button', { name: /首里城公園/ }));
    expect(await screen.findByText(/北緯 26\.21700，東經 127\.71900/)).toBeInTheDocument();
  });
});

describe('查地址（按次計費）', () => {
  const lookups = () => calls.filter((c) => c.path.startsWith('/places/autocomplete'));
  const resolves = () => calls.filter((c) => c.path.startsWith('/places/resolve'));
  const enter = () => fireEvent.keyDown(screen.getByLabelText('地址'), { key: 'Enter' });

  it('打字時不查，按 Enter 才查一次；候選與取座標用同一個 session token，下一次查詢換新的', async () => {
    await open('?tab=custom');
    vi.useFakeTimers();
    type('地址', '首里');
    type('地址', '首里城');
    act(() => { vi.advanceTimersByTime(2000); });
    vi.useRealTimers();
    expect(lookups()).toHaveLength(0);
    enter();
    enter();
    fireEvent.click(await screen.findByRole('button', { name: /首里城公園/ }));
    await screen.findByText(/已選定：首里城公園/);
    expect(lookups()).toHaveLength(1);
    expect(lookups()[0]!.body).toMatchObject({ q: '首里城' });
    const token = lookups()[0]!.body!.sessionToken as string;
    expect(token).toBeTruthy();
    expect(resolves()).toHaveLength(1);
    expect(new URLSearchParams(resolves()[0]!.path.split('?')[1]).get('sessionToken')).toBe(token);
    expect(screen.getByLabelText('地址')).toHaveValue('首里城公園');
    expect(center).toEqual({ lat: 26.217, lng: 127.719 });
    type('地址', '別的');
    enter();
    await waitFor(() => expect(lookups()).toHaveLength(2));
    expect(lookups()[1]!.body!.sessionToken).not.toBe(token);
  });

  it('選字中的 Enter 不查', async () => {
    await open('?tab=custom');
    type('地址', '首里城');
    fireEvent.keyDown(screen.getByLabelText('地址'), { key: 'Enter', isComposing: true });
    expect(lookups()).toHaveLength(0);
  });

  it('選了候選再微調：300 公尺內寫「附近」，更遠只寫座標', async () => {
    await open('?tab=custom');
    type('地址', '首里城');
    enter();
    fireEvent.click(await screen.findByRole('button', { name: /首里城公園/ }));
    await screen.findByText(/已選定：首里城公園/);
    drag({ lat: 26.218, lng: 127.719 });
    expect(screen.getByText(/已選定：首里城公園附近/)).toBeInTheDocument();
    drag({ lat: 26.23, lng: 127.719 });
    expect(screen.getByText('已選定：北緯 26.23000，東經 127.71900')).toBeInTheDocument();
  });

  it('改了地址：候選收起，還沒回來的查詢作廢', async () => {
    await open('?tab=custom');
    type('地址', '首里城');
    enter();
    type('地址', '首里');
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByRole('button', { name: /首里城公園/ })).toBeNull();
  });

  it.each([
    ['字太少', '首', undefined, '地址至少要輸入 2 個字。'],
    ['沒有結果', '首里城', { status: 200, body: { predictions: [] } }, '找不到「首里城」。換個寫法再查，或直接拖動地圖定位。'],
    ['查詢失敗', '首里城', { status: 500, body: {} }, '現在查不到地址。請確認網路後再查一次，或直接拖動地圖定位。'],
    ['暫停', '首里城', { status: 503, body: QUOTA }, '地圖查詢暫停中。仍可直接拖動地圖定位。'],
  ])('%s', async (_name, query, response, message) => {
    respond = (c) => (c.path === '/places/autocomplete' ? response : undefined);
    await open('?tab=custom');
    type('地址', query);
    enter();
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('候選沒有可用的位置：說明並留著其他候選', async () => {
    respond = (c) => (c.path.startsWith('/places/resolve') ? { status: 200, body: { lat: null, lng: null } } : undefined);
    await open('?tab=custom');
    type('地址', '首里城');
    enter();
    fireEvent.click(await screen.findByRole('button', { name: /首里城公園/ }));
    expect(await screen.findByText('這個地址沒有可用的位置。請改選其他候選，或直接拖動地圖定位。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /首里城公園/ })).toBeInTheDocument();
    expect(screen.getByText(/^還沒選位置/)).toBeInTheDocument();
  });
});
