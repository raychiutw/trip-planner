import { describe, expect, it } from 'vitest';
import { applyPendingOps, type PendingLedgerOp } from '../../src/lib/expense/applyPending';
import type { ExpenseLedger } from '../../src/lib/expense/types';

const TRIP = 'trip-a';
const ME = '11111111-1111-4111-8111-111111111111';
const AMY = '22222222-2222-4222-8222-222222222222';
const E1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const E2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const snapshot: ExpenseLedger = {
  tripId: TRIP,
  settings: { tripId: TRIP, homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: null, rates: {}, version: 1, updatedAt: null },
  members: [
    { id: ME, name: '我', userId: 'u1', defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 0 },
    { id: AMY, name: 'Amy', userId: null, defaultIncluded: true, defaultShares: 1, sortOrder: 1, version: 1 },
  ],
  expenses: [
    {
      id: E1, currency: 'JPY', amount: 3000, payerId: ME, splitMethod: 'equal', splits: [{ memberId: ME }, { memberId: AMY }],
      title: '拉麵', date: '2027-03-01', category: 'food', note: null,
      createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 2,
      createdAt: '2027-03-01T03:00:00.000Z', updatedAt: '2027-03-01T03:00:00.000Z',
    },
  ],
  repayments: [],
  myMemberId: ME,
  canWrite: true,
};

const op = (method: PendingLedgerOp['method'], path: string, body?: unknown, createdAt = '2027-03-02T00:00:00.000Z'): PendingLedgerOp =>
  ({ method, path, body, createdAt, accountId: 'u1' });

describe('套用未送出的分帳操作', () => {
  it('離線新增支出後再修改：出現一筆合併後的支出，依日期排序', () => {
    const ledger = applyPendingOps(snapshot, [
      op('PUT', `/api/trips/${TRIP}/expenses/${E2}`, { currency: 'TWD', amount: 500, payerId: AMY, splitMethod: 'equal', splits: [{ memberId: ME }], title: '咖啡', date: '2027-02-28' }),
      op('PATCH', `/api/trips/${TRIP}/expenses/${E2}`, { expectedVersion: 0, amount: 650, note: '含小費' }, '2027-03-02T00:01:00.000Z'),
    ]);

    expect(ledger.expenses.map((e) => e.id)).toEqual([E2, E1]);
    expect(ledger.expenses[0]).toMatchObject({
      id: E2, currency: 'TWD', amount: 650, payerId: AMY, title: '咖啡', date: '2027-02-28', category: null, note: '含小費',
      createdBy: 'u1', updatedBy: 'u1', createdByBot: null, version: 0, createdAt: '2027-03-02T00:00:00.000Z', updatedAt: '2027-03-02T00:01:00.000Z',
    });
    expect(ledger.expenses[0]).not.toHaveProperty('expectedVersion');
    expect(snapshot.expenses).toHaveLength(1);
  });

  it('離線新增後再刪除：帳本裡看不到這筆，也不留任何痕跡', () => {
    const ledger = applyPendingOps(snapshot, [
      op('PUT', `/api/trips/${TRIP}/expenses/${E2}`, { currency: 'TWD', amount: 500, payerId: AMY, splitMethod: 'equal', splits: [{ memberId: ME }] }),
      op('DELETE', `/api/trips/${TRIP}/expenses/${E2}?expectedVersion=0`),
    ]);
    expect(ledger.expenses.map((e) => e.id)).toEqual([E1]);
  });

  it('刪除伺服器上的支出：依 UUID 移除', () => {
    const ledger = applyPendingOps(snapshot, [op('DELETE', `/api/trips/${TRIP}/expenses/${E1}?expectedVersion=2`)]);
    expect(ledger.expenses).toEqual([]);
  });

  it('對已存在的 id 再 PUT 不覆蓋內容（與伺服器回傳目前那筆一致）', () => {
    const ledger = applyPendingOps(snapshot, [
      op('PUT', `/api/trips/${TRIP}/expenses/${E1}`, { currency: 'TWD', amount: 1, payerId: AMY, splitMethod: 'equal', splits: [{ memberId: AMY }] }),
    ]);
    expect(ledger.expenses).toEqual(snapshot.expenses);
  });

  it('修改自動帶入的成員、新增成員排在最後，名單依排序', () => {
    const NEW = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const ledger = applyPendingOps(snapshot, [
      op('PATCH', `/api/trips/${TRIP}/expense-members/${ME}`, { expectedVersion: 0, name: '小明' }),
      op('PUT', `/api/trips/${TRIP}/expense-members/${NEW}`, { name: 'Ben' }),
    ]);
    expect(ledger.members.map((m) => [m.name, m.sortOrder])).toEqual([['小明', 0], ['Amy', 1], ['Ben', 2]]);
    expect(ledger.members[2]).toEqual({ id: NEW, name: 'Ben', userId: null, defaultIncluded: true, defaultShares: 1, sortOrder: 2, version: 0 });
  });

  it('刪除成員依 UUID 移除；別的行程與不相關的操作不影響', () => {
    const ledger = applyPendingOps(snapshot, [
      op('DELETE', `/api/trips/${TRIP}/expense-members/${AMY}?expectedVersion=1`),
      op('DELETE', `/api/trips/other-trip/expenses/${E1}?expectedVersion=2`),
      op('POST', `/api/trips/${TRIP}/notes`, { text: 'x' }),
    ]);
    expect(ledger.members.map((m) => m.id)).toEqual([ME]);
    expect(ledger.expenses.map((e) => e.id)).toEqual([E1]);
  });

  it('離線記一筆還款：出現在還款清單，依日期排序；之後刪除就不見', () => {
    const R1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const R2 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const added = applyPendingOps(snapshot, [
      op('PUT', `/api/trips/${TRIP}/repayments/${R1}`, { currency: 'JPY', amount: 1500, fromId: AMY, toId: ME, date: '2027-03-05' }),
      op('PUT', `/api/trips/${TRIP}/repayments/${R2}`, { currency: 'TWD', amount: 300, fromId: AMY, toId: ME, date: '2027-03-04', note: '咖啡' }),
    ]);
    expect(added.repayments.map((r) => r.id)).toEqual([R2, R1]);
    expect(added.repayments[1]).toMatchObject({ id: R1, currency: 'JPY', amount: 1500, fromId: AMY, toId: ME, date: '2027-03-05', note: null, version: 0, createdBy: 'u1' });

    const removed = applyPendingOps(added, [op('DELETE', `/api/trips/${TRIP}/repayments/${R2}?expectedVersion=0`)]);
    expect(removed.repayments.map((r) => r.id)).toEqual([R1]);
  });
});
