import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createIdbLedgerStore, createMemoryLedgerStore, type LedgerSnapshotStore } from '../../src/lib/expense/ledgerStore';
import type { ExpenseLedger } from '../../src/lib/expense/types';

const ledger = (tripId: string, title = 'x'): ExpenseLedger => ({
  tripId,
  settings: { tripId, homeCurrency: 'TWD', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 0, updatedAt: null },
  members: [{ id: 'm1', name: title, userId: null, defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 1 }],
  expenses: [],
  myMemberId: null,
  canWrite: true,
});

const adapters: [string, () => LedgerSnapshotStore][] = [
  ['記憶體', () => createMemoryLedgerStore()],
  ['IndexedDB', () => createIdbLedgerStore({ indexedDB: new IDBFactory() })],
];

describe.each(adapters)('本機帳本快照（%s）', (_name, make) => {
  it('依帳號與行程分開存取，覆寫同一趟', async () => {
    const store = make();
    await store.put('u1', ledger('t1', 'a'));
    await store.put('u1', ledger('t1', 'b'));
    await store.put('u2', ledger('t1', 'c'));

    expect((await store.get('u1', 't1'))?.members[0]!.name).toBe('b');
    expect((await store.get('u2', 't1'))?.members[0]!.name).toBe('c');
    expect(await store.get('u1', 't2')).toBeNull();
  });

  it('移除單趟；清除全部', async () => {
    const store = make();
    await store.put('u1', ledger('t1'));
    await store.put('u1', ledger('t2'));
    await store.put('u2', ledger('t1'));

    await store.remove('u1', 't1');
    expect(await store.get('u1', 't1')).toBeNull();
    expect(await store.get('u1', 't2')).not.toBeNull();

    await store.clearAll();
    expect(await store.get('u1', 't2')).toBeNull();
    expect(await store.get('u2', 't1')).toBeNull();
  });
});
