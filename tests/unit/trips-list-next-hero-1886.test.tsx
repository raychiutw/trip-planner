import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NewTripProvider } from '../../src/contexts/NewTripContext';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} }),
}));
vi.mock('../../src/pages/TripPage', () => ({ default: () => <div data-testid="embedded-trip-page" /> }));

import { TRIP_MAIN_PORTAL_ID } from '../../src/lib/tripStackRoutes';
import TripsListPage from '../../src/pages/TripsListPage';

function mockMatchMedia(isDesktop: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (q: string) => ({
      matches: isDesktop && /min-width: (720|1024)px/.test(q),
      media: q, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    }),
  });
}

const OKINAWA = { tripId: 'okinawa', name: '沖繩自駕', title: '2026 沖繩自駕五日遊', countries: 'JP', dayCount: 5, startDate: '2026-07-01', endDate: '2026-07-05', memberCount: 4 };
const SEOUL = { tripId: 'seoul', name: '首爾', title: '首爾美食三日', countries: 'KR', dayCount: 3, startDate: '2026-09-12', endDate: '2026-09-14', memberCount: 2 };
const HOKKAIDO = { tripId: 'hokkaido', name: '北海道', title: '2025 北海道', countries: 'JP', dayCount: 6, startDate: '2025-02-03', endDate: '2025-02-08', memberCount: 3 };
const TAIPEI_NOW = { tripId: 'taipei', name: '台北', title: '台北週末', countries: 'TW', dayCount: 3, startDate: '2026-06-18', endDate: '2026-06-20', memberCount: 1 };

function renderWith(trips: unknown[]) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url === '/api/my-trips'
    ? new Response(JSON.stringify(trips), { status: 200 })
    : new Response('null', { status: 200 })));
  render(<MemoryRouter initialEntries={['/trips']}><NewTripProvider><TripsListPage /></NewTripProvider></MemoryRouter>);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-19T03:00:00Z'));
  mockMatchMedia(false);
  localStorage.clear();
  __clearMyTripsCache();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('行程一覽：下一趟 hero（#1886）', () => {
  it('最近一趟未出發的行程用品牌 hero，含目的地、日期、旅伴與實心出發倒數', async () => {
    renderWith([SEOUL, HOKKAIDO, OKINAWA]);
    const hero = await screen.findByTestId('trips-list-next-hero');
    expect(within(hero).getByRole('heading', { level: 2, name: '2026 沖繩自駕五日遊' })).toBeInTheDocument();
    expect(hero).toHaveTextContent('下一趟 · 日本');
    expect(hero).toHaveTextContent('7/1（三）– 7/5（日）· 4 位旅伴');
    const stats = within(hero).getByRole('list', { name: '行程摘要' });
    const items = within(stats).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['天數5 天', '旅伴4 人', '出發倒數12 天']);
    expect(items[2]).toHaveAttribute('data-solid');
    expect(items[0]).not.toHaveAttribute('data-solid');
  });

  it('hero 的行程不在其他行程卡片裡重複；其他行程用色帶卡', async () => {
    renderWith([SEOUL, HOKKAIDO, OKINAWA]);
    const hero = await screen.findByTestId('trips-list-next-hero');
    const others = screen.getByRole('list', { name: '其他行程' });
    expect(within(others).queryByText('2026 沖繩自駕五日遊')).toBeNull();
    expect(within(others).getAllByTestId(/^trips-list-band-/)).toHaveLength(2);
    expect(within(hero).getByTestId('trips-list-card-okinawa')).toBeInTheDocument();
  });

  it('點 hero 開啟該行程', async () => {
    renderWith([SEOUL, OKINAWA]);
    const hero = await screen.findByTestId('trips-list-next-hero');
    fireEvent.click(within(hero).getByRole('button', { name: '2026 沖繩自駕五日遊' }));
    expect(await screen.findByTestId(TRIP_MAIN_PORTAL_ID)).toBeInTheDocument();
  });

  it('進行中的行程優先當下一趟，倒數顯示第 N 天', async () => {
    renderWith([OKINAWA, TAIPEI_NOW]);
    const hero = await screen.findByTestId('trips-list-next-hero');
    expect(within(hero).getByRole('heading', { level: 2 })).toHaveTextContent('台北週末');
    expect(within(hero).getByRole('list', { name: '行程摘要' })).toHaveTextContent('行程中第 2 天');
  });

  it('全部都已結束時沒有 hero，只有色帶卡', async () => {
    renderWith([HOKKAIDO]);
    await screen.findByTestId('trips-list-card-hokkaido');
    expect(screen.queryByTestId('trips-list-next-hero')).toBeNull();
  });

  it('已歸檔分類不顯示 hero', async () => {
    renderWith([{ ...OKINAWA, archivedAt: '2026-06-01T00:00:00Z' }, SEOUL]);
    await screen.findByTestId('trips-list-next-hero');
    fireEvent.click(screen.getByTestId('trips-list-tab-archived'));
    await screen.findByTestId('trips-list-card-okinawa');
    expect(screen.queryByTestId('trips-list-next-hero')).toBeNull();
  });

  it('已結束的行程卡用文字標示「已結束」，未結束的不標', async () => {
    renderWith([SEOUL, HOKKAIDO, OKINAWA]);
    const ended = await screen.findByTestId('trips-list-band-hokkaido');
    expect(ended).toHaveTextContent('已結束');
    expect(screen.getByTestId('trips-list-band-seoul')).not.toHaveTextContent('已結束');
  });
});

describe('行程一覽：空狀態（#1886）', () => {
  it('沒有行程時只有一顆實心「建立行程」', async () => {
    renderWith([]);
    const empty = await screen.findByTestId('trips-list-empty');
    const buttons = within(empty).getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName('建立行程');
    expect(screen.queryByTestId('trips-list-next-hero')).toBeNull();
  });
});
