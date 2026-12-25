/** 檢視成員直接開編輯行程、移動或複製停留點的網址：只看到說明，和其他編輯頁相同。 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import EditTripPage from '../../src/pages/EditTripPage';
import EntryActionPage from '../../src/pages/EntryActionPage';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const user = vi.hoisted(() => ({ id: 'u1', email: 'viewer@example.com' }));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));
const paths: string[] = [];
let myTrips: () => Promise<unknown>;
const read = async (path: string): Promise<unknown> => {
  paths.push(path);
  if (path === '/my-trips') return myTrips();
  if (path === '/trips/t1') return { id: 't1', title: '沖繩', countries: 'JP', published: 0, destinations: [] };
  if (path === '/trips/t1/days?all=1') return [{ id: 7, dayNum: 1, date: '2026-07-01', dayOfWeek: '三', timeline: [] }];
  if (path === '/trips/t1/entries/42') return { id: 42, dayId: 7, master: { name: '首里城' } };
  if (path === '/currencies') return { items: [] };
  if (path === '/trips/t1/expense-settings') return { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 1, updatedAt: null };
  return {};
};
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (path: string) => read(path),
  apiFetchRaw: async (path: string) => new Response(JSON.stringify(await read(path)), { status: 200 }),
}));

const role = (value: string) => [{ tripId: 't1', name: '沖繩', role: value }];
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/trip/:tripId/edit" element={<EditTripPage />} />
  <Route path="/trip/:tripId/stop/:entryId/move" element={<EntryActionPage action="move" />} />
  <Route path="/trip/:tripId/stop/:entryId/copy" element={<EntryActionPage action="copy" />} />
</Routes></MemoryRouter>);

beforeEach(() => {
  paths.length = 0;
  __clearMyTripsCache();
  window.scrollTo = vi.fn();
});

describe.each([
  ['編輯行程', '/trip/t1/edit', 'edit-trip-title-input', 'edit-trip-title-input'],
  ['移動停留點', '/trip/t1/stop/42/move', 'entry-action-day-1', 'entry-action-confirm'],
  ['複製停留點', '/trip/t1/stop/42/copy', 'entry-action-day-1', 'entry-action-confirm'],
])('%s', (title, path, field, control) => {
  it('檢視成員只看到說明；還不知道身分時先不顯示表單', async () => {
    let release = () => {};
    myTrips = () => new Promise((done) => { release = () => done(role('viewer')); });
    open(path);
    await waitFor(() => expect(paths).toContain('/trips/t1/days?all=1'));
    await act(() => new Promise((done) => { setTimeout(done, 20); }));
    expect(screen.queryByTestId(field)).toBeNull();
    expect(screen.getByText('載入中⋯')).toBeInTheDocument();
    await act(async () => release());
    expect(await screen.findByText('你是檢視成員，只能看')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
    expect(screen.queryByTestId(field)).toBeNull();
    expect(screen.queryByTestId(control)).toBeNull();
  });

  it('共編成員照常可以編輯', async () => {
    myTrips = async () => role('member');
    open(path);
    expect(await screen.findByTestId(field)).toBeInTheDocument();
    expect(screen.getByTestId(control)).toBeInTheDocument();
    expect(screen.queryByText('你是檢視成員，只能看')).toBeNull();
  });
});
