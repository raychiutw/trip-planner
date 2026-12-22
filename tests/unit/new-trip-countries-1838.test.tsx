import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NewTripPage from '../../src/pages/NewTripPage';

const apiFetchRaw = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
vi.mock('../../src/lib/apiClient', () => ({ apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init) }));

const user = { id: 'u1', email: 'owner@example.com' };
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));
vi.mock('../../src/hooks/useNavigateBack', () => ({ useNavigateBack: () => vi.fn() }));
vi.mock('../../src/components/shell/AppShell', () => ({ default: ({ main }: { main: React.ReactNode }) => <>{main}</> }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const pois = [
  { place_id: 'osaka', name: '大阪', address: '日本大阪', lat: 34.7, lng: 135.5, country: 'JP' },
  { place_id: 'naoshima', name: '直島', address: '香川縣', lat: 34.46, lng: 133.99 },
  { place_id: 'seoul', name: '首爾', address: '韓國首爾', lat: 37.5, lng: 126.9, country: 'KR' },
];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const CURRENCIES = [
  { code: 'TWD', name: '新台幣', decimals: 0, countries: ['TW'] },
  { code: 'JPY', name: '日圓', decimals: 0, countries: ['JP'] },
  { code: 'KRW', name: '韓元', decimals: 0, countries: ['KR'] },
  { code: 'THB', name: '泰銖', decimals: 2, countries: ['TH'] },
];
let posted: Record<string, unknown> | null = null;

beforeEach(() => {
  posted = null;
  apiFetchRaw.mockReset();
  apiFetchRaw.mockImplementation(async (path, init) => {
    if (path === '/currencies') return json({ items: CURRENCIES });
    if (path.startsWith('/poi-search')) {
      const q = decodeURIComponent(path.split('q=')[1]?.split('&')[0] ?? '');
      return json({ results: pois.filter((p) => p.place_id === q) });
    }
    if (path === '/trips' && init?.method === 'POST') {
      posted = JSON.parse(String(init.body));
      return json({ ok: true, tripId: 'trip-new' }, 201);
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
  await waitFor(() => expect(posted).not.toBeNull());
  return posted!;
}

const countryField = () => screen.getByTestId('trip-country-field');

describe('新增行程的國家（#1838）', () => {
  it('國家從目的地帶入，送出時帶上', async () => {
    mount();
    await addDestination('osaka');
    expect(within(countryField()).getByText('日本')).toBeInTheDocument();
    expect((await submit()).countries).toBe('JP');
  });

  it('抓不到國家時提示使用者從常去國家挑，不補 JP', async () => {
    mount();
    await addDestination('naoshima');
    expect(within(countryField()).getByText(/抓不到目的地所在的國家/)).toBeInTheDocument();
    const body = await submit();
    expect(body.countries ?? null).toBeNull();
  });

  it('從常去國家挑一個後送出', async () => {
    mount();
    await addDestination('naoshima');
    fireEvent.click(within(countryField()).getByRole('button', { name: '日本' }));
    expect((await submit()).countries).toBe('JP');
  });

  it('可以移除帶入的國家，也可以再加別的', async () => {
    mount();
    await addDestination('osaka');
    await addDestination('seoul');
    fireEvent.click(within(countryField()).getByRole('button', { name: '移除國家：日本' }));
    fireEvent.click(within(countryField()).getByRole('button', { name: '從常去國家挑' }));
    fireEvent.click(within(countryField()).getByRole('button', { name: '泰國' }));
    expect((await submit()).countries).toBe('KR,TH');
  });

  it('手動移除的國家，之後再加同國目的地也不會被加回來', async () => {
    mount();
    await addDestination('osaka');
    fireEvent.click(within(countryField()).getByRole('button', { name: '移除國家：日本' }));
    await addDestination('seoul');
    expect((await submit()).countries).toBe('KR');
  });
});

describe('新增行程送出目的地的國家（#1891）', () => {
  it('每個目的地帶上國家；由目的地帶入的國家與手動加的分開記', async () => {
    mount();
    await addDestination('osaka');
    await addDestination('naoshima');
    fireEvent.click(within(countryField()).getByRole('button', { name: '從常去國家挑' }));
    fireEvent.click(within(countryField()).getByRole('button', { name: '泰國' }));
    const body = await submit();
    expect(body.countries).toBe('JP,TH');
    expect(body.destination_countries).toBe('JP');
    expect(body.destinations).toMatchObject([{ name: '大阪', country: 'JP' }, { name: '直島', country: null }]);
  });
});
