import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { logoutSession } from '../../src/lib/logout';
import { createIdbLedgerStore } from '../../src/lib/expense/ledgerStore';
import { APP_OFFLINE_OPS } from '../../src/lib/offline';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';

describe('本機帳本接上 app', () => {
  it('logoutSession 清掉所有本機帳本', async () => {
    const store = createIdbLedgerStore();
    await store.put('u1', {
      tripId: 't1',
      settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 0, updatedAt: null },
      members: [], expenses: [], myMemberId: null, canWrite: true,
    });

    await logoutSession();

    expect(await store.get('u1', 't1')).toBeNull();
  });

  it('app 的離線佇列註冊了全部分帳操作', () => {
    const types = APP_OFFLINE_OPS.map((op) => op.type);
    for (const op of EXPENSE_OFFLINE_OPS) expect(types).toContain(op.type);
  });
});
