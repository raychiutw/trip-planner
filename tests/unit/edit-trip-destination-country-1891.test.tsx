import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import EditTripPage from '../../src/pages/EditTripPage';

const apiFetchRaw = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
const user = vi.hoisted(() => ({ id: 'u1', email: 'owner@example.com' }));
vi.mock('../../src/lib/apiClient', () => ({ apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init) }));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));
vi.mock('../../src/components/shell/OperationShell', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const CURRENCIES = [
  { code: 'TWD', name: '新台幣', decimals: 0, countries: ['TW'] },
  { code: 'JPY', name: '日圓', decimals: 0, countries: ['JP'] },
  { code: 'KRW', name: '韓元', decimals: 0, countries: ['KR'] },
  { code: 'THB', name: '泰銖', decimals: 2, countries: ['TH'] },
];
const pois = [
  { place_id: 'seoul', name: '首爾', address: '韓國首爾', lat: 37.5, lng: 126.9, country: 'KR' },
  { place_id: 'osaka', name: '大阪', address: '日本大阪', lat: 34.7, lng: 135.5, country: 'JP' },
];
let puts: Array<Record<string, unknown>> = [];

interface LoadedTrip {
  countries: string | null;
  destinationCountries?: string | null;
  destinations: Array<{ destOrder: number; name: string; country?: string | null }>;
}

function setup(trip: LoadedTrip) {
  puts = [];
  apiFetchRaw.mockImplementation(async (path, init) => {
    if (path === '/trips/t1' && init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)));
      return json({ ok: true });
    }
    if (path === '/trips/t1') {
      return json({ id: 't1', title: '旅行', description: '', published: 0, ...trip });
    }
    if (path === '/trips/t1/days?all=1') return json([]);
    if (path === '/currencies') return json({ items: CURRENCIES });
    if (path === '/trips/t1/expense-settings') return json({ tripId: 't1', homeCurrency: 'TWD', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 1, updatedAt: null });
    if (path.startsWith('/poi-search')) {
      const q = decodeURIComponent(path.split('q=')[1]?.split('&')[0] ?? '');
      return json({ results: pois.filter((p) => p.place_id === q) });
    }
    return json({});
  });
  render(<MemoryRouter initialEntries={['/trip/t1/edit']}><Routes>
    <Route path="/trip/:tripId/edit" element={<EditTripPage />} />
  </Routes></MemoryRouter>);
}

const field = () => screen.getByTestId('trip-country-field');

async function addDestination(id: string) {
  fireEvent.click(screen.getByTestId('edit-trip-dest-add-btn'));
  fireEvent.change(screen.getByTestId('edit-trip-dest-search-input'), { target: { value: id } });
  fireEvent.click(await screen.findByTestId(`edit-trip-dest-result-${id}`));
}

beforeEach(() => {
  apiFetchRaw.mockReset();
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
});

const KYOTO = { destOrder: 1, name: '京都', country: 'JP' };
const NARA = { destOrder: 2, name: '奈良', country: 'JP' };
const BUSAN = { destOrder: 3, name: '釜山', country: 'KR' };
const UNKNOWN = { destOrder: 4, name: '某地', country: null };

const row = (code: string) => within(field()).queryByTestId(`trip-country-row-${code}`);
const removeDestination = (name: string) => fireEvent.click(screen.getByRole('button', { name: `移除目的地：${name}` }));
async function load(trip: LoadedTrip) {
  setup(trip);
  await screen.findByTestId('trip-country-field');
}
async function lastPut(count = 1) {
  await waitFor(() => expect(puts.length).toBe(count), { timeout: 3000 });
  return puts.at(-1)!;
}

describe('重開編輯行程後移除目的地，國家跟著移除（#1891）', () => {
  it('移除某國唯一的目的地：該國從行程國家移除', async () => {
    await load({ countries: 'JP,KR', destinationCountries: 'JP,KR', destinations: [KYOTO, BUSAN] });
    removeDestination('釜山');
    expect(row('KR')).toBeNull();
    expect(row('JP')).toBeInTheDocument();
    const body = await lastPut();
    expect(body.countries).toBe('JP');
    expect(body.destination_countries).toBe('JP');
    expect(body.destinations).toMatchObject([{ name: '京都', country: 'JP' }]);
  });

  it('同國還有其他目的地：保留', async () => {
    await load({ countries: 'JP', destinationCountries: 'JP', destinations: [KYOTO, NARA] });
    removeDestination('京都');
    const body = await lastPut();
    expect('countries' in body).toBe(false);
    expect(row('JP')).toBeInTheDocument();
  });

  it('使用者手動加的國家：不會被自動移除', async () => {
    await load({ countries: 'JP,KR', destinationCountries: 'JP', destinations: [KYOTO, BUSAN] });
    removeDestination('釜山');
    const body = await lastPut();
    expect('countries' in body).toBe(false);
    expect(row('KR')).toBeInTheDocument();
  });

  it('舊 api 沒有國家欄位：照舊只增不減', async () => {
    await load({ countries: 'JP,KR', destinations: [{ destOrder: 1, name: '京都' }, { destOrder: 2, name: '釜山' }] });
    removeDestination('釜山');
    removeDestination('京都');
    const body = await lastPut();
    expect('countries' in body).toBe(false);
    expect(row('JP')).toBeInTheDocument();
    expect(row('KR')).toBeInTheDocument();
  });

  it('剩下的目的地沒有國家資料：不確定是否同國，保留', async () => {
    await load({ countries: 'JP', destinationCountries: 'JP', destinations: [KYOTO, UNKNOWN] });
    removeDestination('京都');
    const body = await lastPut();
    expect('countries' in body).toBe(false);
    expect(row('JP')).toBeInTheDocument();
  });

  it('只是打開表單：不會因為國家沒有對應的目的地就移除或送出', async () => {
    await load({ countries: 'KR,JP', destinationCountries: 'JP,KR', destinations: [KYOTO] });
    expect(row('KR')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('edit-trip-title-input'), { target: { value: '改標題' } });
    expect(await lastPut()).toEqual({ title: '改標題' });
  });

  it('使用者拿掉過的國家：重開後不會由既有目的地加回來', async () => {
    await load({ countries: 'JP', destinationCountries: 'JP', destinations: [KYOTO, BUSAN] });
    expect(row('KR')).toBeNull();
  });

  it('新目的地帶入的國家記為由目的地帶入，手動加的不記', async () => {
    await load({ countries: 'JP', destinationCountries: 'JP', destinations: [KYOTO] });
    fireEvent.click(within(field()).getByRole('button', { name: '從常去國家挑' }));
    fireEvent.click(within(field()).getByRole('button', { name: '泰國' }));
    await addDestination('seoul');
    const body = await lastPut();
    expect(body.countries).toBe('JP,KR,TH');
    expect(body.destination_countries).toBe('JP,KR');
    expect(body.destinations).toMatchObject([{ name: '京都', country: 'JP' }, { name: '首爾', country: 'KR' }]);
  });

  it('來源不明的既有國家，加同國目的地後仍不算由目的地帶入', async () => {
    await load({ countries: 'JP', destinations: [] });
    await addDestination('osaka');
    const body = await lastPut();
    expect('destination_countries' in body).toBe(false);
  });

  it('拿掉再手動加回的國家改算手動，國家沒變也要存', async () => {
    await load({ countries: 'JP', destinationCountries: 'JP', destinations: [KYOTO] });
    fireEvent.click(within(field()).getByRole('button', { name: '從常去國家挑' }));
    fireEvent.click(within(field()).getByRole('button', { name: '日本' }));
    fireEvent.click(within(field()).getByRole('button', { name: '日本' }));
    expect(await lastPut()).toEqual({ countries: 'JP', destination_countries: '' });
    removeDestination('京都');
    const body = await lastPut(2);
    expect('countries' in body).toBe(false);
    expect(row('JP')).toBeInTheDocument();
  });
});
