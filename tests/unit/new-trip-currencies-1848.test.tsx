import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NewTripPage from '../../src/pages/NewTripPage';
import { pickFromTripSelect } from './__helpers__/tripSelect';

const apiFetchRaw = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
vi.mock('../../src/lib/apiClient', () => ({ apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init) }));

const user = { id: 'u1', email: 'owner@example.com' };
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));
vi.mock('../../src/hooks/useNavigateBack', () => ({ useNavigateBack: () => vi.fn() }));
vi.mock('../../src/components/shell/AppShell', () => ({ default: ({ main }: { main: React.ReactNode }) => <>{main}</> }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const CURRENCIES = [
  { code: 'TWD', name: '新台幣', decimals: 0, countries: ['TW'] },
  { code: 'JPY', name: '日圓', decimals: 0, countries: ['JP'] },
  { code: 'KRW', name: '韓元', decimals: 0, countries: ['KR'] },
  { code: 'EUR', name: '歐元', decimals: 2, countries: ['DE', 'FR'] },
  { code: 'USD', name: '美元', decimals: 2, countries: ['US'] },
];
const pois = [
  { place_id: 'osaka', name: '大阪', address: '日本大阪', lat: 34.7, lng: 135.5, country: 'JP' },
  { place_id: 'naoshima', name: '直島', address: '香川縣', lat: 34.46, lng: 133.99 },
  { place_id: 'seoul', name: '首爾', address: '韓國首爾', lat: 37.5, lng: 126.9, country: 'KR' },
];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let patches: Array<{ path: string; body: Record<string, unknown> }> = [];

beforeEach(() => {
  patches = [];
  apiFetchRaw.mockReset();
  apiFetchRaw.mockImplementation(async (path, init) => {
    if (path === '/currencies') return json({ items: CURRENCIES });
    if (path.startsWith('/poi-search')) {
      const q = decodeURIComponent(path.split('q=')[1]?.split('&')[0] ?? '');
      return json({ results: pois.filter((p) => p.place_id === q) });
    }
    if (path === '/trips' && init?.method === 'POST') return json({ ok: true, tripId: 'trip-new' }, 201);
    if (path.endsWith('/expense-settings') && init?.method === 'PATCH') {
      patches.push({ path, body: JSON.parse(String(init.body)) });
      return json({});
    }
    return json({});
  });
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
});

function mount() {
  render(<MemoryRouter initialEntries={['/trips/new']}><NewTripPage /></MemoryRouter>);
}

async function addDestination(id: string) {
  fireEvent.change(screen.getByTestId('new-trip-destination-input'), { target: { value: id } });
  fireEvent.click(await screen.findByTestId(`new-trip-dest-result-${id}`));
}

async function submit() {
  fireEvent.click(screen.getByTestId('new-trip-date-mode-flexible'));
  fireEvent.click(screen.getByTestId('new-trip-submit'));
  await waitFor(() => expect(patches).toHaveLength(1));
  return patches[0]!;
}

const field = () => screen.getByTestId('trip-currency-field');
const travelCodes = () => within(field()).queryAllByRole('listitem').map((li) => li.getAttribute('data-code'));

describe('新增行程的幣別（#1848）', () => {
  it('依國家建議旅行幣別，建立行程後寫入分帳設定', async () => {
    mount();
    await addDestination('osaka');
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    expect(within(field()).getByText('依國家建議')).toBeInTheDocument();
    expect(await submit()).toEqual({ path: '/trips/trip-new/expense-settings', body: { expectedVersion: 0, travelCurrencies: ['JPY'] } });
  });

  it('國家變了，建議跟著變', async () => {
    mount();
    await addDestination('osaka');
    await addDestination('seoul');
    await waitFor(() => expect(travelCodes()).toEqual(['JPY', 'KRW']));
  });

  it('使用者調整過就不再被建議覆蓋；改本國幣別也一起送出', async () => {
    mount();
    await addDestination('osaka');
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    await pickFromTripSelect('trip-currency-add', '美元 USD');
    await pickFromTripSelect('trip-currency-home', '歐元 EUR');
    await addDestination('seoul');
    expect(travelCodes()).toEqual(['JPY', 'USD']);
    expect((await submit()).body).toEqual({ expectedVersion: 0, homeCurrency: 'EUR', travelCurrencies: ['JPY', 'USD'] });
  });

  it('沒有國家：顯示用本國幣別記帳，仍寫入空的旅行幣別', async () => {
    mount();
    await addDestination('naoshima');
    expect(await within(await screen.findByTestId('trip-currency-field')).findByText('未設定（用本國幣別記帳）')).toBeInTheDocument();
    expect((await submit()).body).toEqual({ expectedVersion: 0, travelCurrencies: [] });
  });
});
