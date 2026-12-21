import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import EditTripPage from '../../src/pages/EditTripPage';
import { pickFromTripSelect } from './__helpers__/tripSelect';

const apiFetchRaw = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
const user = vi.hoisted(() => ({ id: 'u1', email: 'owner@example.com' }));
const myRole = vi.hoisted(() => ({ value: 'owner' as 'owner' | 'member' | 'viewer' }));
vi.mock('../../src/lib/apiClient', () => ({ apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init) }));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));
vi.mock('../../src/hooks/useMyTrips', async (importActual) => ({
  ...(await importActual<typeof import('../../src/hooks/useMyTrips')>()),
  useMyTrips: () => ({ status: 'ready', trips: [{ tripId: 't1', role: myRole.value, ownerUserId: 'someone' }] }),
}));
vi.mock('../../src/components/shell/OperationShell', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const CURRENCIES = [
  { code: 'TWD', name: '新台幣', decimals: 0, countries: ['TW'] },
  { code: 'JPY', name: '日圓', decimals: 0, countries: ['JP'] },
  { code: 'KRW', name: '韓元', decimals: 0, countries: ['KR'] },
  { code: 'EUR', name: '歐元', decimals: 2, countries: ['DE', 'FR'] },
  { code: 'USD', name: '美元', decimals: 2, countries: ['US'] },
];
const settings = (over: Record<string, unknown> = {}) => ({
  tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY', 'EUR'], settlementCurrency: null, rates: {}, version: 2, updatedAt: '2026-12-20T00:00:00Z', ...over,
});

let current: Record<string, unknown>;
let patches: Array<Record<string, unknown>> = [];
let patchResponder: ((body: Record<string, unknown>) => Response) | null = null;
let puts: Array<Record<string, unknown>> = [];
let putResponder: (() => Response) | null = null;

function setup({ countries = 'JP', initial = settings() }: { countries?: string | null; initial?: Record<string, unknown> } = {}) {
  current = initial;
  patches = [];
  puts = [];
  apiFetchRaw.mockImplementation(async (path, init) => {
    if (path === '/currencies') return json({ items: CURRENCIES });
    if (path === '/trips/t1/expense-settings' && init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      patches.push(body);
      if (patchResponder) return patchResponder(body);
      const { expectedVersion: _v, ...rest } = body;
      current = { ...current, ...rest, version: Number(current.version) + 1 };
      return json(current);
    }
    if (path === '/trips/t1/expense-settings') return json(current);
    if (path === '/trips/t1' && init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)));
      return putResponder ? putResponder() : json({ ok: true });
    }
    if (path === '/trips/t1') return json({ id: 't1', title: '旅行', description: '', countries, published: 0, destinations: [{ destOrder: 1, name: '大阪' }] });
    if (path === '/trips/t1/days?all=1') return json([]);
    return json({});
  });
  render(<MemoryRouter initialEntries={['/trip/t1/edit']}><Routes>
    <Route path="/trip/:tripId/edit" element={<EditTripPage />} />
  </Routes></MemoryRouter>);
}

const field = () => screen.getByTestId('trip-currency-field');
const travelList = () => within(field()).getByRole('list', { name: '旅行幣別' });
const travelCodes = () => within(travelList()).getAllByRole('listitem').map((li) => li.getAttribute('data-code'));

beforeEach(() => {
  apiFetchRaw.mockReset();
  patchResponder = null;
  putResponder = null;
  myRole.value = 'owner';
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
});
afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('編輯行程的幣別區塊（#1848）', () => {
  it('依順序列出旅行幣別，第一個標成預設，並顯示本國幣別', async () => {
    setup();
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    expect(travelCodes()).toEqual(['JPY', 'EUR']);
    expect(within(travelList()).getAllByRole('listitem')[0]).toHaveTextContent('預設');
    expect(within(field()).getByTestId('trip-currency-home')).toHaveTextContent('新台幣');
  });

  it('平常不能排序或移除；按「編輯」後調順序就帶 version 存', async () => {
    setup();
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    expect(within(field()).queryByRole('button', { name: /移除幣別/ })).toBeNull();
    fireEvent.click(within(field()).getByRole('button', { name: '編輯' }));
    fireEvent.click(within(field()).getByRole('button', { name: '下移：日圓 JPY' }));
    await waitFor(() => expect(patches).toEqual([{ expectedVersion: 2, travelCurrencies: ['EUR', 'JPY'] }]));
    await waitFor(() => expect(travelCodes()).toEqual(['EUR', 'JPY']));
  });

  it('移除已有支出使用的幣別：顯示是哪個幣別，清單回復', async () => {
    patchResponder = () => json({ error: { code: 'EXPENSE_CURRENCY_IN_USE', currencies: ['EUR'], message: '幣別使用中' } }, 409);
    setup();
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    fireEvent.click(within(field()).getByRole('button', { name: '編輯' }));
    fireEvent.click(within(field()).getByRole('button', { name: '移除幣別：歐元 EUR' }));
    expect(await within(field()).findByRole('alert')).toHaveTextContent('歐元 EUR 已有支出或還款使用，不能移除');
    expect(travelCodes()).toEqual(['JPY', 'EUR']);
    expect(patches).toHaveLength(1);
  });

  it('版本衝突：說明已被別人更新，改成顯示最新設定', async () => {
    patchResponder = () => {
      current = settings({ travelCurrencies: ['KRW'], version: 5 });
      return json({ error: { code: 'STALE_ENTRY', message: 'stale' } }, 409);
    };
    setup();
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    fireEvent.click(within(field()).getByRole('button', { name: '編輯' }));
    fireEvent.click(within(field()).getByRole('button', { name: '移除幣別：歐元 EUR' }));
    expect(await within(field()).findByRole('alert')).toHaveTextContent('幣別設定已被其他人更新');
    await waitFor(() => expect(travelCodes()).toEqual(['KRW']));
  });

  it('其他錯誤：顯示原因、回復，不自動重試', async () => {
    patchResponder = () => json({ error: { code: 'SYS_INTERNAL', message: '伺服器錯誤' } }, 500);
    setup();
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    fireEvent.click(within(field()).getByRole('button', { name: '編輯' }));
    fireEvent.click(within(field()).getByRole('button', { name: '移除幣別：歐元 EUR' }));
    expect(await within(field()).findByRole('alert')).toHaveTextContent('幣別設定沒有存到');
    expect(travelCodes()).toEqual(['JPY', 'EUR']);
    await new Promise((r) => setTimeout(r, 1200));
    expect(patches).toHaveLength(1);
  });

  it('要移除的是結算幣別：不送出，請使用者先改結算幣別', async () => {
    setup({ initial: settings({ settlementCurrency: 'EUR', rates: { TWD: '0.03', JPY: '0.006' } }) });
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    fireEvent.click(within(field()).getByRole('button', { name: '編輯' }));
    fireEvent.click(within(field()).getByRole('button', { name: '移除幣別：歐元 EUR' }));
    expect(await within(field()).findByRole('alert')).toHaveTextContent('歐元 EUR 是合併結算用的結算幣別');
    expect(travelCodes()).toEqual(['JPY', 'EUR']);
    expect(patches).toHaveLength(0);
  });

  it('viewer：幣別區塊唯讀', async () => {
    myRole.value = 'viewer';
    setup();
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    expect(within(field()).queryByRole('button', { name: '編輯' })).toBeNull();
    expect(within(field()).queryByTestId('trip-currency-add')).toBeNull();
    expect(within(field()).getByRole('button', { name: /本國幣別/ })).toBeDisabled();
  });
});

describe('沒設定過幣別的舊行程（#1848）', () => {
  const unset = () => settings({ travelCurrencies: [], version: 0, updatedAt: null });

  it('依行程國家建議旅行幣別，按「確認幣別」才寫入', async () => {
    setup({ countries: 'JP,FR', initial: unset() });
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    expect(travelCodes()).toEqual(['JPY', 'EUR']);
    expect(within(field()).getByRole('status')).toHaveTextContent('還沒設定旅行幣別');
    expect(patches).toHaveLength(0);
    fireEvent.click(within(field()).getByRole('button', { name: '確認幣別' }));
    await waitFor(() => expect(patches).toEqual([{ expectedVersion: 0, travelCurrencies: ['JPY', 'EUR'] }]));
    await waitFor(() => expect(within(field()).queryByRole('button', { name: '確認幣別' })).toBeNull());
  });

  it('確認前可以先調整建議，確認時送出調整後的清單', async () => {
    setup({ countries: 'JP,FR', initial: unset() });
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    fireEvent.click(within(field()).getByRole('button', { name: '編輯' }));
    fireEvent.click(within(field()).getByRole('button', { name: '移除幣別：日圓 JPY' }));
    expect(patches).toHaveLength(0);
    fireEvent.click(within(field()).getByRole('button', { name: '確認幣別' }));
    await waitFor(() => expect(patches).toEqual([{ expectedVersion: 0, travelCurrencies: ['EUR'] }]));
  });

  it('沒有國家可建議：確認時仍寫入空的旅行幣別', async () => {
    setup({ countries: null, initial: unset() });
    await screen.findByTestId('trip-currency-field');
    expect(within(field()).getByText('未設定（用本國幣別記帳）')).toBeInTheDocument();
    fireEvent.click(within(field()).getByRole('button', { name: '確認幣別' }));
    await waitFor(() => expect(patches).toEqual([{ expectedVersion: 0, travelCurrencies: [] }]));
  });

  it('viewer：顯示建議但不能確認', async () => {
    myRole.value = 'viewer';
    setup({ countries: 'JP', initial: unset() });
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    expect(travelCodes()).toEqual(['JPY']);
    expect(within(field()).queryByRole('button', { name: '確認幣別' })).toBeNull();
  });
});

describe('編輯頁自動儲存遇到錯誤（#1848）', () => {
  it('行程儲存失敗後不再自動重試，使用者再改才重送', async () => {
    putResponder = () => json({ error: { code: 'SYS_INTERNAL', message: '伺服器錯誤' } }, 500);
    setup();
    await screen.findByTestId('trip-currency-field');
    fireEvent.change(screen.getByTestId('edit-trip-title-input'), { target: { value: '改標題' } });
    await waitFor(() => expect(puts).toHaveLength(1), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 2000));
    expect(puts).toHaveLength(1);
    fireEvent.change(screen.getByTestId('edit-trip-title-input'), { target: { value: '再改標題' } });
    await waitFor(() => expect(puts).toHaveLength(2), { timeout: 3000 });
  }, 10000);
});

describe('分帳設定只能在線上修改（#1848）', () => {
  it('離線：停用幣別區塊並說明原因', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    setup();
    await within(await screen.findByTestId('trip-currency-field')).findByText(/日圓/);
    expect(within(field()).getByRole('status')).toHaveTextContent('幣別設定需要連線');
    expect(within(field()).getByRole('button', { name: '編輯' })).toBeDisabled();
    expect(within(field()).getByRole('button', { name: /本國幣別/ })).toBeDisabled();
  });
});
