import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { createLocalLedgerHub } from '../../src/lib/expense/localLedger';
import { createMemoryLedgerStore } from '../../src/lib/expense/ledgerStore';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import type { ExpenseLedger } from '../../src/lib/expense/types';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../src/types/api';

const TRIP = 'trip-a';
const ME = '11111111-1111-4111-8111-111111111111';
const E1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EXPENSE = {
  id: E1, currency: 'JPY', amount: 1000, payerId: ME, splitMethod: 'equal' as const, splits: [{ memberId: ME }], title: '晚餐', date: null, category: 'food' as const, note: null,
  createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 3, createdAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z',
};
const ledger: ExpenseLedger = {
  tripId: TRIP,
  settings: { tripId: TRIP, homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: null, rates: {}, version: 0, updatedAt: null },
  members: [{ id: ME, name: '我', userId: 'u1', defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 0 }],
  expenses: [EXPENSE],
  myMemberId: ME,
  canWrite: true,
};

describe('本機帳本送出的修改帶著入佇列當下那筆，供 409 三方合併', () => {
  it('離線修改後恢復連線撞到 STALE：只送自己改的欄位、換上新 version', async () => {
    let online = false;
    const theirs = { ...EXPENSE, category: 'transport', version: 4 };
    const calls: { method: string; path: string; body?: unknown }[] = [];
    const send: OfflineSend = async (method, path, body) => {
      if (!online) throw new ApiError('NET_OFFLINE' as ErrorCodeType, 0);
      calls.push({ method, path, body });
      if (calls.length === 1) throw new ApiError('STALE_ENTRY' as ErrorCodeType, 409, undefined, { error: { code: 'STALE_ENTRY', current: theirs } });
      return {};
    };
    const conflicts = createMemoryConflictStore();
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS, conflicts });
    await queue.setAccount('u1');
    const hub = createLocalLedgerHub({ store: createMemoryLedgerStore(), queue, fetchLedger: async () => ledger });
    const local = hub.open('u1', TRIP);
    await local.whenIdle();

    await local.submit({ type: 'expense.patch', id: E1, expectedVersion: 3, body: { title: '居酒屋' } });
    await local.whenIdle();
    online = true;
    await queue.flush();

    expect(calls.at(-1)).toEqual({ method: 'PATCH', path: `/api/trips/${TRIP}/expenses/${E1}`, body: { title: '居酒屋', expectedVersion: 4 } });
    expect(await conflicts.list('u1')).toEqual([]);
  });

  it('打開表單之後帳本已更新、改到同一欄：以打開時那筆比對，留下衝突而不是蓋掉', async () => {
    const theirs = { ...EXPENSE, title: '燒肉', version: 4 };
    const send: OfflineSend = async (_method, _path, body) => {
      if ((body as { expectedVersion: number }).expectedVersion !== 4) throw new ApiError('STALE_ENTRY' as ErrorCodeType, 409, undefined, { error: { code: 'STALE_ENTRY', current: theirs } });
      return {};
    };
    const conflicts = createMemoryConflictStore();
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS, conflicts });
    await queue.setAccount('u1');
    const hub = createLocalLedgerHub({ store: createMemoryLedgerStore(), queue, fetchLedger: async () => ({ ...ledger, expenses: [theirs] }) });
    const local = hub.open('u1', TRIP);
    await local.whenIdle();

    await local.submit({ type: 'expense.patch', id: E1, expectedVersion: 3, body: { title: '居酒屋' }, base: EXPENSE });
    await local.whenIdle();
    await queue.flush();

    expect(await conflicts.list('u1')).toMatchObject([{ kind: 'stale', fields: ['title'], body: { title: '居酒屋' }, theirs: { title: '燒肉' } }]);
  });
});
