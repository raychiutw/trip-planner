import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { LocalLedgerState } from '../../src/lib/expense/localLedger';

const LOADING: LocalLedgerState = { status: 'loading', ledger: null, canWrite: false, pending: 0, pendingIds: [] };
const READY: LocalLedgerState = {
  ...LOADING,
  status: 'ready',
  canWrite: true,
  ledger: {
    tripId: 't1',
    settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: null, rates: {}, version: 1, updatedAt: null },
    members: [], expenses: [], repayments: [], myMemberId: null, canWrite: true,
  },
};
const page = vi.hoisted(() => ({ ledger: null as unknown, rerender: () => {} }));
const INBOX = { accountId: 'u1', items: [{ id: 1, path: '/api/trips/t1/expenses/e1' }] };

vi.mock('../../src/hooks/useLocalLedger', async () => {
  const { useReducer } = await import('react');
  return { useLocalLedger: () => { page.rerender = useReducer((n: number) => n + 1, 0)[1]; return { ...(page.ledger as object), ledgerHandle: null }; } };
});
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../../src/hooks/useMyTrips', () => ({ useTripSelection: () => ({ trips: [{ tripId: 't1', name: '沖繩' }], status: 'ready', activeTripId: 't1' }) }));
vi.mock('../../src/hooks/useTripExpenseSettings', () => ({ useTripExpenseSettings: () => ({ draft: null, reload: async () => {} }) }));
vi.mock('../../src/lib/expense/currencyCatalog', () => ({ useCurrencyCatalog: () => [] }));
vi.mock('../../src/lib/offline', () => ({ getConflictInbox: () => ({ subscribe: () => () => {}, getSnapshot: () => INBOX, resolve: async () => {} }) }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));
vi.mock('../../src/components/shell/AccountCircle', () => ({ default: () => null }));
vi.mock('../../src/components/shell/TripTitleSwitcher', () => ({ default: () => null }));

const { default: ExpensePage } = await import('../../src/pages/ExpensePage');

const show = (next: LocalLedgerState) => act(() => { page.ledger = next; page.rerender(); });
function Where() { return <p data-testid="where">{useLocation().pathname}</p>; }

function open(ledger: LocalLedgerState, search = '') {
  page.ledger = ledger;
  render(
    <MemoryRouter initialEntries={[`/trip/t1/expense${search}`]}>
      <Routes>
        <Route path="/trip/:tripId/expense" element={<ExpensePage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => { page.ledger = null; });

describe('分帳頁載入前後的同步衝突入口 (#1949)', () => {
  it('按著「檢視」時帳本載入完：還是同一個按鈕，放開後進入衝突頁', () => {
    open(LOADING);
    const button = screen.getByRole('button', { name: '檢視' });
    fireEvent.pointerDown(button);
    show(READY);
    expect(screen.getByTestId('expense-empty')).toBeTruthy();
    expect(button.isConnected).toBe(true);
    expect(screen.getByRole('button', { name: '檢視' })).toBe(button);
    fireEvent.click(button);
    expect(screen.getByTestId('where')).toHaveTextContent('/trip/t1/expense/conflicts');
  });

  it('載入失敗、重試成功也是同一個按鈕', () => {
    open({ ...LOADING, status: 'error' });
    const button = screen.getByRole('button', { name: '檢視' });
    expect(screen.getByTestId('expense-ledger-error')).toBeTruthy();
    show(READY);
    expect(screen.queryByTestId('expense-ledger-error')).toBeNull();
    expect(button.isConnected).toBe(true);
  });

  it('帶著要打開的支出進來，載入完成前不說找不到', () => {
    open(LOADING, '?op=detail&sel=e1');
    expect(screen.queryByText(/找不到這筆支出/)).toBeNull();
    show(READY);
    expect(screen.getByText(/找不到這筆支出/)).toBeTruthy();
  });
});
