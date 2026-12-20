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

function setup(countries: string | null) {
  puts = [];
  apiFetchRaw.mockImplementation(async (path, init) => {
    if (path === '/trips/t1' && init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)));
      return json({ ok: true });
    }
    if (path === '/trips/t1') {
      return json({ id: 't1', title: '旅行', description: '', countries, published: 0, destinations: [{ destOrder: 1, name: '大阪' }] });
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

describe('編輯行程的國家（#1838）', () => {
  it('顯示既有國家；沒改國家就不送 countries', async () => {
    setup('JP');
    expect(await within(await screen.findByTestId('trip-country-field')).findByText('日本')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('edit-trip-title-input'), { target: { value: '改標題' } });
    await waitFor(() => expect(puts.length).toBe(1), { timeout: 3000 });
    expect('countries' in puts[0]!).toBe(false);
  });

  it('既有行程沒有國家：提示從常去國家挑，挑了就存', async () => {
    setup(null);
    await screen.findByTestId('trip-country-field');
    expect(within(field()).getByText(/抓不到目的地所在的國家/)).toBeInTheDocument();
    fireEvent.click(within(field()).getByRole('button', { name: '泰國' }));
    await waitFor(() => expect(puts.length).toBe(1), { timeout: 3000 });
    expect(puts[0]!.countries).toBe('TH');
  });

  it('新增目的地時重新建議國家，保留使用者手動選的', async () => {
    setup('JP');
    await screen.findByTestId('trip-country-field');
    fireEvent.click(within(field()).getByRole('button', { name: '從常去國家挑' }));
    fireEvent.click(within(field()).getByRole('button', { name: '泰國' }));
    await addDestination('seoul');
    await waitFor(() => expect(puts.at(-1)?.countries).toBe('JP,KR,TH'), { timeout: 3000 });
  });

  it('移除目的地時，只由它帶進來的國家跟著拿掉，使用者手動選的保留', async () => {
    setup('JP');
    await screen.findByTestId('trip-country-field');
    await addDestination('seoul');
    await waitFor(() => expect(puts.at(-1)?.countries).toBe('JP,KR'), { timeout: 3000 });
    fireEvent.click(screen.getByRole('button', { name: '移除目的地：首爾' }));
    await waitFor(() => expect(puts.at(-1)?.countries).toBe('JP'), { timeout: 3000 });
    expect(within(field()).queryByTestId('trip-country-row-KR')).toBeNull();
  });

  it('手動選過的國家，之後由目的地帶入又移除目的地，仍然保留', async () => {
    setup('JP');
    await screen.findByTestId('trip-country-field');
    fireEvent.click(within(field()).getByRole('button', { name: '從常去國家挑' }));
    fireEvent.click(within(field()).getByRole('button', { name: '韓國' }));
    await addDestination('seoul');
    fireEvent.click(screen.getByRole('button', { name: '移除目的地：首爾' }));
    await waitFor(() => expect(puts.at(-1)?.countries).toBe('JP,KR'), { timeout: 3000 });
    expect(within(field()).getByTestId('trip-country-row-KR')).toBeInTheDocument();
  });

  it('移除所有國家 → 送空字串清空', async () => {
    setup('JP');
    await screen.findByTestId('trip-country-field');
    fireEvent.click(within(field()).getByRole('button', { name: '移除國家：日本' }));
    await waitFor(() => expect(puts.length).toBe(1), { timeout: 3000 });
    expect(puts[0]!.countries).toBe('');
  });
});
