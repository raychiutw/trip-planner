import { describe, expect, it } from 'vitest';
import { evaluateDraft, newExpenseDraft, draftFromExpense, expenseBody } from '../../src/lib/expense/expenseDraft';
import type { ExpenseLedger } from '../../src/lib/expense/types';
import type { Currency } from '../../src/lib/splitCore';

const CURRENCIES: Currency[] = [
  { code: 'TWD', decimals: 0, countries: ['TW'] },
  { code: 'JPY', decimals: 0, countries: ['JP'] },
  { code: 'USD', decimals: 2, countries: ['US'] },
];

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const ID = '11111111-1111-4111-8111-111111111111';

function ledger(over: Partial<ExpenseLedger> = {}): ExpenseLedger {
  return {
    tripId: 't1',
    settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY', 'USD'], settlementCurrency: null, rates: {}, version: 1, updatedAt: null },
    members: [
      { id: A, name: '阿明', userId: 'u1', defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 0 },
      { id: B, name: '小美', userId: 'u2', defaultIncluded: true, defaultShares: 2, sortOrder: 1, version: 1 },
      { id: C, name: '小宇', userId: null, defaultIncluded: false, defaultShares: 1, sortOrder: 2, version: 1 },
    ],
    expenses: [],
    myMemberId: B,
    canWrite: true,
    ...over,
  };
}

describe('新支出的預設值', () => {
  it('付款人是自己對應的成員，幣別是旅行幣別排第一的那種，參與者依成員的預設包含', () => {
    const d = newExpenseDraft(ledger(), ID, '2027-03-12');
    expect(d.payerId).toBe(B);
    expect(d.currency).toBe('JPY');
    expect(d.splitMethod).toBe('equal');
    expect(d.date).toBe('2027-03-12');
    expect(d.rows.map((r) => [r.memberId, r.included])).toEqual([[A, true], [B, true], [C, false]]);
  });

  it('沒有旅行幣別時預設本國幣別；自己沒有對應成員時付款人是第一位成員', () => {
    const d = newExpenseDraft(ledger({ myMemberId: null, settings: { ...ledger().settings, travelCurrencies: [] } }), ID, '2027-03-12');
    expect(d.currency).toBe('TWD');
    expect(d.payerId).toBe(A);
  });

  it('份數預設帶成員的預設份數', () => {
    const d = newExpenseDraft(ledger(), ID, '2027-03-12');
    expect(d.rows.map((r) => r.shares)).toEqual(['1', '2', '1']);
  });
});

describe('即時預覽與驗證', () => {
  it('均分：每位參與者的金額由分帳核心算出，總和等於金額', () => {
    const d = { ...newExpenseDraft(ledger(), ID, '2027-03-12'), amount: '1000' };
    const r = evaluateDraft(d, ledger(), CURRENCIES);
    expect(r.error).toBeNull();
    const amounts = r.preview.filter((p) => p.amount !== null).map((p) => p.amount!);
    expect(amounts.sort()).toEqual([500, 500]);
    expect(r.preview.find((p) => p.memberId === C)?.amount).toBeNull();
  });

  it('金額依幣別最小單位限制：日圓不能有小數，美元最多兩位', () => {
    const base = newExpenseDraft(ledger(), ID, '2027-03-12');
    expect(evaluateDraft({ ...base, amount: '12.5' }, ledger(), CURRENCIES).error).toBe('AMOUNT_FORMAT');
    const usd = evaluateDraft({ ...base, currency: 'USD', amount: '12.50' }, ledger(), CURRENCIES);
    expect(usd.error).toBeNull();
    expect(usd.expense?.amount).toBe(1250);
    expect(evaluateDraft({ ...base, currency: 'USD', amount: '12.505' }, ledger(), CURRENCIES).error).toBe('AMOUNT_FORMAT');
  });

  it('指定金額：加總不符時回報還差多少（正數是還沒分完）', () => {
    const base = { ...newExpenseDraft(ledger(), ID, '2027-03-12'), amount: '1000', splitMethod: 'exact' as const };
    const d = { ...base, rows: base.rows.map((r) => (r.memberId === A ? { ...r, exact: '300' } : r.memberId === B ? { ...r, exact: '500' } : r)) };
    const r = evaluateDraft(d, ledger(), CURRENCIES);
    expect(r.error).toBe('SPLIT_SUM_MISMATCH');
    expect(r.remaining).toBe(200);
    const fixed = { ...d, rows: d.rows.map((x) => (x.memberId === B ? { ...x, exact: '700' } : x)) };
    expect(evaluateDraft(fixed, ledger(), CURRENCIES).error).toBeNull();
    expect(evaluateDraft(fixed, ledger(), CURRENCIES).remaining).toBe(0);
  });

  it('比例：輸入百分比（最多兩位小數），存成萬分比，加總要 100%', () => {
    const base = { ...newExpenseDraft(ledger(), ID, '2027-03-12'), amount: '1000', splitMethod: 'percent' as const };
    const d = { ...base, rows: base.rows.map((r) => (r.memberId === A ? { ...r, percent: '33.33' } : r.memberId === B ? { ...r, percent: '66.67' } : r)) };
    const r = evaluateDraft(d, ledger(), CURRENCIES);
    expect(r.error).toBeNull();
    expect(r.expense?.splits).toEqual([{ memberId: A, value: 3333 }, { memberId: B, value: 6667 }]);
    const short = { ...d, rows: d.rows.map((x) => (x.memberId === B ? { ...x, percent: '60' } : x)) };
    expect(evaluateDraft(short, ledger(), CURRENCIES).remaining).toBe(667);
  });

  it('份數：依份數分攤', () => {
    const base = { ...newExpenseDraft(ledger(), ID, '2027-03-12'), amount: '900', splitMethod: 'shares' as const };
    const r = evaluateDraft(base, ledger(), CURRENCIES);
    expect(r.error).toBeNull();
    expect(r.preview.find((p) => p.memberId === A)?.amount).toBe(300);
    expect(r.preview.find((p) => p.memberId === B)?.amount).toBe(600);
  });

  it('沒有任何參與者時不能送出', () => {
    const base = { ...newExpenseDraft(ledger(), ID, '2027-03-12'), amount: '900' };
    const d = { ...base, rows: base.rows.map((r) => ({ ...r, included: false })) };
    expect(evaluateDraft(d, ledger(), CURRENCIES).error).toBe('SPLIT_EMPTY');
  });

  it('幣別不在這趟行程的幣別裡時，分帳核心擋下', () => {
    const base = { ...newExpenseDraft(ledger(), ID, '2027-03-12'), amount: '900', currency: 'USD' };
    const l = ledger({ settings: { ...ledger().settings, travelCurrencies: ['JPY'] } });
    expect(evaluateDraft(base, l, CURRENCIES).error).toBe('CURRENCY_NOT_ALLOWED');
  });
});

describe('編輯既有支出', () => {
  it('從支出還原草稿，再組回相同的寫入內容', () => {
    const l = ledger();
    const expense = {
      id: ID, currency: 'USD', amount: 1250, payerId: A, splitMethod: 'exact' as const,
      splits: [{ memberId: A, value: 250 }, { memberId: C, value: 1000 }],
      title: '計程車', date: '2027-03-13', category: 'transport', note: null,
      createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 3, createdAt: 'x', updatedAt: 'x',
    };
    const d = draftFromExpense(expense, l, CURRENCIES);
    expect(d.amount).toBe('12.50');
    expect(d.rows.find((r) => r.memberId === C)).toMatchObject({ included: true, exact: '10.00' });
    expect(d.rows.find((r) => r.memberId === B)?.included).toBe(false);
    const r = evaluateDraft(d, l, CURRENCIES);
    expect(expenseBody(d, r.expense!)).toEqual({
      currency: 'USD', amount: 1250, payerId: A, splitMethod: 'exact',
      splits: [{ memberId: A, value: 250 }, { memberId: C, value: 1000 }],
      title: '計程車', date: '2027-03-13', category: 'transport', note: null,
    });
  });
});
