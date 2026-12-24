/**
 * EditEntryPage — 編輯停留點（時間、說明、地點摘要、刪除）與推入的「管理地點」。
 *
 * 驗：
 *   - 欄位順序與既有值；停留時間自動算出；交通方式不在這裡（由時間軸的交通段處理）
 *   - 停下 800ms 自動儲存；按 ✓ 立刻存完再關；失敗時留在原處，明確捨棄才離開
 *   - 管理地點：正選、備選的排序／移除／設為正選，分類、訂位、備註逐列自動儲存
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import EditEntryPage from '../../src/pages/EditEntryPage';
import { pickTime } from './__helpers__/tripTimePicker';

const navigateSpy = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => {
      const navigate = actual.useNavigate();
      return ((...args: Parameters<typeof navigate>) => {
        navigateSpy(...args);
        return navigate(...args);
      }) as typeof navigate;
    },
  };
});

vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { email: 'user@test.com' }, loading: false }),
}));

// Stub apiFetch / apiFetchRaw
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  apiFetchRaw: vi.fn(),
}));

import { apiFetch, apiFetchRaw } from '../../src/lib/apiClient';

// API 走 json() 自動 deepCamel → fixture 必須用 camelCase 對齊 real API。
// v2.26.0 ship 時 fixture 用 snake_case，跟 frontend code 同款，CI mask 掉
// 真實 API 用 camelCase 的事實 → production 一上線就壞（time 空白 + POI 卡
// 全消失），但測試從沒驗到。v2.26.3 補修 + 同步 fixture。
// v2.34.0: entry-level note 已 DROP (migration 0078)。Entry.note 不再存在於
// trip_entries；每個 POI 各自帶 note（trip_entry_pois.note）。fixture 移除 entry.note。
const ENTRY = {
  id: 42,
  dayId: 7,
  title: '花織そば',
  time: '12:00-13:30',
  startTime: '12:00',
  endTime: '13:30',
  // v2.55.x: entry.description（活動說明，trip_entries.description）可編輯。
  description: '放好行李休息一下，準備晚餐出門',
  poiId: 100,
};

const DAYS = [{ id: 7, dayNum: 3 }];
const DAY_DATA = {
  id: 7,
  dayNum: 3,
  timeline: [
    { id: 41, title: '首里城', poiType: 'attraction' },
    { id: 42, title: '花織そば', poiType: 'restaurant' },
  ],
};

// v2.27.0 multi-POI per entry — DAY_DATA with master + alternates
const DAY_DATA_WITH_ALTS = {
  id: 7,
  dayNum: 3,
  timeline: [
    { id: 41, title: '首里城', poiType: 'attraction' },
    {
      id: 42,
      title: '花織そば',
      poiType: 'restaurant',
      // v2.34.0 — master 與 alternate 各自帶 per-POI note（trip_entry_pois.note）。
      master: { poiId: 100, name: '花織そば', type: 'restaurant', note: '正選備註：必點黑豚叉燒' },
      alternates: [
        // v2.28.0 — alternates surface restaurant fields (price/hours/reservation)
        {
          poiId: 201,
          name: '首里そば',
          sortOrder: 2,
          type: 'restaurant',
          category: null,
          hours: '11:00-18:00',
          rating: 4.5,
          price: '$',
          reservation: '無需預約',
          reservationUrl: null,
          note: '備選備註：赤湯辣味推薦',
        },
        {
          poiId: 202,
          name: 'やんばる食堂',
          sortOrder: 3,
          type: 'restaurant',
          category: null,
          hours: null,
          rating: null,
          price: null,
          reservation: '需電話預約',
          reservationUrl: 'https://example.com/r',
          // 空 note → 顯示「+ 加備註」affordance
          note: null,
        },
      ],
      entryPoisVersion: '2026-05-11T12:00:00',
    },
  ],
};

// v2.28.1 cross-region warning — master + alternates with lat/lng + sibling day entry coords
// 沖繩三點 (那覇~美國村) → 全部 < 30km from day average。Tokyo alternate (poiId=303) > 50km
// trigger warning. 同區 alternate (poiId=302) < 30km no warning。
const DAY_DATA_WITH_GEO = {
  id: 7,
  dayNum: 3,
  timeline: [
    {
      id: 41,
      title: '首里城',
      poiType: 'attraction',
      master: { poiId: 99, name: '首里城', type: 'attraction', lat: 26.2173, lng: 127.7195 },
      alternates: [],
      entryPoisVersion: '2026-05-11T12:00:00',
    },
    {
      id: 42,
      title: '花織そば',
      poiType: 'restaurant',
      master: { poiId: 100, name: '花織そば', type: 'restaurant', lat: 26.2124, lng: 127.6792 },
      alternates: [
        {
          poiId: 302,
          name: '北谷美食街',
          sortOrder: 2,
          type: 'restaurant',
          category: null,
          lat: 26.3158, lng: 127.7591, // 美國村 — 同區
        },
        {
          poiId: 303,
          name: 'Tokyo Tower 餐廳',
          sortOrder: 3,
          type: 'restaurant',
          category: null,
          lat: 35.6586, lng: 139.7454, // 東京 — 跨區
        },
      ],
      entryPoisVersion: '2026-05-11T12:00:00',
    },
  ],
};

const DAY_DATA_NO_ALTS = {
  id: 7,
  dayNum: 3,
  timeline: [
    { id: 41, title: '首里城', poiType: 'attraction' },
    {
      id: 42,
      title: '花織そば',
      poiType: 'restaurant',
      master: { poiId: 100, name: '花織そば', type: 'restaurant' },
      alternates: [],
      entryPoisVersion: '2026-05-11T12:00:00',
    },
  ],
};

function setupApiMocks() {
  (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    if (url.includes('/entries/42')) return Promise.resolve(ENTRY);
    if (url.endsWith('/days')) return Promise.resolve(DAYS);
    if (url.includes('/days/3')) return Promise.resolve(DAY_DATA);
    return Promise.resolve(null);
  });
  (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation(() => Promise.resolve(new Response('', { status: 200 })));
}

function renderPage(step: 'edit' | 'places' = 'edit') {
  const router = createMemoryRouter([
    { path: '/trip/:tripId/stop/:entryId/:action', element: <EditEntryPage /> },
    { path: '/trips', element: <div>行程頁</div> },
    { path: '/map', element: <div>地圖頁</div> },
  ], { initialEntries: ['/trips?selected=old', `/trip/okinawa-2026/stop/42/${step}`], initialIndex: 1 });
  render(<RouterProvider router={router} />);
  return router;
}

const EDIT_PATH = '/trip/okinawa-2026/stop/42/edit';
const PLACES_PATH = '/trip/okinawa-2026/stop/42/places';
const pressDone = () => fireEvent.click(screen.getByTestId('edit-entry-done'));
const pressBack = () => fireEvent.click(screen.getByTestId('edit-entry-places-back'));
const discardButton = () => screen.queryByTestId('edit-entry-page-discard');
const openMenu = (poiId: number) => fireEvent.click(screen.getByTestId(`edit-entry-alt-more-${poiId}`));

beforeEach(() => {
  vi.clearAllMocks();
  navigateSpy.mockClear();
  setupApiMocks();
});

describe('EditEntryPage — 載入 + 初始呈現', () => {
  it('載入 entry → 起訖時間 picker trigger 顯示既有值', async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-start-time')).toBeTruthy();
    });
    // v2.33.21: native <input type="time"> → TripTimePicker (button trigger 顯示時間)
    const startTrigger = screen.getByTestId('edit-entry-start-time').querySelector('button');
    const endTrigger = screen.getByTestId('edit-entry-end-time').querySelector('button');
    expect(startTrigger).toHaveTextContent('12:00');
    expect(endTrigger).toHaveTextContent('13:30');
  });

  // v2.34.0: entry-level「備註」section（trip_entries.note）已移除，改 per-POI 備註。
  it('不再渲染 entry-level「備註」section（migration 0078 DROP）', async () => {
    setupAltsMocks();
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-place')).toBeTruthy();
    });
    expect(screen.queryByTestId('edit-entry-note-section')).toBeNull();
    expect(screen.queryByTestId('edit-entry-note')).toBeNull();
    expect(screen.queryByTestId('edit-entry-note-counter')).toBeNull();
  });

  it('標題只有「編輯停留點」，不帶行程名稱', async () => {
    renderPage();
    await screen.findByTestId('edit-entry-start-time');
    expect(screen.getByRole('dialog', { name: '編輯停留點' })).toBeTruthy();
    expect((apiFetch as ReturnType<typeof vi.fn>).mock.calls.some((c) => /\/trips\/[^/]+$/.test(String(c[0])))).toBe(false);
  });

  it('地點摘要只有正選，備選與換景點都在推入的「管理地點」', async () => {
    setupAltsMocks();
    const router = renderPage();
    const manage = await screen.findByTestId('edit-entry-manage-places');
    await waitFor(() => expect(manage).toHaveTextContent('備選 2'));
    expect(screen.getByTestId('edit-entry-place')).toHaveTextContent('花織そば');
    expect(screen.queryByTestId('edit-entry-alternates')).toBeNull();
    fireEvent.click(manage);
    expect(await screen.findByTestId('edit-entry-alternates')).toBeTruthy();
    expect(router.state.location.pathname).toBe(PLACES_PATH);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: '管理地點' })).toBeTruthy();
    pressBack();
    await waitFor(() => expect(router.state.location.pathname).toBe(EDIT_PATH));
  });

  it('管理地點 → 換成別的地點，在同一個視窗推入 change-poi', async () => {
    setupAltsMocks();
    const router = renderPage('places');
    fireEvent.click(await screen.findByTestId('edit-entry-change-poi'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/trip/okinawa-2026/stop/42/change-poi'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: '換景點' })).toBeTruthy();
  });

  it('停留時間由開始與結束自動算出', async () => {
    renderPage();
    expect(await screen.findByTestId('edit-entry-duration')).toHaveTextContent('1 小時 30 分');
    pickTime('edit-entry-end-time', '14:00');
    expect(screen.getByTestId('edit-entry-duration')).toHaveTextContent('2 小時');
  });

  // v2.27.0 regression test：POI 卡名稱必須 reflect master.name，不能被 entry.title 蓋掉。
  // QA finding: 在 4f4cad2 修復前，master swap 後 POI card 還是顯示舊 entry.title。
  // Initial useEffect was overwriting refreshEntryPois 設的 master-aware value。
  it('POI 卡名稱優先用 master.name 而非 entry.title（master swap 不被覆寫）', async () => {
    (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url.includes('/entries/42')) return Promise.resolve({ ...ENTRY, title: 'Old Stale Title' });
      if (url.endsWith('/days')) return Promise.resolve(DAYS);
      if (url.includes('/days/3')) return Promise.resolve({
        id: 7, dayNum: 3,
        timeline: [
          {
            id: 42,
            title: 'Old Stale Title',
            poiType: 'attraction',
            // master.name 跟 me.title 不同 — 模擬 swap 後 entry.title 還沒同步
            master: { poiId: 999, name: 'New Master POI', type: 'hotel' },
            alternates: [],
            entryPoisVersion: '2026-05-12T00:00:00',
          },
        ],
      });
      return Promise.resolve(null);
    });
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-summary')).toBeTruthy();
    });
    const poiCard = screen.getByTestId('edit-entry-poi-summary');
    // 應顯示 master.name "New Master POI"，不是 entry.title "Old Stale Title"
    expect(poiCard.textContent).toContain('New Master POI');
    expect(poiCard.textContent).not.toContain('Old Stale Title');
    // type label：master.type='hotel' → '飯店' (v2.33.28 改 canonical POI_TYPE_LABELS)
    expect(poiCard.textContent).toContain('飯店');
  });

  it('交通方式不在這裡，改由時間軸的交通段處理', async () => {
    renderPage();
    await screen.findByTestId('edit-entry-time-section');
    await waitFor(() => expect(screen.getByTestId('edit-entry-heading')).toHaveTextContent('Day 3'));
    expect(document.querySelector('[data-testid^="edit-entry-mode"]')).toBeNull();
    expect(screen.queryByText('大眾運輸')).toBeNull();
  });
});

describe('EditEntryPage — 驗證 (v2.33.108)', () => {
  it('結束早於開始 → 欄位下方說明原因，不儲存；✓ 留在原處', async () => {
    const router = renderPage();
    await screen.findByTestId('edit-entry-start-time');
    pickTime('edit-entry-start-time', '14:00');
    expect(screen.getByTestId('edit-entry-time-section')).toHaveTextContent('結束時間要晚於開始時間。');
    pressDone();
    await waitFor(() => expect(discardButton()).toBeTruthy());
    expect(router.state.location.pathname).toBe(EDIT_PATH);
    expect(apiFetchRaw).not.toHaveBeenCalled();
  });
});

describe('EditEntryPage — auto-save (v2.33.108)', () => {
  it('改 start_time → debounce 後 PATCH /entries 含 start_time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-start-time')).toBeTruthy();
    });
    pickTime('edit-entry-start-time', '11:30');
    // useEffect debounce 800ms 後 fire handleSave
    await vi.advanceTimersByTimeAsync(900);
    await waitFor(() => {
      const calls = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls;
      const patchCall = calls.find((c: unknown[]) => {
        const opts = c[1] as { method?: string };
        return opts?.method === 'PATCH';
      });
      expect(patchCall).toBeTruthy();
      const opts = patchCall![1] as { body: string };
      const body = JSON.parse(opts.body);
      expect(body.start_time).toBe('11:30');
    });
    vi.useRealTimers();
  });

  // v2.34.0: entry-level note autosave 已移除，改 per-POI note autosave。
  // 見 describe('EditEntryPage — v2.34.0 per-POI 備註')。
});

describe('EditEntryPage — 離開', () => {
  const ok = () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  const rawMock = (fn: (url: string) => Promise<Response> | undefined) =>
    (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation((url: string) => fn(url) ?? Promise.resolve(ok()));
  const noteCalls = () => (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls.filter((c: unknown[]) => String(c[0]).includes('/pois/100'));
  const typeNote = async (value: string) => {
    fireEvent.click(await screen.findByTestId('edit-entry-poi-note-read-100'));
    fireEvent.change(screen.getByTestId('edit-entry-poi-note-input-100'), { target: { value } });
  };

  it('沒改東西按 ✓ → 直接關閉回到行程', async () => {
    const router = renderPage();
    await screen.findByTestId('edit-entry-start-time');
    pressDone();
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips'));
    expect(router.state.location.search).toBe('?selected=okinawa-2026');
    expect(apiFetchRaw).not.toHaveBeenCalled();
  });

  it('改值後馬上按 ✓ → 先存完再關，不問捨棄', async () => {
    const router = renderPage();
    await screen.findByTestId('edit-entry-start-time');
    pickTime('edit-entry-start-time', '11:30');
    pressDone();
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips'));
    const patch = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls.find((c) => (c[1] as RequestInit)?.method === 'PATCH');
    expect(JSON.parse((patch![1] as RequestInit).body as string)).toEqual({ start_time: '11:30' });
    expect(discardButton()).toBeNull();
  });

  it('備註還在儲存時返回：等 PATCH 完成才回編輯停留點（stale-race barrier）', async () => {
    let resolvePatch!: () => void;
    const patchGate = new Promise<void>((r) => { resolvePatch = r; });
    setupAltsMocks();
    rawMock((url) => (url.includes('/pois/100') ? patchGate.then(ok) : undefined));
    const router = renderPage('places');
    await typeNote('新備註內容');
    fireEvent.blur(screen.getByTestId('edit-entry-poi-note-input-100'));
    pressBack();
    await new Promise((r) => setTimeout(r, 0));
    expect(router.state.location.pathname).toBe(PLACES_PATH);
    resolvePatch();
    await waitFor(() => expect(router.state.location.pathname).toBe(EDIT_PATH));
    expect(noteCalls()).toHaveLength(1);
    expect(JSON.parse((noteCalls()[0]![1] as { body: string }).body).note).toBe('新備註內容');
  });

  it('備註儲存失敗時留在管理地點，再按一次返回會重試', async () => {
    setupAltsMocks();
    let attempts = 0;
    rawMock((url) => (url.includes('/pois/100') && ++attempts === 1 ? Promise.reject(new TypeError('Failed to fetch')) : undefined));
    const router = renderPage('places');
    await typeNote('待保存');
    pressBack();
    await waitFor(() => expect(discardButton()).toBeTruthy());
    expect(router.state.location.pathname).toBe(PLACES_PATH);
    fireEvent.click(screen.getByTestId('edit-entry-page-discard-scrim'));
    pressBack();
    await waitFor(() => expect(router.state.location.pathname).toBe(EDIT_PATH));
    expect(attempts).toBe(2);
  });

  it('備註 PATCH 超過等待上限時留在原處，晚到成功不會自行導覽或重送', async () => {
    let resolvePatch!: () => void;
    const gate = new Promise<void>((resolve) => { resolvePatch = resolve; });
    setupAltsMocks();
    rawMock((url) => (url.includes('/pois/100') ? gate.then(ok) : undefined));
    const router = renderPage('places');
    await typeNote('慢網保留內容');
    pressBack();
    await waitFor(() => expect(discardButton()).toBeTruthy(), { timeout: 1800 });
    fireEvent.click(screen.getByTestId('edit-entry-page-discard-scrim'));
    resolvePatch();
    await waitFor(() => expect(discardButton()).toBeNull());
    expect(router.state.location.pathname).toBe(PLACES_PATH);
    pressBack();
    await waitFor(() => expect(router.state.location.pathname).toBe(EDIT_PATH));
    expect(noteCalls()).toHaveLength(1);
  });

  it('明確捨棄後才離開失敗的備註，且不再重送', async () => {
    setupAltsMocks();
    rawMock((url) => (url.includes('/pois/100') ? Promise.resolve(new Response('無法儲存', { status: 503 })) : undefined));
    const router = renderPage('places');
    await typeNote('放棄內容');
    pressBack();
    await waitFor(() => expect(discardButton()).toBeTruthy());
    expect(router.state.location.pathname).toBe(PLACES_PATH);
    const sent = noteCalls().length;
    fireEvent.click(discardButton()!);
    await waitFor(() => expect(router.state.location.pathname).toBe(EDIT_PATH));
    expect(noteCalls()).toHaveLength(sent);
  });

  it('瀏覽器上一頁也等備註保存，失敗時保留原位置', async () => {
    setupAltsMocks();
    let attempts = 0;
    rawMock((url) => (url.includes('/pois/100') && ++attempts === 1 ? Promise.resolve(new Response('無法儲存', { status: 503 })) : undefined));
    const router = renderPage('places');
    await typeNote('上一頁前的筆記');
    await router.navigate(-1);
    await waitFor(() => expect(discardButton()).toBeTruthy());
    expect(router.state.location.pathname).toBe(PLACES_PATH);
    fireEvent.click(screen.getByTestId('edit-entry-page-discard-scrim'));
    await waitFor(() => expect(discardButton()).toBeNull());
    await router.navigate(-1);
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips'));
    expect(router.state.location.search).toBe('?selected=old');
    expect(attempts).toBe(2);
  });

  it('說明儲存失敗時留在原頁，不自動重送；再按 ✓ 重試', async () => {
    let attempts = 0;
    rawMock((url) => (url.includes('/entries/42') && ++attempts === 1 ? Promise.resolve(new Response('無法儲存', { status: 503 })) : undefined));
    const router = renderPage();
    const input = await screen.findByTestId('edit-entry-description-input') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '仍在本頁的說明' } });
    pressDone();
    await waitFor(() => expect(discardButton()).toBeTruthy());
    expect(screen.getByTestId('edit-entry-error')).toBeTruthy();
    expect(router.state.location.pathname).toBe(EDIT_PATH);
    expect(input.value).toBe('仍在本頁的說明');
    await new Promise((resolve) => setTimeout(resolve, 950));
    expect(attempts).toBe(1);
    fireEvent.click(screen.getByTestId('edit-entry-page-discard-scrim'));
    pressDone();
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips'));
    expect(attempts).toBe(2);
  });

  it('上一頁在未保存時被擋住，明確捨棄後才離開', async () => {
    rawMock(() => Promise.resolve(new Response('暫時無法儲存', { status: 503 })));
    const router = renderPage();
    fireEvent.change(await screen.findByTestId('edit-entry-description-input'), { target: { value: '未存的說明' } });
    await router.navigate(-1);
    await waitFor(() => expect(discardButton()).toBeTruthy());
    expect(router.state.location.pathname).toBe(EDIT_PATH);
    fireEvent.click(discardButton()!);
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips'));
  });

  it('整頁卸載時對未存表單請求瀏覽器原生提示', async () => {
    renderPage();
    fireEvent.change(await screen.findByTestId('edit-entry-description-input'), { target: { value: '尚未送出的內容' } });
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

// =========================================================================
// v2.27.0 Multi-POI per entry — alternates section + master swap + delete stop
// =========================================================================

function setupAltsMocks(dayDataOverride?: typeof DAY_DATA_WITH_ALTS) {
  const dayData = dayDataOverride ?? DAY_DATA_WITH_ALTS;
  (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    if (url.includes('/entries/42')) return Promise.resolve(ENTRY);
    if (url.endsWith('/days')) return Promise.resolve(DAYS);
    if (url.includes('/days/3')) return Promise.resolve(dayData);
    if (url.includes('/master')) return Promise.resolve({ masterPoiId: 201 });
    if (url.includes('/alternates/reorder')) return Promise.resolve({ order: [] });
    return Promise.resolve(null);
  });
  (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation(() => Promise.resolve(new Response('', { status: 200 })));
}

describe('EditEntryPage — v2.27.0 alternates section', () => {
  it('alternates 有 2 個 → 列出每一個', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-alternates')).toBeTruthy();
    });
    expect(screen.getByTestId('edit-entry-alt-row-201')).toBeTruthy();
    expect(screen.getByTestId('edit-entry-alt-row-202')).toBeTruthy();
  });

  it('alternates 為 0 → section 仍渲染 + 可進同一個加入備選畫面', async () => {
    setupAltsMocks(DAY_DATA_NO_ALTS);
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-alternates')).toBeTruthy();
    });
    expect(screen.queryByTestId('edit-entry-alt-empty')).toBeTruthy();
    expect(screen.getByTestId('edit-entry-alt-add').getAttribute('aria-label')).toBe('新增備選');
  });

  it('每列有「設為正選」，上移、下移、移除收在「…」；頭尾不能用的方向變淡', async () => {
    setupAltsMocks();
    renderPage('places');
    expect(await screen.findByTestId('edit-entry-alt-setmaster-201')).toBeTruthy();
    openMenu(201);
    expect(screen.getByTestId('edit-entry-alt-down-201')).toBeEnabled();
    expect(screen.getByTestId('edit-entry-alt-delete-201')).toBeTruthy();
    expect(screen.getByTestId('edit-entry-alt-up-201')).toBeDisabled();
    openMenu(202);
    expect(screen.getByTestId('edit-entry-alt-up-202')).toBeTruthy();
    expect(screen.getByTestId('edit-entry-alt-down-202')).toBeDisabled();
  });

  it('Tap 設為正選 → 開 confirm modal 含原正選與目標 POI 名稱', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-alt-setmaster-201')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-alt-setmaster-201'));
    await waitFor(() => {
      expect(screen.queryByTestId('confirm-modal')).toBeTruthy();
    });
    const modalText = screen.getByTestId('confirm-modal').textContent ?? '';
    expect(modalText).toMatch(/首里そば/);
    expect(modalText).toMatch(/花織そば/);
  });

  it('Confirm 設為正選 → 呼叫 PATCH /master with poiId + entryPoisVersion', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-alt-setmaster-201')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-alt-setmaster-201'));
    await waitFor(() => {
      expect(screen.queryByTestId('confirm-modal-confirm')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => {
      // #1261：/master 由 entry 變更 module 以 apiFetchRaw 發出
      const calls = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls;
      const masterCall = calls.find((c) => typeof c[0] === 'string' && (c[0] as string).includes('/master'));
      expect(masterCall).toBeTruthy();
      const opts = masterCall![1] as RequestInit;
      const body = JSON.parse(opts.body as string);
      expect(body.poiId).toBe(201);
      // round 4 fix A1: canonical field name is entryPoisVersion (matches GET response)
      expect(body.entryPoisVersion).toBe('2026-05-11T12:00:00');
    });
  });

  it('刪除整個停留點 button 渲染 + tap 開 confirm modal', async () => {
    setupAltsMocks();
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-delete-stop')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-delete-stop'));
    await waitFor(() => {
      expect(screen.queryByTestId('confirm-modal')).toBeTruthy();
    });
    const modalText = screen.getByTestId('confirm-modal').textContent ?? '';
    expect(modalText).toMatch(/刪除停留點/);
    expect(modalText).toMatch(/花織そば/);
    expect(modalText).toMatch(/2 個備選/);
  });

  it('Confirm 刪除停留點 → 呼叫 DELETE /entries/:id + navigate back', async () => {
    setupAltsMocks();
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-delete-stop')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-delete-stop'));
    await waitFor(() => {
      expect(screen.queryByTestId('confirm-modal-confirm')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => {
      const calls = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls;
      const deleteCall = calls.find((c) => {
        const url = String(c[0]);
        const opts = c[1] as RequestInit | undefined;
        return url.includes('/entries/42') && opts?.method === 'DELETE';
      });
      expect(deleteCall).toBeTruthy();
      expect(navigateSpy).toHaveBeenCalled();
    });
  });

  // v2.28.0 — restaurant inline info (price/hours/reservation) under type label
  describe('alternates row surface restaurant fields (v2.28.0)', () => {
    it('alternate type=restaurant 含 price/hours chips + reservation 可編 row', async () => {
      setupAltsMocks();
      renderPage('places');
      await waitFor(() => {
        expect(screen.queryByTestId('edit-entry-alt-row-201')).toBeTruthy();
      });
      const extra = screen.getByTestId('edit-entry-alt-row-201');
      expect(extra.textContent).toMatch(/\$/);          // price chip
      expect(extra.textContent).toMatch(/11:00-18:00/);  // hours chip
      // v2.55：reservation 從唯讀 chip 改成 PerPoiNoteRow 可編 row（不再在 extra chip 排）。
      const resvRow = screen.getByTestId('edit-entry-poi-reservation-read-201');
      expect(resvRow.textContent).toContain('無需預約');
    });

    it('reservationUrl 存在 → reservation row 右側顯外連 link（escUrl + noopener）', async () => {
      setupAltsMocks();
      renderPage('places');
      // alt 202 無 price/hours → extra chip 排不 render；reservation row 一定 render。
      await waitFor(() => {
        expect(screen.queryByTestId('edit-entry-poi-reservation-read-202')).toBeTruthy();
      });
      const resvRow = screen.getByTestId('edit-entry-poi-reservation-read-202');
      expect(resvRow.textContent).toContain('需電話預約');
      const link = resvRow.querySelector('a.tp-poi-note-link') as HTMLAnchorElement | null;
      expect(link).toBeTruthy();
      expect(link!.href).toBe('https://example.com/r');
      expect(link!.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('rating 存在 → 渲染 star + 數字', async () => {
      setupAltsMocks();
      renderPage('places');
      await waitFor(() => {
        expect(screen.queryByTestId('edit-entry-alt-row-201')).toBeTruthy();
      });
      const row = screen.getByTestId('edit-entry-alt-row-201');
      expect(row.textContent).toMatch(/4\.5/);
    });
  });

  it('移除備選 → confirm → DELETE /entries/42/alternates/201?entryPoisVersion=…（走 entry 變更 module）', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => expect(screen.queryByTestId('edit-entry-alt-more-201')).toBeTruthy());
    openMenu(201);
    fireEvent.click(screen.getByTestId('edit-entry-alt-delete-201'));
    await waitFor(() => expect(screen.queryByTestId('confirm-modal-confirm')).toBeTruthy());
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => {
      const calls = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls;
      const del = calls.find((c) => typeof c[0] === 'string' && (c[0] as string).includes('/alternates/201'));
      expect(del).toBeTruthy();
      expect(del![0]).toMatch(/\/alternates\/201\?entryPoisVersion=/);
      expect((del![1] as RequestInit).method).toBe('DELETE');
    });
  });

  it('備選下移一格 → PATCH /alternates/reorder { order, entryPoisVersion }（走 entry 變更 module）', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => expect(screen.queryByTestId('edit-entry-alt-more-201')).toBeTruthy());
    openMenu(201);
    fireEvent.click(screen.getByTestId('edit-entry-alt-down-201'));
    await waitFor(() => {
      const calls = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls;
      const re = calls.find((c) => typeof c[0] === 'string' && (c[0] as string).endsWith('/alternates/reorder'));
      expect(re).toBeTruthy();
      const body = JSON.parse((re![1] as RequestInit).body as string);
      expect(body.order).toHaveLength(2);
      expect(body.order[1]).toBe(201);
      expect(body.entryPoisVersion).toBe('2026-05-11T12:00:00');
    });
  });

  // 2026-12-16 daily-check：prod 同一秒兩筆 PATCH /alternates/reorder 409 STALE_ENTRY。
  // 409 後若不重抓，entryPoisVersion 卡在舊值，之後每次操作都必然 409，只能整頁重載。
  describe('備選排序／移除 — 409 STALE_ENTRY 後重抓版本', () => {
    const FRESH_VERSION = '2026-12-14T22:16:00';

    function setupStaleMocks(staleOn: (url: string, opts?: RequestInit) => boolean) {
      let server409Sent = false;
      const sentVersions: Array<string | null> = [];
      (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation((url: string, opts?: RequestInit) => {
        if (typeof url === 'string' && staleOn(url, opts)) {
          const body = opts?.body ? JSON.parse(opts.body as string) : null;
          const fromQuery = url.match(/entryPoisVersion=([^&]+)/)?.[1];
          sentVersions.push(body?.entryPoisVersion ?? (fromQuery ? decodeURIComponent(fromQuery) : null));
          if (!server409Sent) {
            server409Sent = true;
            return Promise.resolve(new Response(JSON.stringify({ error: { code: 'STALE_ENTRY' } }), { status: 409 }));
          }
          return Promise.resolve(new Response('{}', { status: 200 }));
        }
        return Promise.resolve(new Response('', { status: 200 }));
      });
      (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        if (url.includes('/entries/42')) return Promise.resolve(ENTRY);
        if (url.endsWith('/days')) return Promise.resolve(DAYS);
        if (url.includes('/days/3')) {
          // 409 之後 server 的 entryPoisVersion 已前進（其他分頁／協作者改過）
          if (!server409Sent) return Promise.resolve(DAY_DATA_WITH_ALTS);
          return Promise.resolve({
            ...DAY_DATA_WITH_ALTS,
            timeline: [
              DAY_DATA_WITH_ALTS.timeline[0],
              { ...DAY_DATA_WITH_ALTS.timeline[1], entryPoisVersion: FRESH_VERSION },
            ],
          });
        }
        return Promise.resolve(null);
      });
      return sentVersions;
    }

    it('排序 409 → 下一次排序帶重抓後的新 entryPoisVersion', async () => {
      const sent = setupStaleMocks((url, opts) => url.endsWith('/alternates/reorder') && opts?.method === 'PATCH');
      renderPage('places');
      await waitFor(() => expect(screen.queryByTestId('edit-entry-alt-more-201')).toBeTruthy());
      openMenu(201);
      fireEvent.click(screen.getByTestId('edit-entry-alt-down-201'));
      await waitFor(() => expect(sent).toHaveLength(1));
      await waitFor(() => expect(screen.queryByText('備選清單已在別處更新，已重新載入，請再試一次')).toBeTruthy());
      await waitFor(() => expect((screen.getByTestId('edit-entry-alt-setmaster-201') as HTMLButtonElement).disabled).toBe(false));
      openMenu(201);
      fireEvent.click(screen.getByTestId('edit-entry-alt-down-201'));
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent).toEqual(['2026-05-11T12:00:00', FRESH_VERSION]);
    });

    it('移除 409 → 下一次移除帶重抓後的新 entryPoisVersion', async () => {
      const sent = setupStaleMocks((url, opts) => url.includes('/alternates/201') && opts?.method === 'DELETE');
      renderPage('places');
      const removeOnce = async () => {
        await waitFor(() => expect((screen.getByTestId('edit-entry-alt-setmaster-201') as HTMLButtonElement).disabled).toBe(false));
        openMenu(201);
        fireEvent.click(screen.getByTestId('edit-entry-alt-delete-201'));
        await waitFor(() => expect(screen.queryByTestId('confirm-modal-confirm')).toBeTruthy());
        fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
      };
      await waitFor(() => expect(screen.queryByTestId('edit-entry-alt-more-201')).toBeTruthy());
      await removeOnce();
      await waitFor(() => expect(sent).toHaveLength(1));
      await waitFor(() => expect(screen.queryByText('備選清單已在別處更新，已重新載入，請再試一次')).toBeTruthy());
      await removeOnce();
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent).toEqual(['2026-05-11T12:00:00', FRESH_VERSION]);
    });

    it('排序 409 且重抓也失敗 → 不宣稱已重新載入，改請使用者重新整理頁面', async () => {
      const sent = setupStaleMocks((url, opts) => url.endsWith('/alternates/reorder') && opts?.method === 'PATCH');
      const base = (apiFetch as ReturnType<typeof vi.fn>).getMockImplementation()!;
      (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        if (sent.length > 0 && url.includes('/days/3')) return Promise.reject(new Error('network down'));
        return base(url);
      });
      renderPage('places');
      await waitFor(() => expect(screen.queryByTestId('edit-entry-alt-more-201')).toBeTruthy());
      openMenu(201);
      fireEvent.click(screen.getByTestId('edit-entry-alt-down-201'));
      await waitFor(() => expect(screen.queryByText('備選清單已在別處更新，請重新整理頁面後再試')).toBeTruthy());
      expect(screen.queryByText(/已重新載入/)).toBeNull();
    });
  });

  it('右上角 ＋ → 在同一個視窗推入加入備選', async () => {
    setupAltsMocks();
    const router = renderPage('places');
    fireEvent.click(await screen.findByTestId('edit-entry-alt-add'));
    expect(navigateSpy).toHaveBeenCalledWith('/trip/okinawa-2026/stop/42/change-poi?mode=alternate&tab=search', { state: { opStacked: true, depth: 2 } });
    await waitFor(() => expect(router.state.location.pathname).toBe('/trip/okinawa-2026/stop/42/change-poi'));
    expect(screen.getByRole('dialog', { name: '加入備選' })).toBeTruthy();
  });

  // Round 9 — 409 STALE_ENTRY 處理 (cross-tab safety + auto-retry on benign race)
  describe('handleSetAsMaster — 409 STALE_ENTRY 處理', () => {
    it('一次 PATCH /master 409 + refresh 後 master 不變 → 自動 retry 成功', async () => {
      setupAltsMocks();
      // 第一次 PATCH 409 STALE_ENTRY，第二次成功；DAY_DATA refresh 仍回原 master
      let patchCallCount = 0;
      (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation((url: string, opts?: RequestInit) => {
        if (typeof url === 'string' && url.includes('/master') && opts?.method === 'PATCH') {
          patchCallCount += 1;
          if (patchCallCount === 1) {
            return Promise.resolve(new Response(JSON.stringify({ error: { code: 'STALE_ENTRY' } }), { status: 409 }));
          }
          return Promise.resolve(new Response('{}', { status: 200 }));
        }
        return Promise.resolve(new Response('', { status: 200 }));
      });
      (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        if (url.includes('/entries/42')) return Promise.resolve({ ...ENTRY, entryPoisVersion: '999' });
        if (url.endsWith('/days')) return Promise.resolve(DAYS);
        if (url.includes('/days/3')) return Promise.resolve(DAY_DATA_WITH_ALTS);
        return Promise.resolve(null);
      });
      renderPage('places');
      await waitFor(() => {
        expect(screen.queryByTestId('edit-entry-alt-setmaster-201')).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId('edit-entry-alt-setmaster-201'));
      await waitFor(() => {
        expect(screen.queryByTestId('confirm-modal-confirm')).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
      await waitFor(() => {
        expect(patchCallCount).toBe(2); // 第一次 409，第二次成功 retry
      });
    });

    it('一次 PATCH /master 409 + refresh 後 master 已被其他 tab 改過 → abort retry + 顯示警示', async () => {
      // refresh 後 day data 回新 master poiId 999 (不是原 100) — 模擬 cross-tab swap
      const DAY_DATA_AFTER_OTHER_TAB_SWAP = {
        ...DAY_DATA_WITH_ALTS,
        timeline: [
          DAY_DATA_WITH_ALTS.timeline[0],
          {
            ...DAY_DATA_WITH_ALTS.timeline[1],
            master: { poiId: 999, name: '別人改成的店', type: 'restaurant' },
            entryPoisVersion: '999',
          },
        ],
      };
      let patchCallCount = 0;
      let refreshed = false;
      (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation((url: string, opts?: RequestInit) => {
        if (typeof url === 'string' && url.includes('/master') && opts?.method === 'PATCH') {
          patchCallCount += 1;
          return Promise.resolve(new Response(JSON.stringify({ error: { code: 'STALE_ENTRY' } }), { status: 409 }));
        }
        return Promise.resolve(new Response('', { status: 200 }));
      });
      (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        // 一開始回原 DAY_DATA_WITH_ALTS，refresh 後回 AFTER_OTHER_TAB_SWAP
        if (url.includes('/days/3')) {
          const data = refreshed ? DAY_DATA_AFTER_OTHER_TAB_SWAP : DAY_DATA_WITH_ALTS;
          refreshed = true;
          return Promise.resolve(data);
        }
        if (url.includes('/entries/42')) return Promise.resolve({ ...ENTRY, entryPoisVersion: '999' });
        if (url.endsWith('/days')) return Promise.resolve(DAYS);
        return Promise.resolve(null);
      });
      renderPage('places');
      await waitFor(() => {
        expect(screen.queryByTestId('edit-entry-alt-setmaster-201')).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId('edit-entry-alt-setmaster-201'));
      await waitFor(() => {
        expect(screen.queryByTestId('confirm-modal-confirm')).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
      await waitFor(() => {
        // Abort — 只有第一次 PATCH，沒 retry
        expect(patchCallCount).toBe(1);
        // 顯示 cross-tab 警示 message
        const errorEl = screen.queryByText(/已被改成/);
        expect(errorEl).toBeTruthy();
      });
    });

    it('PATCH /master 非 STALE_ENTRY 錯誤 → 不 retry，直接 surface error', async () => {
      let patchCallCount = 0;
      (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation((url: string, opts?: RequestInit) => {
        if (typeof url === 'string' && url.includes('/master') && opts?.method === 'PATCH') {
          patchCallCount += 1;
          return Promise.resolve(new Response(JSON.stringify({ error: { code: 'SYS_INTERNAL' } }), { status: 500 }));
        }
        return Promise.resolve(new Response('', { status: 200 }));
      });
      (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        if (url.includes('/entries/42')) return Promise.resolve(ENTRY);
        if (url.endsWith('/days')) return Promise.resolve(DAYS);
        if (url.includes('/days/3')) return Promise.resolve(DAY_DATA_WITH_ALTS);
        return Promise.resolve(null);
      });
      renderPage('places');
      await waitFor(() => {
        expect(screen.queryByTestId('edit-entry-alt-setmaster-201')).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId('edit-entry-alt-setmaster-201'));
      await waitFor(() => {
        expect(screen.queryByTestId('confirm-modal-confirm')).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
      await waitFor(() => {
        // 沒 retry — 只一次 call
        expect(patchCallCount).toBe(1);
      });
    });
  });
});

// =========================================================================
// v2.28.1 — 跨區警告 (master swap confirm modal)
//
// 當 swap 目標 POI 距當日其他 entries 平均位置 > 50km，confirm modal 顯紅字
// 「⚠ 新正選距離本日其他點 X km，可能跨區，確定？」。
// 反向：< 50km 不顯。
// =========================================================================
describe('EditEntryPage — v2.28.1 跨區警告', () => {
  function setupGeoMocks() {
    (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url.includes('/entries/42')) return Promise.resolve(ENTRY);
      if (url.endsWith('/days')) return Promise.resolve(DAYS);
      if (url.includes('/days/3')) return Promise.resolve(DAY_DATA_WITH_GEO);
      return Promise.resolve(null);
    });
    (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation(() => Promise.resolve(new Response('', { status: 200 })));
  }

  it('Tap 設為正選（跨區 alternate, > 50km）→ confirm modal 顯跨區警告', async () => {
    setupGeoMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-alt-setmaster-303')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-alt-setmaster-303'));
    await waitFor(() => {
      expect(screen.queryByTestId('confirm-modal')).toBeTruthy();
    });
    // Warning element should be visible with cross-region copy + distance number
    const warning = screen.getByTestId('confirm-modal-warning');
    expect(warning).toBeTruthy();
    expect(warning.textContent).toMatch(/跨區|距離本日其他點/);
    // ~1556 km from day center → 顯數字 (km 級)
    expect(warning.textContent).toMatch(/\d+\s*km/);
  });

  it('Tap 設為正選（同區 alternate, < 50km）→ confirm modal 不顯跨區警告', async () => {
    setupGeoMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-alt-setmaster-302')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-alt-setmaster-302'));
    await waitFor(() => {
      expect(screen.queryByTestId('confirm-modal')).toBeTruthy();
    });
    expect(screen.queryByTestId('confirm-modal-warning')).toBeNull();
  });
});

// =========================================================================
// v2.34.0 — per-POI 備註（Variant B「點擊編輯備註行」）
//
// entry-level note 已 DROP；master + 每個 alternate 各掛一條 trip_entry_pois.note。
// 顯示：有 note → 顯示文字（點擊就地展開 textarea）；空 → 「+ 加備註」affordance。
// 編輯：textarea autosave (800ms debounce / onBlur flush / ⌘↩ 完成 / esc 關閉) →
//   PATCH /trips/:id/entries/:eid/pois/:poiId { note }，LWW（不帶 entryPoisVersion）。
// =========================================================================
describe('EditEntryPage — v2.34.0 per-POI 備註', () => {
  it('master 摘要卡顯示正選 note（read state）', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-100')).toBeTruthy();
    });
    expect(screen.getByTestId('edit-entry-poi-note-read-100').textContent)
      .toContain('正選備註：必點黑豚叉燒');
  });

  it('有 note 的 alternate row 顯示該 note；空 note 的 row 顯示「+ 加備註」', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-201')).toBeTruthy();
    });
    // alt 201 有 note
    expect(screen.getByTestId('edit-entry-poi-note-read-201').textContent)
      .toContain('備選備註：赤湯辣味推薦');
    // alt 202 空 note → 「+ 加備註」affordance
    expect(screen.getByTestId('edit-entry-poi-note-read-202').textContent)
      .toContain('+ 加備註');
  });

  it('點擊 master note read row → 就地展開 textarea（edit state）', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-100')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-poi-note-read-100'));
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-input-100')).toBeTruthy();
    });
    const ta = screen.getByTestId('edit-entry-poi-note-input-100') as HTMLTextAreaElement;
    expect(ta.value).toBe('正選備註：必點黑豚叉燒');
  });

  it('Space 鍵在 master note read row → 開啟編輯（role="button" a11y，需支援 Enter+Space）', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-100')).toBeTruthy();
    });
    fireEvent.keyDown(screen.getByTestId('edit-entry-poi-note-read-100'), { key: ' ' });
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-input-100')).toBeTruthy();
    });
  });

  it('點擊空 note 的 alternate「+ 加備註」→ 展開空 textarea', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-202')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-poi-note-read-202'));
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-input-202')).toBeTruthy();
    });
    expect((screen.getByTestId('edit-entry-poi-note-input-202') as HTMLTextAreaElement).value).toBe('');
  });

  it('編輯 master note → debounce 後 PATCH /entries/42/pois/100 with { note }，不帶 entryPoisVersion', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-100')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-poi-note-read-100'));
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-input-100')).toBeTruthy();
    });
    const ta = screen.getByTestId('edit-entry-poi-note-input-100') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '改成新的正選備註' } });
    await vi.advanceTimersByTimeAsync(900);
    await waitFor(() => {
      const calls = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls;
      const poiNoteCall = calls.find((c: unknown[]) => {
        const url = String(c[0]);
        const opts = c[1] as { method?: string } | undefined;
        return url.includes('/entries/42/pois/100') && opts?.method === 'PATCH';
      });
      expect(poiNoteCall).toBeTruthy();
      const body = JSON.parse((poiNoteCall![1] as { body: string }).body);
      expect(body.note).toBe('改成新的正選備註');
      // LWW — 不帶 OCC token
      expect(body.entryPoisVersion).toBeUndefined();
    });
    vi.useRealTimers();
  });

  it('編輯 alternate note → debounce 後 PATCH /entries/42/pois/201 with { note }', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-201')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-poi-note-read-201'));
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-input-201')).toBeTruthy();
    });
    const ta = screen.getByTestId('edit-entry-poi-note-input-201') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '備選改新備註' } });
    await vi.advanceTimersByTimeAsync(900);
    await waitFor(() => {
      const calls = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls;
      const poiNoteCall = calls.find((c: unknown[]) => {
        const url = String(c[0]);
        const opts = c[1] as { method?: string } | undefined;
        return url.includes('/entries/42/pois/201') && opts?.method === 'PATCH';
      });
      expect(poiNoteCall).toBeTruthy();
      const body = JSON.parse((poiNoteCall![1] as { body: string }).body);
      expect(body.note).toBe('備選改新備註');
    });
    vi.useRealTimers();
  });

  it('清空 note → PATCH body note 為空字串（端點轉 null 清除）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-201')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-poi-note-read-201'));
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-input-201')).toBeTruthy();
    });
    const ta = screen.getByTestId('edit-entry-poi-note-input-201') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '' } });
    await vi.advanceTimersByTimeAsync(900);
    await waitFor(() => {
      const calls = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls;
      const poiNoteCall = calls.find((c: unknown[]) => {
        const url = String(c[0]);
        const opts = c[1] as { method?: string } | undefined;
        return url.includes('/entries/42/pois/201') && opts?.method === 'PATCH';
      });
      expect(poiNoteCall).toBeTruthy();
      const body = JSON.parse((poiNoteCall![1] as { body: string }).body);
      expect(body.note).toBe('');
    });
    vi.useRealTimers();
  });

  it('點「完成」按鈕 → flush + 回 read state', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-100')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-poi-note-read-100'));
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-done-100')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-poi-note-done-100'));
    await waitFor(() => {
      // textarea 收起，回到 read row
      expect(screen.queryByTestId('edit-entry-poi-note-input-100')).toBeNull();
      expect(screen.queryByTestId('edit-entry-poi-note-read-100')).toBeTruthy();
    });
  });

  it('textarea esc → flush + 關閉回 read state', async () => {
    setupAltsMocks();
    renderPage('places');
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-read-201')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-poi-note-read-201'));
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-input-201')).toBeTruthy();
    });
    const ta = screen.getByTestId('edit-entry-poi-note-input-201') as HTMLTextAreaElement;
    fireEvent.keyDown(ta, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-poi-note-input-201')).toBeNull();
    });
  });
});

// =========================================================================
// v2.55.x — entry.description 說明欄 + 起訖時間移到最上方 + 時間可清空
// =========================================================================
describe('EditEntryPage — entry.description 說明欄（v2.55.x）', () => {
  it('載入 entry → 說明 textarea 顯示 entry.description', async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-description-input')).toBeTruthy();
    });
    expect((screen.getByTestId('edit-entry-description-input') as HTMLTextAreaElement).value)
      .toBe('放好行李休息一下，準備晚餐出門');
  });

  it('欄位順序：時間 → 說明 → 地點 → 刪除', async () => {
    renderPage();
    const order = [
      await screen.findByTestId('edit-entry-time-section'),
      screen.getByTestId('edit-entry-description-input'),
      screen.getByTestId('edit-entry-place'),
      screen.getByTestId('edit-entry-delete-stop'),
    ];
    order.slice(1).forEach((el, i) => {
      expect(order[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  it('改說明 → debounce 後 PATCH /entries/42 含 description', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-description-input')).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId('edit-entry-description-input'), { target: { value: '改成新的活動說明' } });
    await vi.advanceTimersByTimeAsync(900);
    await waitFor(() => {
      const patchCall = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls.find((c: unknown[]) => {
        const opts = c[1] as { method?: string } | undefined;
        return String(c[0]).includes('/entries/42') && opts?.method === 'PATCH';
      });
      expect(patchCall).toBeTruthy();
      expect(JSON.parse((patchCall![1] as { body: string }).body).description).toBe('改成新的活動說明');
    });
    vi.useRealTimers();
  });

  it('清空說明（純空白）→ PATCH body.description 為 null', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-description-input')).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId('edit-entry-description-input'), { target: { value: '   ' } });
    await vi.advanceTimersByTimeAsync(900);
    await waitFor(() => {
      const patchCall = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls.find((c: unknown[]) => {
        const opts = c[1] as { method?: string } | undefined;
        return String(c[0]).includes('/entries/42') && opts?.method === 'PATCH';
      });
      expect(patchCall).toBeTruthy();
      expect(JSON.parse((patchCall![1] as { body: string }).body).description).toBeNull();
    });
    vi.useRealTimers();
  });

  it('展開的時間可以清除→ 點擊後 PATCH start_time null', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await waitFor(() => {
      expect(screen.queryByTestId('edit-entry-start-time')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('edit-entry-start-time').querySelector('button')!);
    fireEvent.click(screen.getByRole('button', { name: '清除時間' }));
    await vi.advanceTimersByTimeAsync(900);
    await waitFor(() => {
      const patchCall = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls.find((c: unknown[]) => {
        const opts = c[1] as { method?: string } | undefined;
        return String(c[0]).includes('/entries/42') && opts?.method === 'PATCH';
      });
      expect(patchCall).toBeTruthy();
      expect(JSON.parse((patchCall![1] as { body: string }).body).start_time).toBeNull();
    });
    vi.useRealTimers();
  });
});
