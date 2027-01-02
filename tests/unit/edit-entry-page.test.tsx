/**
 * EditEntryPage — 編輯停留點（時間、說明、地點摘要、刪除）與推入的「管理地點」。
 *
 * 驗：
 *   - 欄位順序與既有值；停留時間自動算出；交通方式不在這裡（由時間軸的交通段處理）
 *   - 按 ✓ 才送出，一次送完改過的欄位；失敗、衝突時留在原處，改過要離開先問
 *   - 管理地點：正選、備選的排序／移除／設為正選，分類、訂位、備註見 place-info-1930.test.tsx
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import EditEntryPage from '../../src/pages/EditEntryPage';
import { __resetTravelRecomputeState } from '../../src/lib/travelRecompute';
import { getToasts, resetToasts } from '../../src/lib/toastBus';
import { passTime } from './__helpers__/fakeClock';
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
import * as offline from '../../src/lib/offline';
import type { ConflictRecord } from '../../src/lib/offline/conflictStore';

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

function renderPage(step: string = 'edit') {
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
const submitButton = () => screen.getByTestId('edit-entry-submit');
const cancelButton = () => screen.getByTestId('edit-entry-page-cancel');
const pressSubmit = () => fireEvent.click(submitButton());
const pressCancel = () => fireEvent.click(cancelButton());
const pressBack = () => fireEvent.click(screen.getByTestId('edit-entry-places-back'));
const discardButton = () => screen.queryByTestId('edit-entry-page-discard');
const openMenu = (poiId: number) => fireEvent.click(screen.getByTestId(`edit-entry-alt-more-${poiId}`));

const patches = () => (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls
  .filter((c: unknown[]) => String(c[0]).endsWith('/entries/42') && (c[1] as RequestInit)?.method === 'PATCH')
  .map((c: unknown[]) => JSON.parse((c[1] as RequestInit).body as string));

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
    // type label：master.type='hotel' → '住宿'
    expect(screen.getByTestId('edit-entry-place-info').textContent).toContain('住宿');
  });

  it('交通方式不在這裡，改由時間軸的交通段處理', async () => {
    renderPage();
    await screen.findByTestId('edit-entry-time-section');
    await waitFor(() => expect(screen.getByTestId('edit-entry-heading')).toHaveTextContent('Day 3'));
    expect(document.querySelector('[data-testid^="edit-entry-mode"]')).toBeNull();
    expect(screen.queryByText('大眾運輸')).toBeNull();
  });
});

describe('EditEntryPage — 按 ✓ 才儲存（#1909）', () => {
  const answer = (status = 200, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const stale = () => answer(409, { error: { code: 'STALE_ENTRY', message: 'expected version 3, current 4' } });
  const respond = (...answers: Array<() => Response | Promise<Response>>) => {
    let sent = 0;
    (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation(async (url: string, init?: RequestInit) => {
      if (!url.endsWith('/entries/42') || init?.method !== 'PATCH') return answer();
      return (answers[sent++] ?? answers[answers.length - 1]!)();
    });
  };
  const serveEntry = (...versions: Array<Record<string, unknown> | Error>) => {
    let reads = 0;
    const rest = (apiFetch as ReturnType<typeof vi.fn>).getMockImplementation()!;
    (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (!url.endsWith('/entries/42')) return rest(url);
      const next = versions[Math.min(reads++, versions.length - 1)]!;
      return next instanceof Error ? Promise.reject(next) : Promise.resolve({ ...ENTRY, ...next });
    });
  };
  const description = () => screen.findByTestId('edit-entry-description-input') as Promise<HTMLTextAreaElement>;
  const typeDescription = async (value: string) => fireEvent.change(await description(), { target: { value } });
  const closed = (router: ReturnType<typeof renderPage>) => waitFor(() => expect(router.state.location.pathname).toBe('/trips'));

  it('左上 ✕ 讀作「取消」，右上 ✓ 讀作「儲存」', async () => {
    renderPage();
    await description();
    expect(cancelButton()).toHaveAccessibleName('取消');
    expect(submitButton()).toHaveAccessibleName('儲存');
  });

  it('改了時間與說明，沒按 ✓ 就不送出', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderPage();
      await typeDescription('還在想');
      pickTime('edit-entry-start-time', '11:30');
      await vi.advanceTimersByTimeAsync(5000);
      expect(apiFetchRaw).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('按 ✓ 一次送出這次改過的欄位，帶版本號，存好就關', async () => {
    serveEntry({ version: 3 });
    const router = renderPage();
    await typeDescription('新的說明');
    pickTime('edit-entry-start-time', '11:30');
    pressSubmit();
    await closed(router);
    expect(router.state.location.search).toBe('?selected=okinawa-2026');
    expect(patches()).toEqual([{ start_time: '11:30', description: '新的說明', expectedVersion: 3 }]);
    expect(discardButton()).toBeNull();
  });

  it('⌘S 與按 ✓ 相同', async () => {
    const router = renderPage();
    await typeDescription('用鍵盤存');
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    await closed(router);
    expect(patches()).toEqual([{ description: '用鍵盤存' }]);
  });

  it.each([['✓', pressSubmit], ['✕', pressCancel]])('沒改過按 %s → 直接關閉，不送出', async (_name, press) => {
    const router = renderPage();
    await description();
    press();
    await closed(router);
    expect(apiFetchRaw).not.toHaveBeenCalled();
  });

  describe('修正被拒絕的離線修改', () => {
    const rejected = { id: 9, accountId: 'u', createdAt: '', kind: 'rejected', type: 'entry.update', method: 'PATCH', path: '/api/trips/okinawa-2026/entries/42', body: { start_time: '11:30', description: '離線改的', expectedVersion: 2 }, base: { start_time: ENTRY.startTime, end_time: ENTRY.endTime, description: ENTRY.description }, fields: [], errorCode: 'DATA_VALIDATION' } as ConflictRecord;
    const withConflict = (record: ConflictRecord) => {
      let snapshot = { accountId: 'u', items: [record] };
      const listeners = new Set<() => void>();
      const change = (next: ConflictRecord) => { snapshot = { accountId: 'u', items: [next] }; for (const listener of listeners) listener(); };
      const resolve = vi.fn(async () => 'applied' as const);
      const inbox = vi.spyOn(offline, 'getConflictInbox').mockReturnValue({ getSnapshot: () => snapshot, subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, refresh: async () => undefined, resolve });
      return { resolve, change, restore: () => inbox.mockRestore() };
    };

    it('帶入離線時改的值，存好後移除那筆衝突', async () => {
      const { resolve, restore } = withConflict(rejected);
      serveEntry({ version: 3 });
      const router = renderPage('edit?conflict=9');
      await waitFor(async () => expect(await description()).toHaveValue('離線改的'));
      expect(resolve).not.toHaveBeenCalled();
      pressSubmit();
      await closed(router);
      expect(patches()).toEqual([{ start_time: '11:30', description: '離線改的', expectedVersion: 3 }]);
      expect(resolve).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 9 }), 'fixed');
      restore();
    });

    it('修正途中紀錄又併進新修改 → 只交代當初帶入的那份', async () => {
      const { resolve, change, restore } = withConflict(rejected);
      serveEntry({ version: 3 });
      const router = renderPage('edit?conflict=9');
      await waitFor(async () => expect(await description()).toHaveValue('離線改的'));
      act(() => change({ ...rejected, body: { ...(rejected.body as object), end_time: '18:00' } }));
      pressSubmit();
      await closed(router);
      expect(resolve).toHaveBeenCalledExactlyOnceWith(rejected, 'fixed');
      restore();
    });

    it('放棄修正 → 先問，衝突還在', async () => {
      const { resolve, restore } = withConflict(rejected);
      const router = renderPage('edit?conflict=9');
      await waitFor(async () => expect(await description()).toHaveValue('離線改的'));
      pressCancel();
      fireEvent.click(await screen.findByTestId('edit-entry-page-discard'));
      await closed(router);
      expect(resolve).not.toHaveBeenCalled();
      restore();
    });

    it('存不了 → 衝突還在', async () => {
      const { resolve, restore } = withConflict(rejected);
      respond(() => answer(500));
      renderPage('edit?conflict=9');
      await waitFor(async () => expect(await description()).toHaveValue('離線改的'));
      pressSubmit();
      expect(await screen.findByTestId('edit-entry-error')).toHaveTextContent('停留點沒有存到');
      expect(resolve).not.toHaveBeenCalled();
      restore();
    });

    it('被拒絕後旅伴也改了同一欄 → 說明是哪一欄，確認後才存成我的版本；沒改的欄位用雲端的', async () => {
      const { resolve, restore } = withConflict({ ...rejected, body: { end_time: ENTRY.endTime, description: '離線改的', expectedVersion: 2 } });
      serveEntry({ version: 3, endTime: '15:00', description: '旅伴剛改的' });
      const router = renderPage('edit?conflict=9');
      await waitFor(async () => expect(await description()).toHaveValue('離線改的'));
      expect(screen.getByTestId('edit-entry-end-time')).toHaveTextContent('15:00');
      expect(screen.getByTestId('edit-entry-error')).toHaveTextContent('協作者也修改了說明。');
      pressSubmit();
      fireEvent.click(await screen.findByRole('button', { name: '保留我的版本' }));
      await closed(router);
      expect(patches()).toEqual([{ description: '離線改的', expectedVersion: 3 }]);
      expect(resolve).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 9 }), 'fixed');
      restore();
    });

    it('舊紀錄沒有原始內容 → 和目前不同的欄位都要確認', async () => {
      const { restore } = withConflict({ ...rejected, base: null, body: { start_time: '11:30', end_time: ENTRY.endTime, description: '離線改的' } });
      renderPage('edit?conflict=9');
      await waitFor(async () => expect(await description()).toHaveValue('離線改的'));
      expect(screen.getByTestId('edit-entry-error')).toHaveTextContent('協作者也修改了開始時間、說明。');
      pressSubmit();
      expect(await screen.findByText('保留你的版本？')).toBeInTheDocument();
      expect(patches()).toEqual([]);
      restore();
    });

    it('別的停留點的衝突不會帶進來', async () => {
      const { restore } = withConflict({ ...rejected, path: '/api/trips/okinawa-2026/entries/41' });
      renderPage('edit?conflict=9');
      expect(await description()).toHaveValue(ENTRY.description);
      restore();
    });
  });

  it('改過又改回原樣 → 視為沒改過', async () => {
    const router = renderPage();
    await typeDescription('改一下');
    await typeDescription(ENTRY.description);
    pressCancel();
    await closed(router);
  });

  it('改過按 ✕ → 先問；留下來內容還在，捨棄才離開且不送出', async () => {
    const router = renderPage();
    await typeDescription('改到一半');
    pressCancel();
    await waitFor(() => expect(discardButton()).toBeTruthy());
    fireEvent.click(screen.getByTestId('edit-entry-page-discard-scrim'));
    expect(discardButton()).toBeNull();
    expect(await description()).toHaveValue('改到一半');
    expect(router.state.location.pathname).toBe(EDIT_PATH);
    pressCancel();
    fireEvent.click(await screen.findByTestId('edit-entry-page-discard'));
    await closed(router);
    expect(apiFetchRaw).not.toHaveBeenCalled();
  });

  it('改過按瀏覽器上一頁 → 先問，捨棄才離開', async () => {
    const router = renderPage();
    await typeDescription('改到一半');
    await router.navigate(-1);
    await waitFor(() => expect(discardButton()).toBeTruthy());
    expect(router.state.location.pathname).toBe(EDIT_PATH);
    fireEvent.click(discardButton()!);
    await closed(router);
    expect(router.state.location.search).toBe('?selected=old');
    expect(apiFetchRaw).not.toHaveBeenCalled();
  });

  it('改過點視窗外 → 先問', async () => {
    renderPage();
    await typeDescription('改到一半');
    fireEvent.click(screen.getByTestId('edit-entry-page-backdrop'));
    await waitFor(() => expect(discardButton()).toBeTruthy());
  });

  it('改過時重新整理 → 請瀏覽器先提醒；沒改過不提醒', async () => {
    renderPage();
    await description();
    const reload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(reload()).toBe(false);
    await typeDescription('尚未送出的內容');
    expect(reload()).toBe(true);
  });

  it('進出「管理地點」不影響輸入到一半的內容', async () => {
    setupAltsMocks();
    const router = renderPage();
    await typeDescription('改到一半');
    fireEvent.click(screen.getByTestId('edit-entry-manage-places'));
    await waitFor(() => expect(router.state.location.pathname).toBe(PLACES_PATH));
    pressBack();
    await waitFor(() => expect(router.state.location.pathname).toBe(EDIT_PATH));
    expect(await description()).toHaveValue('改到一半');
    expect(apiFetchRaw).not.toHaveBeenCalled();
  });

  it('結束早於開始 → 欄位下方說明，✓ 不能按；離開仍會問', async () => {
    renderPage();
    await description();
    pickTime('edit-entry-start-time', '14:00');
    expect(screen.getByTestId('edit-entry-time-section')).toHaveTextContent('結束時間要晚於開始時間。');
    expect(submitButton()).toBeDisabled();
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    pressCancel();
    await waitFor(() => expect(discardButton()).toBeTruthy());
    expect(apiFetchRaw).not.toHaveBeenCalled();
  });

  it('存不了 → 視窗不關、內容留著，不自動重送；按重試再送一次', async () => {
    respond(() => answer(503), () => answer());
    const router = renderPage();
    await typeDescription('仍在本頁的說明');
    vi.useFakeTimers();
    try {
      pressSubmit();
      await passTime(0);
      expect(screen.getByTestId('edit-entry-error')).toHaveTextContent('停留點沒有存到，輸入的內容還在。可以再試一次。');
      expect(screen.getByTestId('edit-entry-description-input')).toHaveValue('仍在本頁的說明');
      expect(router.state.location.pathname).toBe(EDIT_PATH);
      await passTime(60_000);
      expect(patches()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await closed(router);
    expect(patches()).toHaveLength(2);
  });

  it('儲存中：不能重複送出，也不能關掉、離開或再改', async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    respond(() => gate.then(() => answer()));
    const router = renderPage();
    await typeDescription('慢慢存');
    pressSubmit();
    await waitFor(() => expect(submitButton()).toHaveAttribute('aria-busy', 'true'));
    expect(cancelButton()).toBeDisabled();
    expect((await description()).closest('[inert]')).toBeTruthy();
    pressSubmit();
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    fireEvent.click(screen.getByTestId('edit-entry-page-backdrop'));
    await router.navigate(-1);
    expect(router.state.location.pathname).toBe(EDIT_PATH);
    expect(discardButton()).toBeNull();
    finish();
    await closed(router);
    expect(patches()).toHaveLength(1);
  });

  it('停留點已被刪除 → 說明原因、內容留著，不能再送', async () => {
    respond(() => answer(404, { error: { code: 'DATA_NOT_FOUND' } }));
    renderPage();
    await typeDescription('來不及了');
    pressSubmit();
    expect(await screen.findByTestId('edit-entry-error')).toHaveTextContent('此停留點已被刪除，無法再儲存；你的修改仍保留。');
    expect(await description()).toHaveValue('來不及了');
    expect(submitButton()).toBeDisabled();
    expect(screen.queryByRole('button', { name: '重試' })).toBeNull();
  });

  describe('別人同時改過', () => {
    it('改的是不同欄位 → 帶新版本再送一次，只送自己改的', async () => {
      serveEntry({ version: 3 }, { version: 4, endTime: '15:00' });
      respond(stale, () => answer());
      const router = renderPage();
      await typeDescription('我的說明');
      pressSubmit();
      await closed(router);
      expect(patches()).toEqual([{ description: '我的說明', expectedVersion: 3 }, { description: '我的說明', expectedVersion: 4 }]);
    });

    it('改的是同一欄 → 不蓋掉，說明是哪一欄；確認後才存成我的版本', async () => {
      serveEntry({ version: 3 }, { version: 4, description: '別人的說明', endTime: '15:00' });
      respond(stale, () => answer());
      const router = renderPage();
      await typeDescription('我的說明');
      pressSubmit();
      expect(await screen.findByTestId('edit-entry-error')).toHaveTextContent('協作者也修改了說明。你的修改已保留；再次儲存前請確認是否覆蓋對方的版本。');
      expect(await description()).toHaveValue('我的說明');
      expect(screen.getByTestId('edit-entry-end-time')).toHaveTextContent('15:00');
      expect(patches()).toHaveLength(1);

      pressSubmit();
      expect(await screen.findByRole('alertdialog', { name: '保留你的版本？' })).toHaveTextContent('協作者也修改了說明。');
      fireEvent.click(screen.getByRole('button', { name: '繼續編輯' }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(patches()).toHaveLength(1);

      pressSubmit();
      fireEvent.click(await screen.findByRole('button', { name: '保留我的版本' }));
      await closed(router);
      expect(patches()[1]).toEqual({ description: '我的說明', expectedVersion: 4 });
    });

    it('把衝突的欄位改成對方的內容 → 沒有衝突，也沒有東西要送', async () => {
      serveEntry({ version: 3 }, { version: 4, description: '別人的說明' });
      respond(stale, () => answer());
      const router = renderPage();
      await typeDescription('我的說明');
      pressSubmit();
      await screen.findByTestId('edit-entry-error');
      await typeDescription('別人的說明');
      expect(screen.queryByTestId('edit-entry-error')).toBeNull();
      pressSubmit();
      await closed(router);
      expect(patches()).toHaveLength(1);
    });

    it('伺服器上已經是我的內容 → 當作存好，不重送', async () => {
      serveEntry({ version: 3 }, { version: 4, description: '我的說明' });
      respond(stale);
      const router = renderPage();
      await typeDescription('我的說明');
      pressSubmit();
      await closed(router);
      expect(patches()).toHaveLength(1);
    });

    it('合併後時間不合理 → 不送出，在欄位旁說明', async () => {
      serveEntry({ version: 3 }, { version: 4, endTime: '12:15' });
      respond(stale, () => answer());
      renderPage();
      await description();
      pickTime('edit-entry-start-time', '12:30');
      pressSubmit();
      await waitFor(() => expect(screen.getByTestId('edit-entry-end-time')).toHaveTextContent('12:15'));
      expect(await screen.findByTestId('edit-entry-error')).toHaveTextContent('已載入最新資料；你的修改已保留。');
      expect(screen.getByTestId('edit-entry-time-section')).toHaveTextContent('結束時間要晚於開始時間。');
      expect(submitButton()).toBeDisabled();
      expect(patches()).toHaveLength(1);
    });

    it('讀不到最新版本 → 內容留著，可以重試', async () => {
      serveEntry({ version: 3 }, new Error('斷線'), { version: 4 });
      respond(stale, stale, () => answer());
      const router = renderPage();
      await typeDescription('我的說明');
      pressSubmit();
      expect(await screen.findByTestId('edit-entry-error')).toHaveTextContent('無法載入最新版本；你的修改仍保留。');
      fireEvent.click(screen.getByRole('button', { name: '重試' }));
      await closed(router);
      expect(patches().map((body) => body.expectedVersion)).toEqual([3, 3, 4]);
    });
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
    expect(screen.getByRole('alertdialog', { name: '將「首里そば」設為正選？' })).toBeTruthy();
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
    expect(screen.getByRole('alertdialog', { name: '刪除「花織そば」？' })).toBeTruthy();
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
describe('EditEntryPage — 車程重算失敗要說明', () => {
  beforeEach(() => {
    resetToasts();
    __resetTravelRecomputeState();
    setupAltsMocks();
    (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation((url: string) =>
      Promise.resolve(new Response('{}', { status: url.includes('recompute-travel') ? 503 : 200 })));
  });
  const messages = () => getToasts().map((toast) => toast.message);
  const recomputes = () => (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).includes('recompute-travel'));

  it('改時間：已儲存，但車程沒更新', async () => {
    renderPage();
    await screen.findByTestId('edit-entry-start-time');
    pickTime('edit-entry-start-time', '11:00');
    pressSubmit();
    await waitFor(() => expect(messages()).toContain('停留點已儲存，但車程更新失敗，重新整理後再試'));
    expect(recomputes()).toHaveLength(1);
  });

  it('設為正選：已儲存，但車程沒更新', async () => {
    renderPage('places');
    fireEvent.click(await screen.findByTestId('edit-entry-alt-setmaster-201'));
    fireEvent.click(await screen.findByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(messages()).toContain('停留點已儲存，但車程更新失敗，重新整理後再試'));
    expect(recomputes()).toHaveLength(1);
  });

  it('刪除：已刪除，但車程沒更新', async () => {
    renderPage();
    fireEvent.click(await screen.findByTestId('edit-entry-delete-stop'));
    fireEvent.click(await screen.findByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(messages()).toContain('停留點已刪除，但車程更新失敗，重新整理後再試'));
    expect(recomputes()).toHaveLength(1);
  });
});

describe('EditEntryPage — 當天資料讀取失敗', () => {
  const failDay = (broken: (url: string) => boolean) => {
    setupAltsMocks();
    const answer = (apiFetch as ReturnType<typeof vi.fn>).getMockImplementation()!;
    let down = true;
    (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => (down && broken(url) ? Promise.reject(new Error('down')) : answer(url)));
    return () => { down = false; };
  };

  it.each([
    ['當天內容', (url: string) => url.includes('/days/3')],
    ['日期清單', (url: string) => url.endsWith('/days')],
  ])('%s讀不到：說明並可重新讀取，時間與說明仍可編輯', async (_name, broken) => {
    const recover = failDay(broken);
    renderPage();
    expect(await screen.findByText('地點資料讀取失敗，備選可能沒有列出。')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('edit-entry-start-time')).toBeTruthy();
    recover();
    fireEvent.click(screen.getByRole('button', { name: '重新讀取' }));
    await waitFor(() => expect(screen.getByTestId('edit-entry-manage-places')).toHaveTextContent('備選 2'));
    expect(screen.queryByText('地點資料讀取失敗，備選可能沒有列出。')).toBeNull();
  });

  it('管理地點這一步也說明並可重試', async () => {
    const recover = failDay((url) => url.includes('/days/3'));
    renderPage('places');
    expect(await screen.findByTestId('edit-entry-places-load-error')).toHaveTextContent('地點資料讀取失敗，備選可能沒有列出。');
    recover();
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    expect(await screen.findByTestId('edit-entry-alt-setmaster-201')).toBeTruthy();
  });
});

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

  it('清空說明（純空白）→ 送出 null', async () => {
    renderPage();
    fireEvent.change(await screen.findByTestId('edit-entry-description-input'), { target: { value: '   ' } });
    pressSubmit();
    await waitFor(() => expect(patches()).toEqual([{ description: null }]));
  });

  it('展開的時間可以清除 → 送出 null', async () => {
    renderPage();
    fireEvent.click((await screen.findByTestId('edit-entry-start-time')).querySelector('button')!);
    fireEvent.click(screen.getByRole('button', { name: '清除時間' }));
    pressSubmit();
    await waitFor(() => expect(patches()).toEqual([{ start_time: null }]));
  });
});
