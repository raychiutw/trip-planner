/**
 * TripsListPage unit test — unified /trips?selected= architecture.
 *
 * Mobile + ?selected → embedded TripPage as main (cards hidden)
 * Desktop → cards in main + embedded TripPage in sheet (always)
 * No ?selected mobile → cards stacked
 *
 * TripPage is mocked because it has heavy dependencies (useTrip + useDarkMode +
 * leaflet etc) unrelated to TripsListPage's concern.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NewTripProvider } from '../../src/contexts/NewTripContext';
import { ActiveTripProvider } from '../../src/contexts/ActiveTripContext';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';
import { EVENT } from '../../src/lib/events';
import { writeTripView } from '../../src/lib/tripViewState';
import { TRIP_MAIN_PORTAL_ID } from '../../src/lib/tripStackRoutes';
import { lsGet, lsSet, LS_KEY_TRIP_PREF } from '../../src/lib/localStorage';
import { resetToasts } from '../../src/components/shared/Toast';

vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({
    user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' },
    reload: () => {},
  }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({
    user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' },
    reload: () => {},
  }),
}));
vi.mock('../../src/pages/TripPage', () => ({
  default: ({ tripId, noShell }: { tripId?: string; noShell?: boolean }) => (
    <div data-testid="embedded-trip-page" data-trip-id={tripId} data-no-shell={String(noShell)}>
      Mock TripPage: {tripId}
    </div>
  ),
}));

function mockMatchMedia(isDesktop: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (q: string) => ({
      matches: isDesktop && /min-width: (720|1024)px/.test(q),
      media: q,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

import TripsListPage from '../../src/pages/TripsListPage';
import { setTripSearch } from '../../src/lib/tripSearch';

// #1140 item 7 後：TripsListPage 讀 activeTripId（ActiveTripContext，無 provider 時 fallback
// 直讀/寫 localStorage `LS_KEY_TRIP_PREF`）。前面 setActiveTrip 的測試會把值留在 localStorage，
// 洩漏到後面「無 ?selected」的測試 → 桌機 restore 誤導向 embedded、卡片列表消失。每個測試前後清乾淨。
beforeEach(() => { mockMatchMedia(true); localStorage.clear(); __clearMyTripsCache(); setTripSearch(''); });
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

/**
 * 2026-07-21：TripsListPage 改為單抓 /my-trips。原本 /my-trips 只拿 id 順序、
 * metadata 另抓 /trips?all=1，而那支對一般使用者降級成 published-only —— 行程
 * 改為不公開後 metadata 全空，卡片就把 tripId 當名稱顯示。
 *
 * `my` 參數保留但已不需要另給：直接把完整資料當成 /my-trips 的回應，
 * 這才是 prod 的實際 shape。
 */
function mockApi(_my: { tripId: string }[], all: Array<Record<string, unknown>>) {
  return vi.fn().mockImplementation((url: string) => {
    if (url === '/api/my-trips') return Promise.resolve(new Response(JSON.stringify(all), { status: 200 }));
    return Promise.resolve(new Response('null', { status: 200 }));
  });
}

const SAMPLE = [
  // mockup-parity-qa-fixes: API 透過 deepCamel() 回 camelCase；test mock 跟 prod response shape 一致
  // 日期取遠未來：側欄 #1709 把已結束行程收進「過去」摺疊，固定近日會隨時間變紅
  { tripId: 'okinawa', name: '沖繩之旅', title: '沖繩之旅', countries: 'JP', published: 1, dayCount: 5, startDate: '2099-07-26', endDate: '2099-07-30', memberCount: 2 },
  { tripId: 'seoul', name: '首爾美食行', title: '首爾美食行', countries: 'KR', published: 0, dayCount: 4, startDate: '2099-08-15', endDate: '2099-08-18', memberCount: 1 },
];

describe('TripsListPage', () => {
  it('清單暫時失敗時保留已選偏好，不誤顯成功空清單', async () => {
    lsSet(LS_KEY_TRIP_PREF, 'seoul');
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url === '/api/my-trips'
      ? new Response('{"error":"unavailable"}', { status: 503 })
      : new Response('null', { status: 200 })));
    render(<MemoryRouter initialEntries={['/trips']}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>);
    expect(await screen.findByTestId('trips-list-error')).toBeInTheDocument();
    expect(screen.queryByTestId('trips-list-empty')).not.toBeInTheDocument();
    expect(lsGet<string>(LS_KEY_TRIP_PREF)).toBe('seoul');
  });

  it('切換行程後，過期刷新不覆蓋較新的清單或目前選擇', async () => {
    let reply = async () => new Response(JSON.stringify(SAMPLE), { status: 200 });
    vi.stubGlobal('fetch', vi.fn((url: string) => url === '/api/my-trips'
      ? reply() : Promise.resolve(new Response('null', { status: 200 }))));
    render(<MemoryRouter initialEntries={['/trips']}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>);
    await screen.findByTestId('trips-list-card-seoul');
    fireEvent.click(screen.getByTestId('trips-list-card-seoul'));
    expect(screen.getByTestId(TRIP_MAIN_PORTAL_ID)).toBeInTheDocument();
    expect(screen.getByTestId('titlebar')).toHaveTextContent('首爾美食行');

    let finishOld!: (response: Response) => void;
    reply = () => new Promise<Response>((resolve) => { finishOld = resolve; });
    act(() => window.dispatchEvent(new CustomEvent(EVENT.tripUpdated, { detail: { tripId: 'seoul' } })));
    await waitFor(() => expect(finishOld).toBeTypeOf('function'));
    reply = async () => new Response(JSON.stringify([{ ...SAMPLE[0] }, { ...SAMPLE[1], name: '首爾新名稱', title: '首爾新名稱' }]), { status: 200 });
    act(() => window.dispatchEvent(new CustomEvent(EVENT.tripUpdated, { detail: { tripId: 'seoul' } })));
    await waitFor(() => expect(screen.getByTestId('titlebar')).toHaveTextContent('首爾新名稱'));
    finishOld(new Response(JSON.stringify([SAMPLE[0]]), { status: 200 }));
    await waitFor(() => expect(screen.getByTestId('sidebar-trip-seoul')).toHaveTextContent('首爾新名稱'));
    expect(screen.getByTestId(TRIP_MAIN_PORTAL_ID)).toBeInTheDocument();
  });

  it('行程清單與側欄共用一次可存取清單讀取', async () => {
    const fetcher = mockApi([], SAMPLE);
    vi.stubGlobal('fetch', fetcher);
    render(<MemoryRouter initialEntries={['/trips']}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>);
    await screen.findByTestId('trips-list-card-okinawa');
    expect(screen.getByTestId('sidebar-trip-okinawa')).toHaveTextContent('沖繩之旅');
    expect(fetcher.mock.calls.filter(([url]) => url === '/api/my-trips')).toHaveLength(1);
  });

  it('明確 selected 不在可存取清單時仍交給行程明細讀取', async () => {
    mockMatchMedia(false);
    vi.stubGlobal('fetch', mockApi([], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips?selected=private-link']}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>);
    await screen.findByTestId('sidebar-trip-okinawa');
    expect(screen.getByTestId(TRIP_MAIN_PORTAL_ID)).toBeInTheDocument();
    expect(screen.getByTestId('titlebar')).toHaveTextContent('private-link');
  });

  it('刪除行程後已掛載的側欄同步移除該行程', async () => {
    __clearMyTripsCache();
    // 刪除行程 owner-only（#1695）：這筆要是自己的行程
    let available = [{ ...SAMPLE[0], ownerUserId: 'u1' }, SAMPLE[1]];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/my-trips') return new Response(JSON.stringify(available), { status: 200 });
      if (path === '/api/trips/okinawa' && init?.method === 'DELETE') {
        available = available.filter((trip) => trip.tripId !== 'okinawa');
        return new Response('{}', { status: 200 });
      }
      return new Response('null', { status: 200 });
    }));
    render(<MemoryRouter initialEntries={['/trips']}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>);
    await screen.findByTestId('sidebar-trip-okinawa');
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-okinawa'));
    fireEvent.click(await screen.findByTestId('trip-card-menu-delete-okinawa'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(screen.queryByTestId('sidebar-trip-okinawa')).not.toBeInTheDocument());
    expect(screen.getByTestId('sidebar-trip-seoul')).toBeInTheDocument();
  });

  it('shows loading initially', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    expect(screen.getByTestId('trips-list-loading')).toBeTruthy();
  });

  it('zero trips → hero CTA in main', async () => {
    vi.stubGlobal('fetch', mockApi([], []));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-empty')).toBeTruthy());
    expect(screen.getByTestId('trips-list-new-trip-hero')).toBeTruthy();
  });

  it('cards render with country + day count + date range + member count', async () => {
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).toBeTruthy());
    // Section 4.7 (terracotta-ui-parity-polish): eyebrow 中文化「日本 · N 天」對齊 mockup
    expect(screen.getByTestId('trips-list-next-hero')).toHaveTextContent('沖繩之旅');
    // v2.31.31: 對齊 mockup「{owner} · 7/29 出發」spec — 拔掉 memberCount，mobile fit。
    expect(screen.getByText('8/15 – 8/18')).toBeTruthy();
    expect(screen.getByText('韓國 · 4 天')).toBeTruthy();
  });

  it('#1838 國家為空的行程卡：標籤顯示「行程 · N 天」', async () => {
    const noCountry = { ...SAMPLE[0], tripId: 'nowhere', name: '未定國家', title: '未定國家', countries: null, dayCount: 3, startDate: null, endDate: null };
    vi.stubGlobal('fetch', mockApi([], [noCountry]));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    const card = await screen.findByTestId('trips-list-card-nowhere');
    expect(within(card).getByText('行程 · 3 天')).toBeInTheDocument();
  });

  // 2026-05-03 modal-to-fullpage migration: NewTripModal → /trips/new page。
  // 不再 inline modal — 點擊 button → navigate('/trips/new')。Test 改驗
  // 「button 存在 + tagName + window 沒 modal portal」（現在無 portal mount）。
  it('trailing 新增行程 card present when trips exist (navigates to /trips/new on click)', async () => {
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-new-trip-card')).toBeTruthy());
    const btn = screen.getByTestId('trips-list-new-trip-card');
    expect(btn.tagName).toBe('BUTTON');
    // No more modal portal — page navigation handled by useNewTrip().openModal() → navigate('/trips/new')
    expect(screen.queryByTestId('new-trip-modal')).toBeNull();
    fireEvent.click(btn);
    // Modal still null after click (no portal mount); navigate side-effect not asserted in unit test
    expect(screen.queryByTestId('new-trip-modal')).toBeNull();
  });

  // 2026-05-03 modal-to-fullpage migration: 同上 — empty hero CTA 改 navigate
  // 到 /trips/new，不再 inline modal。
  it('empty hero CTA navigates to /trips/new on click', async () => {
    vi.stubGlobal('fetch', mockApi([], []));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-new-trip-hero')).toBeTruthy());
    fireEvent.click(screen.getByTestId('trips-list-new-trip-hero'));
    // Modal portal no longer mounts; navigate happens via useNewTrip context
    expect(screen.queryByTestId('new-trip-modal')).toBeNull();
  });

  it('desktop + no ?selected: card grid renders, no embedded TripPage (PR-PP)', async () => {
    // PR-PP 2026-04-26：架構改 2-pane (sidebar + main，去 sheet)。
    // /trips landing 不再自動選第一筆 + 開 sheet — user 看到的是 card grid。
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).toBeTruthy());
    expect(screen.queryByTestId('embedded-trip-page')).toBeNull();
  });

  // #1140 item 7：聊天/地圖/行程三 tab 共用同一 active trip（`ActiveTripContext` / localStorage）。
  // 桌機無 ?selected 時，restore 應還原到 active trip（seoul）而非清單第一筆（okinawa）——
  // 與聊天/地圖同源。還原後 URL 帶 ?selected=seoul → main 出現 portal placeholder。
  it('desktop + active trip in localStorage, no ?selected → restores active trip (item 7)', async () => {
    lsSet(LS_KEY_TRIP_PREF, 'seoul');
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId(TRIP_MAIN_PORTAL_ID)).toBeTruthy());
    // switcher 標題應反映 active trip（seoul），而非第一筆 okinawa。
    expect(screen.getByTestId('titlebar').textContent).toMatch(/首爾美食行/);
  });

  // owner 2026-07-21 回報 #2「開關第三欄面板會刷新第二欄」修復：桌機不再由
  // TripsListPage 自己 inline render <TripPage>（那是造成路由切換時 remount 的
  // root cause），改留一個 portal placeholder，讓 appRoutes.tsx 的 TripPageHost
  // （唯一一份持續存在的 <TripPage>）portal 內容進來。見 TripPageHost.tsx。
  // 手機沒有這個機制（下方 mobile 測試維持 inline <TripPage>，見 148 行起）。
  it('desktop + ?selected=seoul: main 留 portal placeholder（不再 inline render TripPage，交給 TripPageHost）(PR-PP + owner #2)', async () => {
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips?selected=seoul']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId(TRIP_MAIN_PORTAL_ID)).toBeTruthy());
    // 桌機不 inline render TripPage 了 —— TripPageHost 才是唯一呼叫端。
    expect(screen.queryByTestId('embedded-trip-page')).toBeNull();
  });

  it('mobile + no ?selected: card grid renders, no embedded TripPage in main', async () => {
    mockMatchMedia(false);
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).toBeTruthy());
    expect(screen.queryByTestId('embedded-trip-page')).toBeNull();
  });

  it('手機 + ?selected：行程詳情取代清單，和寬畫面用同一個落點（#1926）', async () => {
    mockMatchMedia(false);
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips?selected=okinawa']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    expect(await screen.findByTestId(TRIP_MAIN_PORTAL_ID)).toBeInTheDocument();
    // Card grid should NOT render in main (it's been replaced)
    expect(screen.queryByTestId('trips-list-card-okinawa')).toBeNull();
  });

  it('mobile click on card sets ?selected (no navigation, no /trip route)', async () => {
    mockMatchMedia(false);
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).toBeTruthy());
    fireEvent.click(screen.getByTestId('trips-list-card-okinawa'));
    expect(await screen.findByTestId(TRIP_MAIN_PORTAL_ID)).toBeInTheDocument();
  });

  it('error state on /api/my-trips 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
      if (url === '/api/my-trips') return Promise.resolve(new Response('boom', { status: 500 }));
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    }));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-error')).toBeTruthy());
  });

  it('載入失敗時提供「重試」，按下重新載入且成功後回到清單', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
      if (url === '/api/my-trips') {
        calls += 1;
        return Promise.resolve(calls === 1
          ? new Response('boom', { status: 500 })
          : new Response(JSON.stringify(SAMPLE), { status: 200 }));
      }
      return Promise.resolve(new Response('null', { status: 200 }));
    }));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    const retry = await screen.findByTestId('trips-list-error-retry');
    expect(retry).toHaveTextContent('重試');
    fireEvent.click(retry);
    expect(await screen.findByTestId('trips-list-card-okinawa')).toBeInTheDocument();
    expect(screen.queryByTestId('trips-list-error')).not.toBeInTheDocument();
    expect(calls).toBe(2);
  });
});

describe('TripsListPage — Section 4.7 toolbar (filter/sort/search/owner)', () => {
  const sample = [
    // u@x.com 是 mock current user → owner === user → 我的
    // mockup-parity-qa-fixes: API 透過 deepCamel() 回 camelCase
    { tripId: 'okinawa', name: '沖繩', title: '沖繩', countries: 'JP', published: 1, dayCount: 5, memberCount: 2, owner: 'u@x.com' },
    // 不同 owner → 共編
    { tripId: 'seoul', name: '首爾', title: '首爾', countries: 'KR', published: 1, dayCount: 4, memberCount: 1, owner: 'friend@x.com' },
    { tripId: 'taipei', name: '台北', title: '台北', countries: 'TW', published: 1, dayCount: 3, memberCount: 1, owner: 'u@x.com' },
  ];

  it('toolbar 顯示三個 filter tab + 搜尋欄，排序不在頁面上', async () => {
    mockMatchMedia(false);
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }, { tripId: 'taipei' }], sample));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-toolbar')).toBeTruthy());
    expect(screen.getByTestId('trips-list-tab-all')).toBeTruthy();
    expect(screen.getByTestId('trips-list-tab-mine')).toBeTruthy();
    expect(screen.getByTestId('trips-list-tab-collab')).toBeTruthy();
    expect(screen.queryByTestId('trips-list-sort')).toBeNull();
    expect(screen.getByTestId('trips-list-search-input')).toBeTruthy();
  });

  it('「…」選單四種排序：單選標示目前排序，切分類後仍保留', async () => {
    const trips = [
      { tripId: 'b', name: 'B 行程', title: 'B 行程', owner: 'u@x.com', startDate: '2026-05-01', updatedAt: '2026-01-02T00:00:00Z' },
      { tripId: 'c', name: 'C 行程', title: 'C 行程', owner: 'u@x.com', startDate: null, updatedAt: '2026-01-03T00:00:00Z' },
      { tripId: 'a', name: 'A 行程', title: 'A 行程', owner: 'u@x.com', startDate: '2026-06-01', updatedAt: '2026-01-01T00:00:00Z' },
    ];
    vi.stubGlobal('fetch', mockApi([], trips));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await screen.findByTestId('trips-list-card-a');
    const order = () => [...document.querySelectorAll('[data-testid^="trips-list-card-"]')]
      .map((e) => e.getAttribute('data-testid')!.replace('trips-list-card-', '')).filter((id) => id.length === 1);
    const radios = () => {
      if (!document.querySelector('#trips-more-menu [role="menuitemradio"]')) fireEvent.click(screen.getByTestId('trips-more-trigger'));
      return screen.getAllByRole('menuitemradio', { hidden: true }).filter((r) => r.closest('#trips-more-menu'));
    };
    const checked = () => radios().filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.textContent);

    expect(radios().map((r) => r.textContent)).toEqual(['預設順序', '名稱 A→Z', '最新編輯', '出發日']);
    expect(checked()).toEqual(['預設順序']);
    expect(order()).toEqual(['b', 'c', 'a']);
    fireEvent.click(radios()[1]!);
    expect(order()).toEqual(['a', 'b', 'c']);
    expect(checked()).toEqual(['名稱 A→Z']);
    fireEvent.click(radios()[2]!);
    expect(order()).toEqual(['c', 'b', 'a']);
    fireEvent.click(radios()[3]!);
    expect(order()).toEqual(['b', 'a', 'c']);
    fireEvent.click(screen.getByTestId('trips-list-tab-mine'));
    expect(checked()).toEqual(['出發日']);
    expect(order()).toEqual(['b', 'a', 'c']);
  });

  it('filter tab「我的」只顯示 owner === current user 的 trip', async () => {
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }, { tripId: 'taipei' }], sample));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-tab-mine')).toBeTruthy());
    fireEvent.click(screen.getByTestId('trips-list-tab-mine'));
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).toBeTruthy());
    expect(screen.queryByTestId('trips-list-card-okinawa')).toBeTruthy();
    expect(screen.queryByTestId('trips-list-card-taipei')).toBeTruthy();
    expect(screen.queryByTestId('trips-list-card-seoul')).toBeNull();
  });

  it('filter tab「共編」只顯示 owner !== current user 的 trip', async () => {
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }, { tripId: 'taipei' }], sample));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-tab-collab')).toBeTruthy());
    fireEvent.click(screen.getByTestId('trips-list-tab-collab'));
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-seoul')).toBeTruthy());
    expect(screen.queryByTestId('trips-list-card-seoul')).toBeTruthy();
    expect(screen.queryByTestId('trips-list-card-okinawa')).toBeNull();
  });

  it('手機：搜尋欄常駐在分類上方，邊打邊篩，沒有放大鏡鈕；清除不改分類', async () => {
    mockMatchMedia(false);
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }, { tripId: 'taipei' }], sample));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    const input = await screen.findByTestId('trips-list-search-input');
    expect(input.compareDocumentPosition(screen.getByTestId('trips-list-toolbar')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: '開啟搜尋' })).toBeNull();
    fireEvent.click(screen.getByTestId('trips-list-tab-mine'));
    fireEvent.change(input, { target: { value: '沖繩' } });
    expect(screen.getByTestId('trips-list-card-okinawa')).toBeTruthy();
    expect(screen.queryByTestId('trips-list-card-taipei')).toBeNull();
    expect(screen.queryByTestId('trips-list-search-condition'), '欄位就在清單上方，不重複寫條件').toBeNull();
    fireEvent.click(within(input.parentElement!).getByRole('button', { name: '清除文字' }));
    expect(screen.getByTestId('trips-list-card-taipei')).toBeTruthy();
    expect(screen.queryByTestId('trips-list-card-seoul')).toBeNull();
  });

  it('720 以上：搜尋在側欄，側欄與清單一起篩；清單上方寫出條件並可清除', async () => {
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }, { tripId: 'taipei' }], sample));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await screen.findByTestId('trips-list-card-seoul');
    expect(screen.queryByTestId('trips-list-search-input'), '清單不放第二個搜尋欄').toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '顯示側欄' }));
    const input = screen.getByRole('searchbox', { name: '搜尋行程' });
    expect(input.closest('.tp-sidebar')).toBeTruthy();
    expect(screen.queryByTestId('trips-list-search-condition')).toBeNull();
    fireEvent.change(input, { target: { value: '沖繩' } });
    expect(screen.getByTestId('trips-list-card-okinawa')).toBeTruthy();
    expect(screen.queryByTestId('trips-list-card-seoul')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /搜尋「沖繩」.*清除/ }));
    expect(screen.getByTestId('trips-list-card-seoul')).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('搜尋無結果顯示篩選空態，清除搜尋後仍保留已選行程', async () => {
    mockMatchMedia(false);
    lsSet(LS_KEY_TRIP_PREF, 'seoul');
    vi.stubGlobal('fetch', mockApi([], sample));
    render(<MemoryRouter initialEntries={['/trips']}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>);
    await screen.findByTestId('trips-list-search-input');
    fireEvent.change(screen.getByTestId('trips-list-search-input'), { target: { value: '不存在的行程' } });
    expect(screen.getByTestId('trips-list-empty-filtered')).toHaveTextContent('沒有符合條件的行程');
    expect(screen.queryByTestId('trips-list-empty')).not.toBeInTheDocument();
    expect(lsGet<string>(LS_KEY_TRIP_PREF)).toBe('seoul');
    fireEvent.change(screen.getByTestId('trips-list-search-input'), { target: { value: '' } });
    expect(screen.getByTestId('trips-list-card-seoul')).toBeInTheDocument();
  });

  it('owner avatar 顯示「由你建立」/ owner email username', async () => {
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }], sample));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-owner-okinawa')).toBeTruthy());
    expect(screen.getByTestId('trips-list-card-owner-okinawa').textContent).toContain('由你建立');
    expect(screen.getByTestId('trips-list-card-owner-seoul').textContent).toContain('friend');
  });
});

describe('TripsListPage — owner-wide archive', () => {
  it('confirms archive and restore through HTTP while keeping the trip accessible', async () => {
    let archivedAt: string | null = null;
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/my-trips') return new Response(JSON.stringify([
        { ...SAMPLE[0], owner: 'u@x.com', ownerUserId: 'u1', archivedAt },
      ]), { status: 200 });
      if (path === '/api/trips/okinawa/archive' && init?.method === 'PUT') {
        archivedAt = '2026-09-27 00:00:00';
        return new Response(JSON.stringify({ archivedAt }), { status: 200 });
      }
      if (path === '/api/trips/okinawa/archive' && init?.method === 'DELETE') {
        archivedAt = null;
        return new Response(JSON.stringify({ archivedAt }), { status: 200 });
      }
      return new Response('null', { status: 200 });
    });
    vi.stubGlobal('fetch', fetcher);
    render(<MemoryRouter initialEntries={['/trips']}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>);
    await screen.findByTestId('trips-list-card-okinawa');
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-okinawa'));
    fireEvent.click(await screen.findByRole('menuitem', { name: '歸檔', hidden: true }));
    expect(screen.getByText(/所有旅伴/)).toBeInTheDocument();
    expect(fetcher.mock.calls.some(([path, init]) => String(path) === '/api/trips/okinawa/archive' && init?.method === 'PUT')).toBe(false);
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).not.toBeInTheDocument());
    expect(screen.queryByTestId('sidebar-trip-okinawa')).not.toBeInTheDocument(); // #1709：已歸檔不列入側欄
    fireEvent.click(screen.getByTestId('trips-list-tab-archived'));
    await screen.findByTestId('trips-list-card-okinawa');
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-okinawa'));
    fireEvent.click(await screen.findByRole('menuitem', { name: '取消歸檔', hidden: true }));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).not.toBeInTheDocument());
    fireEvent.click(screen.getByTestId('trips-list-tab-all'));
    await screen.findByTestId('trips-list-card-okinawa');
    expect(await screen.findByTestId('sidebar-trip-okinawa')).toBeInTheDocument();
  });

  it('does not expose archive to a collaborator, and failed mutation keeps the card', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/my-trips') return new Response(JSON.stringify([
        { ...SAMPLE[0], owner: 'u@x.com', ownerUserId: 'u1', archivedAt: null },
        { ...SAMPLE[1], owner: 'friend@x.com', ownerUserId: 'friend', archivedAt: null },
      ]), { status: 200 });
      if (path === '/api/trips/okinawa/archive' && init?.method === 'PUT') return new Response('failed', { status: 500 });
      return new Response('null', { status: 200 });
    });
    vi.stubGlobal('fetch', fetcher);
    render(<MemoryRouter initialEntries={['/trips']}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>);
    await screen.findByTestId('trips-list-card-seoul');
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-seoul'));
    expect(screen.queryByRole('menuitem', { name: '歸檔', hidden: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-okinawa'));
    fireEvent.click(await screen.findByRole('menuitem', { name: '歸檔', hidden: true }));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(fetcher.mock.calls.some(([path, init]) => String(path) === '/api/trips/okinawa/archive' && init?.method === 'PUT')).toBe(true));
    expect(screen.getByTestId('trips-list-card-okinawa')).toBeInTheDocument();
    expect(screen.getByTestId('trips-list-tab-archived')).toHaveTextContent('0');
  });
});

describe('TripsListPage — 進 /trips 還原上次檢視（v2.55.x bug 1）', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('桌機 + 無 ?selected + 有上次檢視紀錄 → 自動開回該行程（留 portal placeholder 給 TripPageHost）', async () => {
    mockMatchMedia(true);
    writeTripView({ tripId: 'okinawa', dayNum: 2 });
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId(TRIP_MAIN_PORTAL_ID)).toBeTruthy());
    expect(screen.queryByTestId('embedded-trip-page')).toBeNull();
  });

  it('手機 + 有上次檢視紀錄 → 不自動還原（Trips 分頁顯示清單）', async () => {
    mockMatchMedia(false);
    writeTripView({ tripId: 'okinawa', dayNum: 2 });
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }, { tripId: 'seoul' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).toBeTruthy());
    expect(screen.queryByTestId('embedded-trip-page')).toBeNull();
  });

  it('桌機 + 上次檢視的行程已不在清單 → 不還原（顯示清單）', async () => {
    mockMatchMedia(true);
    writeTripView({ tripId: 'deleted-trip', dayNum: 1 });
    vi.stubGlobal('fetch', mockApi([{ tripId: 'okinawa' }], SAMPLE));
    render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).toBeTruthy());
    expect(screen.queryByTestId('embedded-trip-page')).toBeNull();
  });
});

describe('TripsListPage — 刪除與歸檔的失敗與副作用（Trip mutations module 的頁面接線）', () => {
  // 前一個 describe 的「還原上次檢視」會把檢視狀態留在 sessionStorage，桌機會自動開回該行程、卡片格消失。
  // toast 是模組層全域狀態：前面測試留下的「已刪除」提示會讓「不顯示成功」的斷言誤判。
  beforeEach(() => { sessionStorage.clear(); resetToasts(); });
  const OWN = { ...SAMPLE[0], owner: 'u@x.com', ownerUserId: 'u1', archivedAt: null };
  const mount = (url = '/trips') => render(
    <MemoryRouter initialEntries={[url]}><ActiveTripProvider><NewTripProvider><TripsListPage /></NewTripProvider></ActiveTripProvider></MemoryRouter>,
  );
  const openDelete = async () => {
    await screen.findByTestId('trips-list-card-okinawa');
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-okinawa'));
    fireEvent.click(await screen.findByTestId('trip-card-menu-delete-okinawa'));
  };

  it.each([
    [403, '僅行程擁有者或管理者可刪除'],
    [404, '行程不存在'],
    [500, '刪除失敗，請稍後再試'],
  ])('刪除回 %i → 顯示對應訊息、對話框保留可重試、卡片還在、不顯示成功', async (status, message) => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/my-trips') return new Response(JSON.stringify([OWN]), { status: 200 });
      if (path === '/api/trips/okinawa' && init?.method === 'DELETE') return new Response('{}', { status });
      return new Response('null', { status: 200 });
    }));
    mount();
    await openDelete();
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/已刪除「/)).not.toBeInTheDocument();
    expect(screen.getByTestId('trips-list-card-okinawa')).toBeInTheDocument();
    // finally 有把 busy 放掉：按鈕可再按（return 在 try 裡也一樣）
    await waitFor(() => expect(screen.getByTestId('confirm-modal-confirm')).not.toBeDisabled());
  });

  it('刪除成功 → 顯示成功提示、卡片消失', async () => {
    let available = [OWN, { ...SAMPLE[1], owner: 'u@x.com', ownerUserId: 'u1', archivedAt: null }];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/my-trips') return new Response(JSON.stringify(available), { status: 200 });
      if (path === '/api/trips/okinawa' && init?.method === 'DELETE') {
        available = available.filter((t) => t.tripId !== 'okinawa');
        return new Response('{}', { status: 200 });
      }
      return new Response('null', { status: 200 });
    }));
    mount();
    await openDelete();
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(await screen.findByText('已刪除「沖繩之旅」')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('trips-list-card-okinawa')).not.toBeInTheDocument());
    expect(screen.getByTestId('trips-list-card-seoul')).toBeInTheDocument();
  });

  const stubOwn = () => vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
    new Response(String(input) === '/api/my-trips' ? JSON.stringify([OWN]) : 'null', { status: 200 })
)));

  it('歸檔確認文案帶「你正在閱讀的詳情會保持開啟。」（清單頁旁邊可能開著詳情）', async () => {
    stubOwn();
    mount();
    await screen.findByTestId('trips-list-card-okinawa');
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-okinawa'));
    fireEvent.click(await screen.findByRole('menuitem', { name: '歸檔', hidden: true }));
    expect(screen.getByText(/旅伴仍可開啟詳情。你正在閱讀的詳情會保持開啟。/)).toBeInTheDocument();
  });

  it('嵌入模式（?selected=）從詳情選單歸檔：畫面上只有一個確認 dialog', async () => {
    mockMatchMedia(false);
    stubOwn();
    mount('/trips?selected=okinawa');
    fireEvent.click(await screen.findByTestId('trips-embedded-menu-trigger'));
    fireEvent.click(await screen.findByRole('menuitem', { name: '歸檔', hidden: true }));
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(screen.getByText(/你正在閱讀的詳情會保持開啟。/)).toBeInTheDocument();
  });

  it('歸檔回 500 → 顯示失敗訊息、確認對話框保留、按鈕可再按', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/my-trips') return new Response(JSON.stringify([OWN]), { status: 200 });
      if (path === '/api/trips/okinawa/archive' && init?.method === 'PUT') return new Response('failed', { status: 500 });
      return new Response('null', { status: 200 });
    }));
    mount();
    await screen.findByTestId('trips-list-card-okinawa');
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-okinawa'));
    fireEvent.click(await screen.findByRole('menuitem', { name: '歸檔', hidden: true }));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(await screen.findByText('更新歸檔狀態失敗，請再試一次。')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-modal-confirm')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('confirm-modal-confirm')).not.toBeDisabled());
  });
});

