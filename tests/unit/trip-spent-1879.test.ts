import { describe, expect, it } from 'vitest';
import { tripSpentText } from '../../src/hooks/useTripSpent';
import type { ExpenseLedger, LedgerExpense } from '../../src/lib/expense/types';

const ME = '11111111-1111-4111-8111-111111111111';
const CURRENCIES = [
  { code: 'TWD', decimals: 0, countries: ['TW'] },
  { code: 'JPY', decimals: 0, countries: ['JP'] },
  { code: 'KRW', decimals: 0, countries: ['KR'] },
];
const stamp = { createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 1, createdAt: '2027-03-01T00:00:00.000Z', updatedAt: '2027-03-01T00:00:00.000Z' };
const expense = (id: string, currency: string, amount: number): LedgerExpense => ({
  id, currency, amount, payerId: ME, splitMethod: 'equal', splits: [{ memberId: ME }],
  title: null, date: '2027-03-01', category: null, note: null, ...stamp,
});
const ledgerOf = (expenses: LedgerExpense[]): ExpenseLedger => ({
  tripId: 'trip-a',
  settings: { tripId: 'trip-a', homeCurrency: 'TWD', travelCurrencies: ['JPY', 'KRW'], settlementCurrency: null, rates: {}, version: 1, updatedAt: null },
  members: [{ id: ME, name: '我', userId: 'u1', defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 1 }],
  expenses,
  repayments: [],
  myMemberId: ME,
  canWrite: true,
});

describe('行程 hero 的已記帳', () => {
  it('只有一個幣別：顯示該幣別合計', () => {
    expect(tripSpentText(ledgerOf([expense('e1', 'JPY', 3000), expense('e2', 'JPY', 1200)]), CURRENCIES)).toBe('¥4,200');
  });

  it('多個幣別：顯示第一個幣別的合計，後面加「等」（與 App 一致）', () => {
    expect(tripSpentText(ledgerOf([expense('e1', 'TWD', 600), expense('e2', 'JPY', 3000)]), CURRENCIES)).toBe('¥3,000 等');
    expect(tripSpentText(ledgerOf([expense('e1', 'TWD', 600), expense('e2', 'JPY', 3000), expense('e3', 'KRW', 5000)]), CURRENCIES)).toBe('¥3,000 等');
  });

  it('還沒有支出：顯示 0 元本國幣', () => {
    expect(tripSpentText(ledgerOf([]), CURRENCIES)).toBe('NT$0');
  });
});
