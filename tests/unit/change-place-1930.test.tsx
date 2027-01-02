import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import EditEntryPage from '../../src/pages/EditEntryPage';
import { getToasts, resetToasts } from '../../src/lib/toastBus';
import { __resetTravelRecomputeState } from '../../src/lib/travelRecompute';
import { passTime } from './__helpers__/fakeClock';
import { pickMenu } from './__helpers__/tripSelect';

type Row = Record<string, unknown>;
type Call = { path: string; method: string; body: Row };
const STEP = '/trip/t1/stop/42/change-poi';
const ALTERNATE = `${STEP}?mode=alternate`;
const FOUND = [
  { place_id: 'p1', name: '淺草寺', address: '東京都台東區', lat: 35.71, lng: 139.79, category: 'buddhist_temple', rating: 4.5 },
  { place_id: 'p2', name: '一蘭拉麵', address: '東京都新宿區', lat: 35.69, lng: 139.7, category: 'ramen_restaurant' },
];
const FAVORITES = [{ id: 9, poiId: 321, poiName: '首里城', poiAddress: '那霸市首里', poiLat: 26.217, poiLng: 127.719, poiType: 'attraction' }];
let calls: Call[] = [];
let version: string;
let master: Row | null;
let respond: (call: Call) => Response | Promise<Response> | undefined = () => undefined;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fail = (status: number, code: string) => json({ error: { code, message: 'x' } }, status);

function read(path: string): unknown {
  const entry = { id: 42, master, alternates: [], entryPoisVersion: version };
  if (path === '/my-trips') return [{ tripId: 't1', name: '東京', role: 'owner' }];
  if (path === '/trips/t1') return { destinations: [{ name: '東京', lat: 35, lng: 139 }] };
  if (path === '/trips/t1/entries/42') return { ...entry, dayId: 7, startTime: '12:00', endTime: '13:30' };
  if (path === '/trips/t1/days') return [{ id: 7, dayNum: 3 }];
  if (path === '/trips/t1/days/3') return { id: 7, dayNum: 3, timeline: [entry] };
  if (path === '/poi-favorites') return FAVORITES;
  if (path === '/places/autocomplete') return { predictions: [{ placeId: 'a1', primaryText: '首里城公園', secondaryText: '那霸市' }] };
  return {};
}
vi.mock('../../src/lib/apiClient', () => {
  const record = (path: string, init?: RequestInit): Call => {
    const call = { path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : {} };
    calls.push(call);
    return call;
  };
  return {
    apiFetch: async (path: string, init?: RequestInit) => { record(path, init); return structuredClone(read(path)); },
    apiFetchRaw: async (path: string, init?: RequestInit) => {
      const custom = await respond(record(path, init));
      if (custom) return custom;
      if (path.startsWith('/poi-search')) return json({ results: FOUND });
      if (path.startsWith('/places/resolve')) return json({ lat: 26.217, lng: 127.719 });
      return json({});
    },
  };
});
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'u1' }, loading: false }) }));
const centers: unknown[] = [];
vi.mock('../../src/hooks/useGoogleMap', () => ({
  useGoogleMap: ({ center }: { center: unknown }) => { centers.push(center); return { containerRef: { current: null }, map: null, loadError: null }; },
}));

async function open(path = STEP) {
  const router = createMemoryRouter([
    { path: '/trip/:tripId/stop/:entryId/:action', element: <EditEntryPage /> },
    { path: '*', element: <p>行程頁</p> },
  ], { initialEntries: ['/trips?selected=t1', path], initialIndex: 1 });
  render(<RouterProvider router={router} />);
  await screen.findByTestId('change-poi-tab-search');
  return router;
}
const submit = () => screen.getByTestId('change-poi-submit');
const tab = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
async function search(name: string) {
  type('搜尋地點', '東京');
  fireEvent.keyDown(screen.getByLabelText('搜尋地點'), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('radio', { name: new RegExp(name) }));
}
const sent = () => calls.filter((c) => /\/(poi-id|alternates)$/.test(c.path));
const left = () => screen.findByText('行程頁');

beforeEach(() => {
  calls = [];
  centers.length = 0;
  version = '5';
  master = { poiId: 100, name: '花織そば', type: 'restaurant', lat: 26.3, lng: 127.7 };
  respond = () => undefined;
  resetToasts();
  __resetTravelRecomputeState();
});
afterEach(() => { vi.useRealTimers(); });

describe('換景點', () => {
  it('寫出目前的地點與不變的時間；只能選一個，按 ✓ 才換，並重算那一天', async () => {
    await open();
    expect(await screen.findByTestId('change-poi-current')).toHaveTextContent('花織そば12:00–13:30 · 時間不變');
    expect(screen.getByText('輸入至少 2 個字，再按「搜尋」。')).toBeVisible();
    expect(submit()).toHaveAccessibleName('換成這個地點');
    expect(submit()).toBeDisabled();
    await search('淺草寺');
    fireEvent.click(screen.getByRole('radio', { name: /一蘭拉麵/ }));
    expect(screen.getByRole('radio', { name: /淺草寺/ })).not.toBeChecked();
    expect(sent()).toEqual([]);
    fireEvent.click(submit());
    await left();
    expect(sent()).toEqual([{ path: '/trips/t1/entries/42/poi-id', method: 'PUT', body: { name: '一蘭拉麵', address: '東京都新宿區', lat: 35.69, lng: 139.7, category: 'ramen_restaurant', type: 'restaurant', source: 'google', place_id: 'p2', entryPoisVersion: '5' } }]);
    expect(getToasts().map((t) => t.message)).toEqual(['已換景點']);
    expect(calls.filter((c) => c.path.includes('recompute-travel')).map((c) => c.path)).toEqual([expect.stringMatching(/day=3/)]);
  });

  it('打字不查，按 Enter 才查一次（#1935）', async () => {
    await open();
    const searches = () => calls.filter((c) => c.path.startsWith('/poi-search'));
    vi.useFakeTimers();
    type('搜尋地點', '東京');
    await passTime(1000);
    expect(searches()).toEqual([]);
    vi.useRealTimers();
    fireEvent.click(screen.getByRole('button', { name: '搜尋「東京」' }));
    expect(await screen.findByRole('radio', { name: /淺草寺/ })).toBeVisible();
    expect(searches()).toHaveLength(1);
  });

  it('選了收藏就取代搜尋選的；只換目前分頁看得到的選擇', async () => {
    await open(`${STEP}?tab=search`);
    await search('淺草寺');
    tab('收藏');
    const favorite = await screen.findByRole('radio', { name: /首里城/ });
    expect(submit()).toBeDisabled();
    fireEvent.click(favorite);
    expect(submit()).toBeEnabled();
    tab('搜尋');
    expect(screen.getByRole('radio', { name: /淺草寺/ })).not.toBeChecked();
    tab('收藏');
    fireEvent.click(submit());
    await left();
    expect(sent()[0]!.body).toEqual({ poiId: 321, entryPoisVersion: '5' });
  });

  it('自訂：地址按 Enter 才查，打字不查；地圖從目前的地點開始，沒有時間與備註', async () => {
    await open(`${STEP}?tab=custom`);
    await waitFor(() => expect(centers[centers.length - 1]).toEqual({ lat: 26.3, lng: 127.7 }));
    expect(screen.queryByText('時間（選填）')).toBeNull();
    expect(screen.queryByLabelText('備註')).toBeNull();
    type('地點名稱', '集合點');
    expect(screen.getByText('自訂地點還沒填完：缺位置。')).toBeVisible();
    vi.useFakeTimers();
    type('地址', '首');
    type('地址', '首里城');
    await passTime(1000);
    const lookups = () => calls.filter((c) => c.path.startsWith('/places/'));
    expect(lookups()).toEqual([]);
    vi.useRealTimers();
    fireEvent.keyDown(screen.getByLabelText('地址'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('button', { name: /首里城公園/ }));
    await waitFor(() => expect(submit()).toBeEnabled());
    expect(lookups()).toHaveLength(2);
    pickMenu(screen.getByTestId('change-poi-step'), /分類/, '住宿');
    fireEvent.click(submit());
    await left();
    expect(sent()[0]!.body).toEqual({ name: '集合點', lat: 26.217, lng: 127.719, type: 'hotel', source: 'custom', entryPoisVersion: '5' });
  });

  it('改過才問捨棄', async () => {
    const router = await open();
    await search('淺草寺');
    fireEvent.click(screen.getByTestId('change-poi-step-back'));
    expect(router.state.location.pathname).toBe(STEP);
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    await left();
    expect(sent()).toEqual([]);
  });

  it('沒換成：選擇還在，可以再按 ✓', async () => {
    await open();
    await search('淺草寺');
    respond = (c) => (c.path.endsWith('/poi-id') ? fail(500, 'SYS_INTERNAL') : undefined);
    fireEvent.click(submit());
    expect(await screen.findByTestId('change-poi-error')).toHaveTextContent('換景點失敗，請稍後再試。你的選擇還在。');
    expect(screen.getByRole('radio', { name: /淺草寺/ })).toBeChecked();
    expect(submit()).toBeEnabled();
  });

  it('旅伴剛改過：重新載入後保留選擇，再按一次用新版本送出', async () => {
    await open();
    await search('淺草寺');
    respond = (c) => {
      if (!c.path.endsWith('/poi-id') || c.body.entryPoisVersion === '6') return undefined;
      version = '6';
      master = { poiId: 101, name: '旅伴換的店', type: 'restaurant' };
      return fail(409, 'STALE_ENTRY');
    };
    fireEvent.click(submit());
    expect(await screen.findByTestId('change-poi-error')).toHaveTextContent('這個停留點的地點剛被更新，已重新載入。你的選擇還在，請再按一次 ✓。');
    expect(screen.getByTestId('change-poi-current')).toHaveTextContent('旅伴換的店');
    fireEvent.click(submit());
    await left();
    expect(sent().map((c) => c.body.entryPoisVersion)).toEqual(['5', '6']);
  });

  it('車程沒有更新成功：說明停留點已儲存', async () => {
    respond = (c) => (c.path.includes('recompute-travel') ? fail(500, 'SYS_INTERNAL') : undefined);
    await open();
    await search('淺草寺');
    fireEvent.click(submit());
    await left();
    await waitFor(() => expect(getToasts().map((t) => t.message)).toContain('停留點已儲存，但車程更新失敗，重新整理後再試'));
  });

  it('還沒有正選時，寫「還沒有選地點」', async () => {
    master = null;
    await open();
    expect(await screen.findByTestId('change-poi-current')).toHaveTextContent('還沒有選地點');
  });
});

describe('加入備選', () => {
  it('同一個畫面，送到備選；不重算車程，也沒有「目前」', async () => {
    await open(ALTERNATE);
    expect(screen.getByRole('dialog', { name: '加入備選' })).toBeVisible();
    expect(submit()).toHaveAccessibleName('加入備選');
    expect(screen.queryByTestId('change-poi-current')).toBeNull();
    await search('淺草寺');
    fireEvent.click(submit());
    await left();
    expect(sent().map((c) => [c.method, c.path, c.body.name])).toEqual([['POST', '/trips/t1/entries/42/alternates', '淺草寺']]);
    expect(calls.some((c) => c.path.includes('recompute-travel'))).toBe(false);
    expect(getToasts().map((t) => t.message)).toEqual(['已加入備選']);
  });

  it('已經在這個停留點裡：請選別的', async () => {
    respond = (c) => (c.path.endsWith('/alternates') ? fail(409, 'DUPLICATE_POI') : undefined);
    await open(ALTERNATE);
    await search('淺草寺');
    fireEvent.click(submit());
    expect(await screen.findByTestId('change-poi-error')).toHaveTextContent('這個地點已經在這個停留點裡了，請選別的地點。');
  });
});
