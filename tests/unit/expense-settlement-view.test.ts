import { describe, expect, it } from 'vitest';
import { ledgerSettlement, mySpending, myPosition, totalSpend, transfersFor } from '../../src/lib/expense/settlementView';
import type { ExpenseLedger, LedgerExpense, LedgerRepayment } from '../../src/lib/expense/types';

const TRIP = 'trip-a';
const ME = '11111111-1111-4111-8111-111111111111';
const AMY = '22222222-2222-4222-8222-222222222222';
const CURRENCIES = [
  { code: 'TWD', decimals: 0, countries: ['TW'] },
  { code: 'JPY', decimals: 0, countries: ['JP'] },
];

const stamp = { createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 1, createdAt: '2027-03-01T00:00:00.000Z', updatedAt: '2027-03-01T00:00:00.000Z' };
const expense = (id: string, currency: string, amount: number, payerId: string): LedgerExpense => ({
  id, currency, amount, payerId, splitMethod: 'equal', splits: [{ memberId: ME }, { memberId: AMY }],
  title: null, date: '2027-03-01', category: null, note: null, ...stamp,
});
const repayment = (id: string, currency: string, amount: number, fromId: string, toId: string): LedgerRepayment => ({
  id, currency, amount, fromId, toId, date: '2027-03-02', note: null, ...stamp,
});

const ledgerOf = (overrides: Partial<ExpenseLedger> = {}, settings: Partial<ExpenseLedger['settings']> = {}): ExpenseLedger => ({
  tripId: TRIP,
  settings: { tripId: TRIP, homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: null, rates: {}, version: 1, updatedAt: null, ...settings },
  members: [
    { id: ME, name: '我', userId: 'u1', defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 1 },
    { id: AMY, name: 'Amy', userId: null, defaultIncluded: true, defaultShares: 1, sortOrder: 1, version: 1 },
  ],
  expenses: [expense('e1', 'JPY', 3000, ME), expense('e2', 'TWD', 600, AMY)],
  repayments: [],
  myMemberId: ME,
  canWrite: true,
  ...overrides,
});

describe('分帳頁的結算', () => {
  it('各幣別分開：我的應收應付按幣別列出，跟我有關的轉帳依幣別建議', () => {
    const ledger = ledgerOf();
    const settlement = ledgerSettlement(ledger, CURRENCIES);

    expect(myPosition(ledger, settlement)).toEqual({ byCurrency: [{ currency: 'JPY', net: 1500 }, { currency: 'TWD', net: -300 }], combined: null });
    expect(transfersFor(settlement, ME)).toEqual([
      { currency: 'JPY', fromId: AMY, toId: ME, amount: 1500 },
      { currency: 'TWD', fromId: ME, toId: AMY, amount: 300 },
    ]);
  });

  it('記了日圓還款後，日圓已結清，台幣不受影響', () => {
    const ledger = ledgerOf({ repayments: [repayment('r1', 'JPY', 1500, AMY, ME)] });
    const settlement = ledgerSettlement(ledger, CURRENCIES);

    expect(settlement.byCurrency.map((c) => [c.currency, c.settled])).toEqual([['JPY', true], ['TWD', false]]);
    expect(transfersFor(settlement, ME)).toEqual([{ currency: 'TWD', fromId: ME, toId: AMY, amount: 300 }]);
  });

  it('用台幣還日圓的債：分開結算不互抵，兩個幣別都還有轉帳', () => {
    const ledger = ledgerOf({ repayments: [repayment('r1', 'TWD', 450, AMY, ME)] });
    const settlement = ledgerSettlement(ledger, CURRENCIES);

    expect(transfersFor(settlement, ME)).toEqual([
      { currency: 'JPY', fromId: AMY, toId: ME, amount: 1500 },
      { currency: 'TWD', fromId: ME, toId: AMY, amount: 750 },
    ]);
  });

  it('合併成台幣：照匯率換算後只剩一筆台幣轉帳，我的收支附合併約略值', () => {
    const ledger = ledgerOf({}, { settlementCurrency: 'TWD', rates: { JPY: '0.21' } });
    const settlement = ledgerSettlement(ledger, CURRENCIES);

    expect(settlement.combined?.transfers).toEqual([{ fromId: AMY, toId: ME, amount: 15 }]);
    expect(myPosition(ledger, settlement).combined).toEqual({ currency: 'TWD', net: 15 });
  });

  it('要合併但缺匯率：列出缺哪些幣別，沒有合併結果', () => {
    const settlement = ledgerSettlement(ledgerOf({}, { settlementCurrency: 'TWD' }), CURRENCIES);
    expect(settlement.missingRates).toEqual(['JPY']);
    expect(settlement.combined).toBeNull();
  });

  it('幣別清單還沒載入時，分開結算照算，合併結算先不算', () => {
    const settlement = ledgerSettlement(ledgerOf({}, { settlementCurrency: 'TWD', rates: { JPY: '0.21' } }), []);
    expect(settlement.byCurrency).toHaveLength(2);
    expect(settlement.combined).toBeNull();
  });

  it('不是帳本成員的 viewer：看這趟總花費與全部建議轉帳', () => {
    const ledger = ledgerOf({ myMemberId: null, canWrite: false });
    const settlement = ledgerSettlement(ledger, CURRENCIES);

    expect(totalSpend(ledger)).toEqual([{ currency: 'JPY', amount: 3000 }, { currency: 'TWD', amount: 600 }]);
    expect(transfersFor(settlement, null)).toHaveLength(2);
  });
});

describe('分帳 hero：我付了、我的份', () => {
  it('按幣別加總：我先墊的全額算「我付了」，每筆我分到的算「我的份」', () => {
    const ledger = ledgerOf({ expenses: [expense('e1', 'JPY', 3000, ME), expense('e2', 'TWD', 600, AMY), expense('e3', 'JPY', 1000, AMY)] });
    expect(mySpending(ledger)).toEqual([
      { currency: 'JPY', paid: 3000, share: 2000 },
      { currency: 'TWD', paid: 0, share: 300 },
    ]);
  });

  it('沒參與分攤、也沒付錢的幣別不列；不是成員回空陣列', () => {
    const solo = { ...expense('e4', 'TWD', 800, AMY), splits: [{ memberId: AMY }] };
    expect(mySpending(ledgerOf({ expenses: [expense('e1', 'JPY', 3000, ME), solo] }))).toEqual([{ currency: 'JPY', paid: 3000, share: 1500 }]);
    expect(mySpending(ledgerOf({ myMemberId: null }))).toEqual([]);
  });

  it('還款不算支出', () => {
    const ledger = ledgerOf({ expenses: [expense('e1', 'JPY', 3000, ME)], repayments: [repayment('r1', 'JPY', 1500, AMY, ME)] });
    expect(mySpending(ledger)).toEqual([{ currency: 'JPY', paid: 3000, share: 1500 }]);
  });
});
