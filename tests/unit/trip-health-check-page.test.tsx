/**
 * TripHealthCheckPage — 報告渲染 + 請你的 Bot 處理 + entry actions
 *
 * 內建 AI 退場（ADR-0015）：頁面只顯示既有報告，改由「請你的 Bot 處理」引導使用者的 Bot 寫入。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const apiFetchRawMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRawMock(path, init),
}));

vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({
    user: { id: 'u1', email: 'ray@x.com', emailVerified: true, displayName: 'Ray', avatarUrl: null, createdAt: '' },
    reload: () => {},
  }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({
    user: { id: 'u1', email: 'ray@x.com', emailVerified: true, displayName: 'Ray', avatarUrl: null, createdAt: '' },
    reload: () => {},
  }),
}));
const myTripsMock = vi.fn();
vi.mock('../../src/hooks/useMyTrips', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/hooks/useMyTrips')>()),
  useMyTrips: () => myTripsMock(),
}));
vi.mock('../../src/hooks/useNavigateBack', () => ({
  useNavigateBack: () => vi.fn(),
}));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const navigateMock = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigateMock };
});

import TripHealthCheckPage from '../../src/pages/TripHealthCheckPage';

function makeResponse(body: unknown, ok = true, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status: ok ? status : status === 200 ? 500 : status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const NO_POI_ISSUES = { version: 1, closed: 0, missing: 0, items: [] };

const POI_ISSUES = {
  version: 1, closed: 1, missing: 1,
  items: [
    { poi_id: 11, poi_name: '舊海軍壕', status: 'closed', reason: 'CLOSED_PERMANENTLY' },
    { poi_id: 12, poi_name: '琉球茶房', status: 'missing', reason: 'NO_HOURS_DATA' },
  ],
};
const DAYS_WITH_ISSUES = [
  { dayNum: 1, timeline: [
    { id: 101, stopPois: [{ poiId: 1, sortOrder: 1 }] },
    { id: 102, stopPois: [{ poiId: 12, sortOrder: 1 }] },
  ] },
  { dayNum: 2, timeline: [{ id: 201, stopPois: [{ poiId: 11, sortOrder: 1 }] }] },
];

function mockPoiHealth(poiHealth: () => Response, days: unknown = DAYS_WITH_ISSUES, report: unknown = null) {
  apiFetchRawMock.mockReset();
  apiFetchRawMock.mockImplementation(async (path: string) => {
    if (path.includes('/days?all=1')) return makeResponse(days);
    if (path.endsWith('/health-check')) return makeResponse({ report });
    if (path.endsWith('/health')) return poiHealth();
    return makeResponse({ id: 'T1', title: '2026 沖繩七日遊' });
  });
}

function mockSequence(responses: Response[]) {
  apiFetchRawMock.mockReset();
  let i = 0;
  apiFetchRawMock.mockImplementation(async (path: string) => {
    // v2.31.58：days?all=1 fetch 給 entryCount state（empty trip guard）
    // 預設 3 個 stops 讓 button enabled；測 empty 情境的 test 自己 override mock。
    if (path.includes('/days?all=1')) {
      return makeResponse([
        { dayNum: 1, timeline: [{ id: 1 }, { id: 2 }, { id: 3 }] },
      ]);
    }
    if (path.endsWith('/health')) return makeResponse(NO_POI_ISSUES);
    // Trip name request 永遠回 same trip
    if (path.startsWith('/trips/T1') && !path.includes('/health-check')) {
      return makeResponse({ id: 'T1', title: '2026 沖繩七日遊' });
    }
    // health-check responses 依序取
    const r = responses[i] || responses[responses.length - 1];
    if (responses[i]) i++;
    return r;
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/trip/T1/health']}>
      <Routes>
        <Route path="/trip/:tripId/health" element={<TripHealthCheckPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  navigateMock.mockReset();
  myTripsMock.mockReturnValue({ trips: [{ tripId: 'T1', name: 't', role: 'member' }], status: 'ready' });
  vi.useRealTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('TripHealthCheckPage', () => {
  it('empty state — 沒有報告時提示請 Bot 處理，不送健檢請求也不查 AI 授權', async () => {
    mockSequence([makeResponse({ report: null })]);
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('ai-health-empty')).toBeTruthy();
    });
    expect(screen.getByText('尚未健檢過此行程')).toBeTruthy();
    expect(screen.queryByTestId('ai-health-start-btn')).toBeNull();
    const paths = apiFetchRawMock.mock.calls.map((c) => c[0]);
    expect(paths.some((p) => p.includes('ai-authorization'))).toBe(false);
    expect(apiFetchRawMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(false);
  });

  it('「請你的 Bot 處理」顯示含行程名稱的可複製指令與 Bot 頁連結', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    mockSequence([makeResponse({ report: null })]);
    renderPage();

    await screen.findByRole('heading', { name: '請你的 Bot 處理' });
    await waitFor(() => expect(screen.getByTestId('ask-bot-command').textContent).toBe('幫我健檢『2026 沖繩七日遊』'));
    fireEvent.click(screen.getByRole('button', { name: '複製指令' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('幫我健檢『2026 沖繩七日遊』'));
    expect(await screen.findByRole('button', { name: '已複製指令' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '還沒接 Bot？' }).getAttribute('href')).toBe('/bot');
  });

  it('檢視成員看不到「請你的 Bot 處理」', async () => {
    myTripsMock.mockReturnValue({ trips: [{ tripId: 'T1', name: 't', role: 'viewer' }], status: 'ready' });
    mockSequence([makeResponse({ report: null })]);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('ai-health-empty')).toBeTruthy());
    expect(screen.queryByTestId('ai-health-ask-bot')).toBeNull();
    expect(screen.queryByText('請你的 Bot 處理')).toBeNull();
  });

  it('檢視成員的空狀態只說尚未有健檢報告，不提請 Bot', async () => {
    myTripsMock.mockReturnValue({ trips: [{ tripId: 'T1', name: 't', role: 'viewer' }], status: 'ready' });
    mockSequence([makeResponse({ report: null })]);
    renderPage();

    const empty = await screen.findByTestId('ai-health-empty');
    expect(within(empty).getByRole('heading', { name: '尚未有健檢報告' })).toBeTruthy();
    expect(empty.textContent).not.toContain('Bot');
  });

  it('Bot 寫入的報告顯示來源 Bot 與日期', async () => {
    mockSequence([
      makeResponse({
        report: {
          tripId: 'T1', userId: 'u1', status: 'completed', requestId: null,
          findings: [{ severity: 'high', title: 'Day 3 行程過密', description: 'd' }],
          createdAt: '2026-12-10 04:00:00', completedAt: '2026-12-10 04:00:00',
          sourceBotName: 'MuseBot', generatedAt: '2026-12-10 04:00:00',
        },
      }),
    ]);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('ai-health-results')).toBeTruthy());
    expect(screen.getByTestId('ai-health-source').textContent).toMatch(/^MuseBot · 2026\/12\/10 \d\d:00 檢查$/);
  });

  it('沒有來源 Bot 的舊報告只顯示產生日期', async () => {
    mockSequence([
      makeResponse({
        report: {
          tripId: 'T1', userId: 'u1', status: 'completed', requestId: 99,
          findings: [{ severity: 'low', title: '可加水族館', description: 'd' }],
          createdAt: '2026-12-10 04:00:00', completedAt: '2026-12-10 04:00:00',
          sourceBotName: null, generatedAt: null,
        },
      }),
    ]);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('ai-health-results')).toBeTruthy());
    expect(screen.getByTestId('ai-health-source').textContent).toMatch(/^2026\/12\/10 \d\d:00 檢查$/);
  });

  it('上方寫幾件事可以調整與高、中、低數量，沒有重新生成按鈕', async () => {
    mockSequence([
      makeResponse({
        report: {
          tripId: 'T1',
          userId: 'ray@x.com',
          status: 'completed',
          requestId: 99,
          findings: [
            { severity: 'high', title: 'Day 3 行程過密', description: '8 個景點 110 km', actionTarget: { day: 3 } },
            { severity: 'medium', title: 'Day 2 缺午餐', description: '11:30-14:30 連續景點' },
            { severity: 'low', title: '可加美麗海水族館', description: '順路 5km' },
          ],
          createdAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
        },
      }),
    ]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('ai-health-results')).toBeTruthy();
    });
    expect(screen.getByRole('heading', { level: 2, name: '3 件事可以調整' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: '依優先程度篩選' })).getAllByRole('button').map((b) => b.getAttribute('aria-label')))
      .toEqual(['高優先，1 件', '中等，1 件', '低，1 件']);
    await waitFor(() => expect(screen.getByTestId('ai-health-summary').textContent).toContain('1 天、3 個停留點'));
    expect(screen.queryByTestId('ai-health-clean')).toBeNull();
    expect(screen.getByText('Day 3 行程過密')).toBeTruthy();
    expect(screen.queryByTestId('ai-health-start-btn')).toBeNull();
  });

  it('沒有問題的報告顯示「看起來沒有問題」', async () => {
    mockSequence([
      makeResponse({
        report: {
          tripId: 'T1', userId: 'u1', status: 'completed', requestId: null, findings: [],
          createdAt: '2026-12-10 04:00:00', completedAt: '2026-12-10 04:00:00',
          sourceBotName: 'MuseBot', generatedAt: '2026-12-10 04:00:00',
        },
      }),
    ]);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('ai-health-noissues')).toBeTruthy());
    expect(await screen.findByRole('heading', { level: 2, name: '看起來沒有問題' })).toBeTruthy();
    expect(screen.getByRole('group', { name: '五個面向' }).textContent).toBe('五個面向時間移動餐飲景點住宿');
  });

  const CLEAN_REPORT = { tripId: 'T1', userId: 'u1', status: 'completed', requestId: null, findings: [], createdAt: '2026-12-10 04:00:00', completedAt: '2026-12-10 04:00:00' };

  it('沒有建議但有歇業或缺資料的景點：標題寫「N 個景點要留意」', async () => {
    mockPoiHealth(() => makeResponse(POI_ISSUES), DAYS_WITH_ISSUES, CLEAN_REPORT);
    renderPage();
    expect(await screen.findByRole('heading', { level: 2, name: '2 個景點要留意' })).toBeTruthy();
    expect(screen.queryByText('看起來沒有問題')).toBeNull();
  });

  it('沒有建議、景點狀態讀不到時，不說沒有問題', async () => {
    mockPoiHealth(() => makeResponse({}, false, 500), DAYS_WITH_ISSUES, CLEAN_REPORT);
    renderPage();
    expect(await screen.findByText(/無法讀取景點狀態/)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: '行程安排沒有建議' })).toBeTruthy();
    expect(screen.queryByText('看起來沒有問題')).toBeNull();
  });

  it('讀取失敗顯示重試，重試成功後顯示報告', async () => {
    mockSequence([
      makeResponse({}, false, 500),
      makeResponse({
        report: {
          tripId: 'T1', userId: 'u1', status: 'completed', requestId: null,
          findings: [{ severity: 'high', title: '恢復後的建議', description: 'd' }],
          createdAt: '2026-12-10 04:00:00', completedAt: '2026-12-10 04:00:00',
        },
      }),
    ]);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('ai-health-read-error')).toBeTruthy());
    expect(screen.queryByTestId('ai-health-empty')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '重試讀取健檢報告' }));
    expect(await screen.findByText('恢復後的建議')).toBeTruthy();
    expect(screen.queryByTestId('ai-health-read-error')).toBeNull();
  });

  it('依優先程度分段，寫出第幾天、面向與建議', async () => {
    mockSequence([
      makeResponse({
        report: {
          tripId: 'T1',
          userId: 'ray@x.com',
          status: 'completed',
          requestId: 99,
          findings: [
            {
              severity: 'high',
              dimension: 'timing',
              title: 'Check-in 衝突',
              description: '17:10 結束 → travel 45 min → 17:30 check-in 物理上不可行',
              suggestion: '把末站換成更近的景點',
              actionTarget: { day: 2, entryId: 42 },
            },
            {
              severity: 'medium',
              dimension: 'meals',
              title: '缺午餐',
              description: '11:30–14:30 連續景點',
            },
          ],
          createdAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
        },
      }),
    ]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('ai-health-results')).toBeTruthy();
    });
    const high = screen.getByRole('group', { name: '高優先' });
    expect(high.textContent).toContain('Day 2 · 時間');
    expect(high.textContent).toContain('17:10 結束');
    expect(within(high).getByText('把末站換成更近的景點').textContent).toBe('建議把末站換成更近的景點');
    const medium = screen.getByRole('group', { name: '中等' });
    expect(medium.textContent).toContain('餐飲');
    expect(within(medium).queryByText('建議')).toBeNull();
    expect(within(medium).queryByRole('button')).toBeNull();
    expect(screen.queryByRole('group', { name: '低' })).toBeNull();
    expect(screen.queryByTestId('ai-health-clean')).toBeNull();
  });

  it('點色磚只看那一級，再點一次看全部；數量是 0 的不能點', async () => {
    mockPoiHealth(() => makeResponse(NO_POI_ISSUES), DAYS_WITH_ISSUES, {
      ...CLEAN_REPORT,
      findings: [
        { severity: 'high', title: '趕不上', description: '' },
        { severity: 'weird', title: '缺午餐', description: '' },
      ],
    });
    renderPage();

    const high = await screen.findByRole('button', { name: '高優先，1 件' });
    const medium = screen.getByRole('button', { name: '中等，1 件' });
    expect((screen.getByRole('button', { name: '低，0 件' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(medium);
    expect(medium.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('趕不上')).toBeNull();
    expect(screen.getByText('缺午餐')).toBeTruthy();
    fireEvent.click(high);
    expect(screen.getByText('趕不上')).toBeTruthy();
    expect(screen.queryByText('缺午餐')).toBeNull();
    fireEvent.click(high);
    expect(high.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('缺午餐')).toBeTruthy();
  });

  it('Phase 2: action_target.entry_id → 「前往停留點」優先於 day-only button', async () => {
    mockSequence([
      makeResponse({
        report: {
          tripId: 'T1',
          userId: 'ray@x.com',
          status: 'completed',
          requestId: 99,
          findings: [
            {
              severity: 'high',
              title: 'Entry-level issue',
              description: 'X',
              actionTarget: { day: 2, entryId: 42 },
            },
          ],
          createdAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
        },
      }),
    ]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('ai-health-results')).toBeTruthy();
    });
    const entryBtn = screen.getByRole('button', { name: /前往停留點/ });
    expect(screen.queryByText('前往 Day 2')).toBeNull();
    fireEvent.click(entryBtn);
    expect(navigateMock).toHaveBeenCalledWith('/trip/T1/stop/42/edit');
  });

  it('high finding 含 action_target.day → 顯示「前往 Day N」按鈕並導航', async () => {
    mockSequence([
      makeResponse({
        report: {
          tripId: 'T1',
          userId: 'ray@x.com',
          status: 'completed',
          requestId: 99,
          findings: [
            { severity: 'high', title: 'X', description: 'd', actionTarget: { day: 3 } },
          ],
          createdAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
        },
      }),
    ]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('ai-health-results')).toBeTruthy();
    });
    const dayBtn = screen.getByRole('button', { name: /前往 Day 3/ });
    fireEvent.click(dayBtn);
    expect(navigateMock).toHaveBeenCalledWith('/trips?selected=T1#day3', { state: { jumpToDay: true } });
  });
});

describe('TripHealthCheckPage — 景點狀態（#1929）', () => {
  it('還沒有報告時，上方有數量，清單列出名稱、位置與原因，點了到該停留點', async () => {
    mockPoiHealth(() => makeResponse(POI_ISSUES));
    renderPage();

    const section = await screen.findByRole('region', { name: '景點狀態' });
    expect(screen.getByTestId('ai-health-empty')).toBeTruthy();
    expect(screen.getByTestId('ai-health-poi-counts').textContent).toBe('已歇業 1缺少資料 1');

    const rows = within(section).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('舊海軍壕');
    expect(rows[0]!.textContent).toContain('Day 2 第 1 站 · 已永久歇業');
    expect(rows[1]!.textContent).toContain('琉球茶房');
    expect(rows[1]!.textContent).toContain('Day 1 第 2 站 · 缺少營業資料');
    expect(within(rows[0]!).getByRole('link').getAttribute('href')).toBe('/trip/T1/stop/201/edit');
    expect(within(rows[1]!).getByRole('link').getAttribute('href')).toBe('/trip/T1/stop/102/edit');
  });

  it('沒有問題時說明目前都正常，上方不顯示數量', async () => {
    mockPoiHealth(() => makeResponse(NO_POI_ISSUES));
    renderPage();

    const section = await screen.findByRole('region', { name: '景點狀態' });
    expect(await within(section).findByText('景點狀態看起來正常')).toBeTruthy();
    expect(within(section).queryByRole('link')).toBeNull();
    expect(screen.queryByTestId('ai-health-poi-counts')).toBeNull();
  });

  it('行程還沒有停留點時不說景點正常', async () => {
    mockPoiHealth(() => makeResponse(NO_POI_ISSUES), [{ dayNum: 1, timeline: [] }]);
    renderPage();

    await screen.findByTestId('ai-health-empty');
    await waitFor(() => expect(screen.queryByRole('region', { name: '景點狀態' })).toBeNull());
  });

  it('載入失敗不影響報告，重試後列出景點', async () => {
    let fail = true;
    mockPoiHealth(() => (fail ? makeResponse({}, false, 500) : makeResponse(POI_ISSUES)));
    renderPage();

    const section = await screen.findByRole('region', { name: '景點狀態' });
    expect((await within(section).findByRole('alert')).textContent).toContain('無法讀取景點狀態');
    expect(screen.getByTestId('ai-health-empty')).toBeTruthy();
    expect(within(section).queryByText('景點狀態看起來正常')).toBeNull();
    fail = false;
    fireEvent.click(within(section).getByRole('button', { name: '重試讀取景點狀態' }));
    expect(await within(section).findByText('舊海軍壕')).toBeTruthy();
    expect(within(section).queryByRole('alert')).toBeNull();
  });

  it('同一景點在多個停留點時，數量只算一個，每個停留點各有連結', async () => {
    mockPoiHealth(
      () => makeResponse({ version: 1, closed: 1, missing: 0, items: [POI_ISSUES.items[0]] }),
      [
        { dayNum: 3, timeline: [{ id: 301, stopPois: [{ poiId: 5, sortOrder: 1 }, { poiId: 11, sortOrder: 2 }] }] },
        { dayNum: 2, timeline: [{ id: 201, stopPois: [{ poiId: 11, sortOrder: 1 }] }] },
      ],
    );
    renderPage();

    const section = await screen.findByRole('region', { name: '景點狀態' });
    await within(section).findByText('舊海軍壕');
    expect(screen.getByTestId('ai-health-poi-counts').textContent).toBe('已歇業 1');
    expect(within(section).getAllByText('舊海軍壕')).toHaveLength(1);
    expect(within(section).getAllByText('已永久歇業')).toHaveLength(1);
    const links = within(section).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Day 2 第 1 站', '/trip/T1/stop/201/edit'],
      ['Day 3 第 1 站備選', '/trip/T1/stop/301/edit'],
    ]);
  });

  it('行程裡找不到對應停留點時仍列出景點，但不做成連結', async () => {
    mockPoiHealth(() => makeResponse(POI_ISSUES), [{ dayNum: 1, timeline: [{ id: 101, stopPois: [{ poiId: 1, sortOrder: 1 }] }] }]);
    renderPage();

    const section = await screen.findByRole('region', { name: '景點狀態' });
    expect(await within(section).findByText('舊海軍壕')).toBeTruthy();
    expect(within(section).queryByRole('link')).toBeNull();
  });

  it.each([
    ['CLOSED_TEMPORARILY', 'closed', '暫時歇業'],
    ['MISSING_HOURS', 'missing', '缺少營業資料'],
    ['搬到新址', 'closed', '搬到新址'],
    ['SOMETHING_NEW', 'closed', '店家可能已歇業'],
    ['SOMETHING_NEW', 'missing', '店家資料不完整'],
  ])('原因 %s（%s）顯示「%s」', async (reason, status, label) => {
    mockPoiHealth(() => makeResponse({
      version: 1, closed: status === 'closed' ? 1 : 0, missing: status === 'missing' ? 1 : 0,
      items: [{ poi_id: 11, poi_name: '舊海軍壕', status, reason }],
    }));
    renderPage();

    expect(await screen.findByText(`Day 2 第 1 站 · ${label}`)).toBeTruthy();
  });

  it('檢視成員看得到清單，連結與報告的「前往停留點」都到行程裡的停留點，不進編輯頁', async () => {
    myTripsMock.mockReturnValue({ trips: [{ tripId: 'T1', name: 't', role: 'viewer' }], status: 'ready' });
    mockPoiHealth(() => makeResponse(POI_ISSUES), DAYS_WITH_ISSUES, {
      tripId: 'T1', userId: 'u1', status: 'completed', requestId: null,
      findings: [{ severity: 'high', title: 'X', description: 'd', actionTarget: { day: 2, entryId: 201 } }],
      createdAt: '2026-12-10 04:00:00', completedAt: '2026-12-10 04:00:00',
    });
    renderPage();

    const section = await screen.findByRole('region', { name: '景點狀態' });
    const row = (await within(section).findByText('舊海軍壕')).closest('a')!;
    expect(row.getAttribute('href')).toBe('/trips?selected=T1&focus=201&focusDay=2');
    expect(document.querySelector('a[href*="/edit"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /前往停留點/ }));
    expect(navigateMock).toHaveBeenCalledWith('/trips?selected=T1&focus=201&focusDay=2', { state: { scrollAnchor: 'entry-201' } });
  });
});
