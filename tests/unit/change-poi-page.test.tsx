import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ChangePoiPage from '../../src/pages/ChangePoiPage';
import type { PoiSearchResult } from '../../src/types/poi';
import { resetToasts } from '../../src/lib/toastBus';
import { __resetTravelRecomputeState } from '../../src/lib/travelRecompute';

const navigateSpy = vi.fn();
const mockPoiSearch = vi.hoisted(() => ({
  results: [] as PoiSearchResult[],
  lastOptions: null as null | {
    query: string;
    normalise?: (raw: unknown) => PoiSearchResult[];
  },
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateSpy,
  };
});

vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { email: 'user@test.com' }, loading: false }),
}));

vi.mock('../../src/hooks/useNavigateBack', () => ({
  useNavigateBack: (_fallback: string) => () => navigateSpy('back'),
}));

vi.mock('../../src/hooks/usePoiSearch', () => ({
  usePoiSearch: (options: { query: string; normalise?: (raw: unknown) => PoiSearchResult[] }) => {
    mockPoiSearch.lastOptions = options;
    return { state: { status: mockPoiSearch.results.length ? 'success' : 'idle', results: mockPoiSearch.results, error: null }, retry: vi.fn() };
  },
}));

vi.mock('../../src/components/shell/AppShell', () => ({
  default: ({ main }: { main: React.ReactNode }) => <>{main}</>,
}));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({
  default: () => null,
}));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({
  default: () => null,
}));

vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  apiFetchRaw: vi.fn(),
}));

import { apiFetch, apiFetchRaw } from '../../src/lib/apiClient';

function renderPage(path = '/trip/okinawa-2026/stop/42/change-poi?mode=alternate') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/trip/:tripId/stop/:entryId/change-poi" element={<ChangePoiPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  navigateSpy.mockClear();
  mockPoiSearch.results = [];
  mockPoiSearch.lastOptions = null;
  (apiFetch as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation(() => Promise.resolve(new Response('', { status: 201 })));
});

describe('ChangePoiPage — alternate mode', () => {
  it('shows both search and favorites tabs', () => {
    renderPage();
    expect(screen.getByTestId('change-poi-page')).toBeTruthy();
    expect(screen.getByTestId('change-poi-tab-search')).toBeTruthy();
    expect(screen.getByTestId('change-poi-tab-favorites')).toBeTruthy();
    expect(screen.getByRole('group', { name: '景點類別' })).toBeTruthy();
    expect(screen.getByTestId('change-poi-subtab-all').getAttribute('aria-pressed')).toBe('true');
    const regionPill = screen.getByTestId('change-poi-region-pill');
    const searchInput = screen.getByTestId('change-poi-search-input');
    expect(Boolean(regionPill.compareDocumentPosition(searchInput) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(Boolean(searchInput.compareDocumentPosition(screen.getByRole('group', { name: '景點類別' })) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(screen.getByTestId('change-poi-filter-btn')).toBeTruthy();
    expect(screen.queryByText(/只支援從收藏/)).toBeNull();
  });

  it('tab=favorites opens the same alternate page on the favorites tab', async () => {
    (apiFetch as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    renderPage('/trip/okinawa-2026/stop/42/change-poi?mode=alternate&tab=favorites');
    expect(screen.getByTestId('change-poi-tab-favorites').className).toContain('is-active');
    expect(screen.queryByTestId('change-poi-search-input')).toBeNull();
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/poi-favorites');
    });
  });

  it('can add a searched POI as an alternate', async () => {
    mockPoiSearch.results = [{
      place_id: 'ChIJ-alt-search',
      name: '新搜尋餐廳',
      address: '沖繩縣',
      lat: 26.2,
      lng: 127.7,
      category: 'restaurant',
      country: 'JP',
      rating: 4.4,
    }];
    renderPage();

    const card = screen.getByTestId('change-poi-search-item-ChIJ-alt-search');
    expect(card.className).toContain('tp-change-poi-card');
    expect(screen.getByText('熱門景點 · 全部地區')).toBeTruthy();

    fireEvent.click(card);
    fireEvent.click(screen.getByTestId('change-poi-submit'));

    await waitFor(() => {
      expect(apiFetchRaw).toHaveBeenCalledWith(
        '/trips/okinawa-2026/entries/42/alternates',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    const call = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body).toMatchObject({
      name: '新搜尋餐廳',
      lat: 26.2,
      lng: 127.7,
      type: 'restaurant',
      category: 'restaurant',
      address: '沖繩縣',
      rating: 4.4,
      country: 'JP',
      source: 'google',
    });
  });

  it('搜尋結果沒有評分：卡片照常顯示名稱與地址、不顯示星等，選取送出時評分為 null', async () => {
    mockPoiSearch.results = [{
      place_id: 'ChIJ-no-rating',
      name: '無評分小店',
      address: '那霸市',
      lat: 26.21,
      lng: 127.68,
      category: 'restaurant',
      country: 'JP',
    }];
    renderPage();

    const card = screen.getByTestId('change-poi-search-item-ChIJ-no-rating');
    expect(card.textContent).toContain('無評分小店');
    expect(card.textContent).toContain('那霸市');
    expect(card.querySelector('.tp-change-poi-card-meta-sep')).toBeNull();
    expect(card.textContent).not.toMatch(/\d\.\d/);

    fireEvent.click(card);
    fireEvent.click(screen.getByTestId('change-poi-submit'));

    await waitFor(() => {
      expect(apiFetchRaw).toHaveBeenCalledWith(
        '/trips/okinawa-2026/entries/42/alternates',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    const call = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body).toMatchObject({ name: '無評分小店', address: '那霸市', source: 'google' });
    expect(body.rating ?? null).toBeNull();
  });

  it('can add a favorite POI as an alternate from the same screen', async () => {
    (apiFetch as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: 9,
        userId: 'user-1',
        poiId: 321,
        favoritedAt: '2026-05-13T00:00:00Z',
        poiName: '收藏景點',
        poiAddress: '那霸',
        poiLat: 26.1,
        poiLng: 127.6,
        poiType: 'attraction',
      },
    ]);
    renderPage();

    fireEvent.click(screen.getByTestId('change-poi-tab-favorites'));
    await waitFor(() => {
      expect(screen.queryByTestId('change-poi-favorite-item-9')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('change-poi-favorite-item-9'));
    fireEvent.click(screen.getByTestId('change-poi-submit'));

    await waitFor(() => {
      expect(apiFetchRaw).toHaveBeenCalledWith(
        '/trips/okinawa-2026/entries/42/alternates',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    const call = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body).toEqual({ poiId: 321 });
  });
});

describe('ChangePoiPage — entryPoisVersion OCC token', () => {
  it('GET /entries/:eid on mount → entryPoisVersion attached to POST /alternates body', async () => {
    (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url === '/trips/okinawa-2026/entries/42') {
        return Promise.resolve({ entryPoisVersion: '7' });
      }
      return Promise.resolve([]);
    });
    mockPoiSearch.results = [{
      place_id: 'ChIJ-occ',
      name: 'OCC 餐廳',
      address: '沖繩',
      lat: 26.1,
      lng: 127.6,
      category: 'restaurant',
      country: 'JP',
      rating: 4.0,
    }];
    renderPage();

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/trips/okinawa-2026/entries/42');
    });

    fireEvent.click(screen.getByTestId('change-poi-search-item-ChIJ-occ'));
    fireEvent.click(screen.getByTestId('change-poi-submit'));

    await waitFor(() => {
      expect(apiFetchRaw).toHaveBeenCalled();
    });
    const call = (apiFetchRaw as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.entryPoisVersion).toBe('7');
  });

  it('alternate mode POST 409 DUPLICATE_POI → 「此景點已存在」error', async () => {
    (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url === '/trips/okinawa-2026/entries/42') {
        return Promise.resolve({ entryPoisVersion: '5' });
      }
      return Promise.resolve([]);
    });
    (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation(() => Promise.resolve(new Response('{"error":{"code":"DUPLICATE_POI","message":"此景點已存在於這個停留點"}}', { status: 409 })));
    mockPoiSearch.results = [{
      place_id: 'ChIJ-dup',
      name: 'Dup',
      address: '沖繩',
      lat: 26.1,
      lng: 127.6,
      category: 'restaurant',
      country: 'JP',
      rating: 4.0,
    }];
    renderPage();

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/trips/okinawa-2026/entries/42'));

    fireEvent.click(screen.getByTestId('change-poi-search-item-ChIJ-dup'));
    fireEvent.click(screen.getByTestId('change-poi-submit'));

    await waitFor(() => {
      expect(screen.getByText('此景點已存在於這個停留點')).toBeTruthy();
    });
  });

  it('master mode PUT /poi-id 409 → user-friendly STALE_ENTRY error', async () => {
    (apiFetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url === '/trips/okinawa-2026/entries/42') {
        return Promise.resolve({ entryPoisVersion: '3' });
      }
      return Promise.resolve([]);
    });
    (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation(() => Promise.resolve(new Response('{"error":"STALE_ENTRY"}', { status: 409 })));
    mockPoiSearch.results = [{
      place_id: 'ChIJ-stale',
      name: 'Stale',
      address: '沖繩',
      lat: 26.1,
      lng: 127.6,
      category: 'restaurant',
      country: 'JP',
      rating: 4.0,
    }];
    renderPage('/trip/okinawa-2026/stop/42/change-poi');

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/trips/okinawa-2026/entries/42');
    });

    fireEvent.click(screen.getByTestId('change-poi-search-item-ChIJ-stale'));
    fireEvent.click(screen.getByTestId('change-poi-submit'));

    await waitFor(() => {
      expect(screen.getByText('資料已被其他操作更新，請重新整理')).toBeTruthy();
    });
  });
});

describe('ChangePoiPage — master search mode', () => {
  it('normalises wrapped /api/poi-search results and keeps the search input editable', () => {
    renderPage('/trip/okinawa-2026/stop/42/change-poi');

    const input = screen.getByTestId('change-poi-search-input') as HTMLInputElement;
    expect(input.type).toBe('text');
    expect(input.closest('.tp-change-poi-search')).toBeTruthy();
    fireEvent.change(input, { target: { value: '美國村' } });
    expect(input.value).toBe('美國村');

    const rows = mockPoiSearch.lastOptions?.normalise?.({
      results: [{
        place_id: 'ChIJzZoVCAUT5TQRzIueHYt83hs',
        name: '美國村',
        address: 'Mihama, Chatan',
        lat: 26.3158799,
        lng: 127.7540077,
        category: 'tourist_attraction',
        country: 'JP',
        rating: 4.3,
      }],
    });
    expect(rows).toEqual([expect.objectContaining({ name: '美國村' })]);
  });
});

describe('ChangePoiPage — 手機版整頁提示（#1795）', () => {
  beforeEach(() => {
    resetToasts();
    __resetTravelRecomputeState();
  });

  it('置換景點後車程重算失敗 → 提示「停留點已儲存，但車程更新失敗」顯示在頁面上', async () => {
    expect(window.matchMedia('(min-width: 1024px)').matches).toBe(false);
    (apiFetchRaw as ReturnType<typeof vi.fn>).mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('recompute-travel')
          ? new Response('{"error":"BOOM"}', { status: 500 })
          : new Response('{}', { status: 200 }),
      ),
    );
    mockPoiSearch.results = [{
      place_id: 'ChIJ-toast',
      name: '提示測試餐廳',
      address: '沖繩',
      lat: 26.1,
      lng: 127.6,
      category: 'restaurant',
      country: 'JP',
      rating: 4.0,
    }];
    renderPage('/trip/okinawa-2026/stop/42/change-poi');

    fireEvent.click(screen.getByTestId('change-poi-search-item-ChIJ-toast'));
    fireEvent.click(screen.getByTestId('change-poi-submit'));

    await waitFor(() => {
      expect(screen.getByText('停留點已儲存，但車程更新失敗，重新整理後再試')).toBeTruthy();
    });
  });
});
