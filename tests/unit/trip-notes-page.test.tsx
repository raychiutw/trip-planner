/**
 * TripNotesPage shell test — v2.34.x 行程筆記 PR4
 *
 * Covers (PR4 scope — page shell + accordion frame):
 *   - render trip-notes-page testid
 *   - loading state → 3 skeleton row
 *   - error state → AlertPanel.is-error 顯示 + 重試 button
 *   - empty state (counts=0) → tp-notes-empty-hero + 「建立行程筆記」title + 5 dot
 *   - hasData state → 5 sections render + meta count correct
 *   - 航班 section iconAccent + suggested border when total=0
 *   - 不再有 AI 生成按鈕；Bot 寫入的項目標示來源 Bot 與日期
 *   - chevron toggle aria-expanded
 *   - mobile default: 只 航班 is-open；desktop ≥768px: 5 全 is-open
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import TripNotesPage from '../../src/pages/TripNotesPage';
import { TripContext } from '../../src/contexts/TripContext';
import type { UseTripReturn } from '../../src/hooks/useTrip';
import type { Trip } from '../../src/types/trip';

// Mock dependencies
const apiFetchMock = vi.fn();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (path: string) => apiFetchMock(path),
}));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ ready: true }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'u1', email: 'u@test' } }) }));
const myTripsMock = vi.fn();
vi.mock('../../src/hooks/useMyTrips', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/hooks/useMyTrips')>()),
  useMyTrips: () => myTripsMock(),
}));
vi.mock('../../src/components/shell/AppShell', () => ({
  default: ({ main, bottomNav }: any) => <div data-testid="app-shell">{main}{bottomNav}</div>,
}));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

function renderPage(tripId = 'trip-1') {
  return render(
    <MemoryRouter initialEntries={[`/trip/${tripId}/notes`]}>
      <Routes>
        <Route path="/trip/:tripId/notes" element={<TripNotesPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  apiFetchMock.mockReset();
  myTripsMock.mockReturnValue({ trips: [{ tripId: 'trip-1', name: 't', role: 'member' }], status: 'ready' });
  cleanup();
  // Default desktop viewport — mq.matches=false (compact) to test mobile default first
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((q: string) => ({
      matches: false,
      media: q,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe('旋轉或縮放（#1926）', () => {
  it('跨過寬度分界時，使用者展開的段落維持原樣', async () => {
    const listeners: ((e: { matches: boolean }) => void)[] = [];
    vi.mocked(window.matchMedia).mockImplementation((q: string) => ({
      matches: false, media: q,
      addEventListener: (_: string, f: (e: { matches: boolean }) => void) => { listeners.push(f); },
      removeEventListener: vi.fn(),
    }) as unknown as MediaQueryList);
    apiFetchMock.mockResolvedValue({ flights: [{ id: 1, airline: 'CI', sortOrder: 0 }], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [] });
    renderPage();
    fireEvent.click(await screen.findByTestId('trip-notes-section-head-pretrip'));
    act(() => listeners.forEach((f) => f({ matches: true })));
    act(() => listeners.forEach((f) => f({ matches: false })));
    expect(screen.getByTestId('trip-notes-section-head-pretrip')).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('TripNotesPage — shell', () => {
  it('render trip-notes-page testid', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-page')).toBeInTheDocument());
  });

  it('loading state — 3 skeleton 在 initial fetch 期間', async () => {
    let resolveFn: (v: any) => void = () => {};
    apiFetchMock.mockReturnValue(new Promise((r) => { resolveFn = r; }));
    renderPage();
    const skels = await screen.findAllByTestId('trip-notes-skeleton');
    expect(skels.length).toBeGreaterThanOrEqual(1);
    resolveFn({ flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [] });
  });

  it('error state — AlertPanel 顯示 + 重試 button', async () => {
    apiFetchMock.mockRejectedValue(new Error('NET_TIMEOUT'));
    renderPage();
    await waitFor(() => expect(screen.getByTestId('alert-panel')).toBeInTheDocument());
    expect(screen.getByTestId('alert-panel').textContent).toContain('無法載入行程筆記');
    expect(screen.getByTestId('alert-panel').textContent).toContain('你的編輯內容還在');
    const retryBtn = screen.getByText('重試');
    expect(retryBtn).toBeInTheDocument();
    // retry triggers refetch
    apiFetchMock.mockResolvedValueOnce({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    fireEvent.click(retryBtn);
    await waitFor(() => expect(screen.queryByTestId('alert-panel')).not.toBeInTheDocument());
  });

  it('empty state (counts=0) — tp-notes-empty-hero + 5 dot', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-empty-hero')).toBeInTheDocument());
    expect(screen.getByTestId('trip-notes-empty-hero').textContent).toContain('建立行程筆記');
    expect(screen.getByTestId('trip-notes-empty-hero').textContent).toContain('航班、住宿、預訂、行前須知、緊急聯絡');
  });

  it('5 sections render with correct meta when empty', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-flights')).toBeInTheDocument());
    expect(screen.getByTestId('trip-notes-section-lodgings')).toBeInTheDocument();
    expect(screen.getByTestId('trip-notes-section-reservations')).toBeInTheDocument();
    expect(screen.getByTestId('trip-notes-section-pretrip')).toBeInTheDocument();
    expect(screen.getByTestId('trip-notes-section-emergency')).toBeInTheDocument();
  });

  it('五類筆記都可請 Bot 代寫，沒有「純手動」標示', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-empty-hero')).toBeInTheDocument());
    expect(screen.getByTestId('trip-notes-page').textContent).not.toContain('純手動');
    expect(screen.getByTestId('trip-notes-empty-hero').textContent).toContain('都可請你的 Bot 代寫');
    for (const key of ['flights', 'lodgings', 'reservations', 'pretrip', 'emergency']) {
      expect(screen.getByTestId(`trip-notes-section-${key}`).textContent).toContain('可請 Bot 代寫');
    }
  });

  it('有航班時 meta 只顯示航段數，不標「純手動」', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [{ id: 1, sortOrder: 0, airline: 'CI', flightNo: 'CI 120' }],
      lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-flights').textContent).toContain('1 個航段'));
    expect(screen.getByTestId('trip-notes-section-flights').textContent).not.toContain('純手動');
  });

  it('檢視成員看不到「請你的 Bot 處理」', async () => {
    myTripsMock.mockReturnValue({ trips: [{ tripId: 'trip-1', name: 't', role: 'viewer' }], status: 'ready' });
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-flights')).toBeInTheDocument());
    expect(screen.queryByTestId('trip-notes-ask-bot')).toBeNull();
    expect(screen.queryByRole('button', { name: '請你的 Bot 處理' })).toBeNull();
  });

  it('航班 section is-suggested border + 建議先填 warn meta when total=0', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-flights')).toBeInTheDocument());
    const flights = screen.getByTestId('trip-notes-section-flights');
    expect(flights.className).toContain('is-suggested');
    expect(flights.textContent).toContain('建議先填');
  });

  it('行前須知與緊急聯絡沒有「已排除項目」入口', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-head-pretrip')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('trip-notes-section-head-pretrip'));
    fireEvent.click(screen.getByTestId('trip-notes-section-head-emergency'));
    expect(screen.getByTestId('trip-notes-section-body-pretrip')).toBeInTheDocument();
    expect(screen.getByTestId('trip-notes-section-body-emergency')).toBeInTheDocument();
    expect(screen.queryByText(/已排除/)).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('不再查 AI 狀態，也沒有 AI 生成按鈕', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-head-pretrip')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('trip-notes-section-head-pretrip'));
    fireEvent.click(screen.getByTestId('trip-notes-section-head-emergency'));
    expect(screen.queryByTestId('trip-notes-ai-btn-pretrip')).toBeNull();
    expect(screen.queryByTestId('trip-notes-ai-btn-pretrip-lodging')).toBeNull();
    expect(screen.queryByTestId('trip-notes-ai-btn-emergency')).toBeNull();
    expect(screen.queryByTestId('trip-notes-ai-read-error')).toBeNull();
    const paths = apiFetchMock.mock.calls.map((c) => String(c[0]));
    expect(paths.some((p) => p.includes('ai-state') || p.includes('/generate'))).toBe(false);
  });

  it('Bot 寫入的筆記顯示來源 Bot 與日期，人工項目不顯示', async () => {
    const bot = { botName: 'MuseBot', botWrittenAt: '2026-12-10 04:00:00' };
    const human = { botName: null, botWrittenAt: null };
    const flight = { sortOrder: 0, airline: 'EVA', flightNo: 'BR112', cabinClass: '', departAirport: 'TPE', arriveAirport: 'OKA', departAt: '', arriveAt: '', note: '', version: 1, origin: 'human', managedBy: 'human', semanticKey: null };
    const lodging = { sortOrder: 0, name: '那霸飯店', address: '', checkInAt: '', checkOutAt: '', bookingNo: '', phone: '', note: '', version: 1, origin: 'human', managedBy: 'human', semanticKey: null };
    const reservation = { sortOrder: 0, kind: 'restaurant', title: '燒肉', reservedAt: '', partySize: 2, reservationNo: '', phone: '', note: '', version: 1, origin: 'human', managedBy: 'human', semanticKey: null };
    const pretrip = { sortOrder: 0, section: '貨幣', title: '換日圓', content: '機場匯率差', aiGenerated: 0, aiSource: null, version: 1, origin: 'ai', managedBy: 'ai', semanticKey: null };
    const contact = { sortOrder: 0, name: '日本警察', relationship: '', phone: '', email: '', kind: 'police', aiGenerated: 0, version: 1, origin: 'ai', managedBy: 'ai', semanticKey: null };
    apiFetchMock.mockResolvedValue({
      flights: [{ id: 1, ...flight, ...bot }, { id: 2, ...flight, flightNo: 'BR113', ...human }],
      lodgings: [{ id: 3, ...lodging, ...bot }, { id: 4, ...lodging, name: '自訂民宿', ...human }],
      reservations: [{ id: 5, ...reservation, ...bot }, { id: 6, ...reservation, title: '水族館', ...human }],
      pretripNotes: [{ id: 7, ...pretrip, ...bot }, { id: 8, ...pretrip, title: '自己的筆記', origin: 'human', managedBy: 'human', ...human }],
      emergencyContacts: [{ id: 9, ...contact, ...bot }, { id: 10, ...contact, name: '家人', kind: 'personal', origin: 'human', managedBy: 'human', ...human }],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-head-lodgings')).toBeInTheDocument());
    for (const key of ['lodgings', 'reservations', 'pretrip', 'emergency']) {
      fireEvent.click(screen.getByTestId(`trip-notes-section-head-${key}`));
    }
    for (const key of ['flights', 'lodgings', 'reservations', 'pretrip', 'emergency']) {
      const labels = screen.getByTestId(`trip-notes-section-body-${key}`).querySelectorAll('[data-testid="note-bot-source"]');
      expect(labels.length, key).toBe(1);
      expect(labels[0].textContent, key).toBe('由 MuseBot 產生於 2026/12/10');
    }
  });

  it('mobile default — 只 航班 is-open + chevron 旋轉', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [{ id: 1, sortOrder: 0, airline: 'CI', flightNo: 'CI 120' }],
      lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-flights')).toBeInTheDocument());
    expect(screen.getByTestId('trip-notes-section-flights').className).toContain('is-open');
    expect(screen.getByTestId('trip-notes-section-lodgings').className).not.toContain('is-open');
  });

  it('section head click → toggle is-open + aria-expanded', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-head-lodgings')).toBeInTheDocument());
    const head = screen.getByTestId('trip-notes-section-head-lodgings');
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('trip-notes-section-lodgings').className).toContain('is-open');
  });

  it('count meta correct when has data — flights=2 顯「2 個航段」', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [
        { id: 1, sortOrder: 0, airline: 'CI', flightNo: 'CI 120' },
        { id: 2, sortOrder: 1, airline: 'CI', flightNo: 'CI 123' },
      ],
      lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-flights')).toBeInTheDocument());
    expect(screen.getByTestId('trip-notes-section-flights').textContent).toContain('2 個航段');
  });

  it('aria-controls maps section head → body', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('trip-notes-section-head-flights')).toBeInTheDocument());
    const head = screen.getByTestId('trip-notes-section-head-flights');
    expect(head.getAttribute('aria-controls')).toBe('trip-notes-body-flights');
  });

  // v2.57.x：TripNotesPage 遷入 TripStackLayout，外殼從 TitleBar 換成 OperationShell 的
  // 共用 StackPanelHeader（‹/✕）。手機（無 SheetStackProvider，inStack 預設 false）走
  // OperationShell 整頁分支，仍會 render 共用 header 顯示標題 + back。
  it('StackPanelHeader 顯「行程筆記」+ back button', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('stack-panel-header')).toBeInTheDocument());
    expect(screen.getByTestId('stack-panel-header').textContent).toContain('行程筆記');
    expect(screen.getByTestId('stack-panel-back')).toBeInTheDocument();
  });

  it('apiFetch 路徑對 /trips/:id/notes', async () => {
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
    renderPage('trip-foo');
    await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith('/trips/trip-foo/notes'));
  });
});

// Regression: F1 — empty-string trip title → blank eyebrow + nameless TitleBar
// Found by /qa on 2026-05-29 (prod v2.34.46, trip-a7df「東京青森」/「台南」)
// Report: .gstack/qa-reports/qa-report-trip-notes-2026-05-29.md
//
// tripName 之前用 `tripCtx?.trip?.title ?? null`，?? 接不到空字串 → 對
// destination-named 行程（title=''，name 帶顯示名）標題列缺行程名、空 hero
// eyebrow 空白。Fix 對齊 canonical `title || name` 顯示名 pattern（TripsListPage）。
describe('TripNotesPage — trip name fallback (F1 regression)', () => {
  function ctxValue(trip: Partial<Trip> | null): UseTripReturn {
    return {
      trip: trip as Trip | null,
      days: [],
      currentDay: null,
      currentDayNum: 1,
      switchDay: () => {},
      refetchCurrentDay: () => {},
      refetchDay: () => {},
      docs: {},
      allDays: {},
      loading: false,
      error: null,
    };
  }

  function renderPageWithTrip(trip: Partial<Trip> | null, tripId = 'trip-1') {
    return render(
      <MemoryRouter initialEntries={[`/trip/${tripId}/notes`]}>
        <TripContext.Provider value={ctxValue(trip)}>
          <Routes>
            <Route path="/trip/:tripId/notes" element={<TripNotesPage />} />
          </Routes>
        </TripContext.Provider>
      </MemoryRouter>,
    );
  }

  beforeEach(() => {
    // empty data → counts.total === 0 → empty hero (with eyebrow) renders
    apiFetchMock.mockResolvedValue({
      flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
    });
  });

  it('empty title (destination-named) → StackPanelHeader + eyebrow fall back to trip.name', async () => {
    const { container } = renderPageWithTrip({ title: '', name: '東京都、青森縣' });
    await waitFor(() => expect(screen.getByTestId('trip-notes-empty-hero')).toBeInTheDocument());
    // Header shows trip identifier, not bare 「行程筆記」
    expect(screen.getByTestId('stack-panel-header').textContent).toContain('東京都、青森縣');
    // empty-hero eyebrow no longer blank
    const eyebrow = container.querySelector('.tp-notes-empty-hero-eyebrow');
    expect(eyebrow?.textContent).toBe('東京都、青森縣');
  });

  it('explicit title wins over name', async () => {
    const { container } = renderPageWithTrip({ title: '2026 沖繩五日自駕遊行程表', name: '沖繩' });
    await waitFor(() => expect(screen.getByTestId('trip-notes-empty-hero')).toBeInTheDocument());
    expect(screen.getByTestId('stack-panel-header').textContent).toContain('2026 沖繩五日自駕遊行程表');
    const eyebrow = container.querySelector('.tp-notes-empty-hero-eyebrow');
    expect(eyebrow?.textContent).toBe('2026 沖繩五日自駕遊行程表');
  });

  it('whitespace-only title → trimmed away, falls back to name', async () => {
    const { container } = renderPageWithTrip({ title: '   ', name: '台南' });
    await waitFor(() => expect(screen.getByTestId('trip-notes-empty-hero')).toBeInTheDocument());
    expect(screen.getByTestId('stack-panel-header').textContent).toContain('台南');
    const eyebrow = container.querySelector('.tp-notes-empty-hero-eyebrow');
    expect(eyebrow?.textContent).toBe('台南');
  });

  it('no title and no name → graceful 此行程 eyebrow + bare 行程筆記 title', async () => {
    const { container } = renderPageWithTrip({ title: '', name: '' });
    await waitFor(() => expect(screen.getByTestId('trip-notes-empty-hero')).toBeInTheDocument());
    const eyebrow = container.querySelector('.tp-notes-empty-hero-eyebrow');
    expect(eyebrow?.textContent).toBe('此行程');
    // Header falls back to bare 行程筆記 (no 「— name」 suffix)
    expect(screen.getByTestId('stack-panel-header').textContent).not.toContain('—');
  });

  it('「請你的 Bot 處理」顯示含行程名稱的可複製指令與 Bot 頁連結', async () => {
    renderPageWithTrip({ title: '2027圓夢之旅', name: '沖繩' });
    const ask = await screen.findByRole('button', { name: '請你的 Bot 處理' });
    fireEvent.click(ask);
    expect(screen.getByTestId('ask-bot-command').textContent).toBe('幫我整理『2027圓夢之旅』的行程筆記');
    expect(screen.getByTestId('trip-notes-ask-bot').textContent).toContain('航班、住宿、預訂、行前須知與緊急聯絡');
    expect(screen.getByRole('link', { name: '還沒接 Bot？' }).getAttribute('href')).toBe('/bot');
  });
});
