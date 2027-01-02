import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import EditTripPage from '../../src/pages/EditTripPage';
import { autosave } from './__helpers__/tripForm';

const apiFetchRaw = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
const user = vi.hoisted(() => ({ id: 'u1', email: 'owner@example.com' }));
vi.mock('../../src/lib/apiClient', () => ({ apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init) }));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
let puts: Array<Record<string, unknown>> = [];

async function open(published: number) {
  puts = [];
  apiFetchRaw.mockImplementation(async (path, init) => {
    if (path === '/trips/t1' && init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)));
      return json({ ok: true });
    }
    if (path === '/trips/t1') return json({ id: 't1', title: '旅行', description: '', countries: 'JP', published, destinations: [] });
    if (path === '/trips/t1/days?all=1') return json([]);
    if (path === '/currencies') return json({ items: [] });
    if (path === '/trips/t1/expense-settings') return json({ tripId: 't1', homeCurrency: 'TWD', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 1, updatedAt: null });
    return json({});
  });
  render(<MemoryRouter initialEntries={['/trip/t1/edit']}><Routes>
    <Route path="/trip/:tripId/edit" element={<EditTripPage />} />
  </Routes></MemoryRouter>);
  const toggle = await screen.findByRole('switch', { name: '公開行程' });
  vi.useFakeTimers();
  return toggle;
}

beforeEach(() => {
  apiFetchRaw.mockReset();
  window.scrollTo = vi.fn();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
});
afterEach(() => { vi.useRealTimers(); });

describe('公開行程前先確認（#1922）', () => {
  it('打開時先說明誰看得到；按「公開」才送出', async () => {
    const toggle = await open(0);
    fireEvent.click(toggle);
    const dialog = within(screen.getByRole('alertdialog', { name: '公開這個行程？' }));
    expect(dialog.getByText('上線後，任何知道網址的人都能看到完整行程，包含訂位資訊、備註與緊急聯絡人。')).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
    fireEvent.click(dialog.getByRole('button', { name: '公開' }));
    expect(toggle).toBeChecked();
    await autosave(puts);
    expect(puts).toEqual([{ published: 1 }]);
  });

  it('取消仍是草稿，不送出', async () => {
    const toggle = await open(0);
    fireEvent.click(toggle);
    fireEvent.click(within(screen.getByRole('alertdialog', { name: '公開這個行程？' })).getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('alertdialog', { name: '公開這個行程？' })).toBeNull();
    expect(toggle).not.toBeChecked();
    fireEvent.change(screen.getByTestId('edit-trip-title-input'), { target: { value: '改標題' } });
    await autosave(puts);
    expect(puts).toEqual([{ title: '改標題' }]);
  });

  it('關閉公開不需要確認', async () => {
    const toggle = await open(1);
    fireEvent.click(toggle);
    expect(screen.queryByText('公開這個行程？')).toBeNull();
    await autosave(puts);
    expect(puts).toEqual([{ published: 0 }]);
  });
});
