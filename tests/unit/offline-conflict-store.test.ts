import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createIdbConflictStore, createMemoryConflictStore, type NewConflict, type OfflineConflictStore } from '../../src/lib/offline/conflictStore';

const adapters: [string, () => OfflineConflictStore][] = [
  ['記憶體', () => createMemoryConflictStore()],
  ['IndexedDB', () => createIdbConflictStore({ indexedDB: new IDBFactory() })],
];

function conflict(path: string, extra: Partial<NewConflict> = {}): NewConflict {
  return {
    kind: 'stale',
    type: 'expense.patch',
    method: 'PATCH',
    path,
    body: { title: 'mine', expectedVersion: 1 },
    base: { title: 'old', version: 1 },
    theirs: { title: 'theirs', version: 2 },
    fields: ['title'],
    ...extra,
  };
}

describe.each(adapters)('衝突待處理儲存（%s）', (_name, make) => {
  it('依加入順序列出，依帳號分開', async () => {
    const store = make();
    await store.add('u1', conflict('/api/trips/t1/expenses/a'));
    await store.add('u2', conflict('/api/trips/t1/expenses/x'));
    await store.add('u1', conflict('/api/trips/t1/expenses/b', { kind: 'rejected', errorCode: 'EXPENSE_INVALID', reason: 'CURRENCY_NOT_ALLOWED', fields: [] }));

    const list = await store.list('u1');

    expect(list.map((c) => [c.path, c.kind, c.errorCode, c.reason])).toEqual([
      ['/api/trips/t1/expenses/a', 'stale', undefined, undefined],
      ['/api/trips/t1/expenses/b', 'rejected', 'EXPENSE_INVALID', 'CURRENCY_NOT_ALLOWED'],
    ]);
    expect(list[0].id).toBeLessThan(list[1].id);
    expect(list.every((c) => c.accountId === 'u1' && typeof c.createdAt === 'string')).toBe(true);
  });

  it('移除單筆只動該帳號，清除只清該帳號', async () => {
    const store = make();
    const first = await store.add('u1', conflict('/1'));
    await store.add('u1', conflict('/2'));
    const other = await store.add('u2', conflict('/x'));

    await store.remove('u1', other.id);
    await store.remove('u1', first.id);
    expect((await store.list('u1')).map((c) => c.path)).toEqual(['/2']);

    await store.clear('u1');
    expect(await store.list('u1')).toEqual([]);
    expect((await store.list('u2')).map((c) => c.path)).toEqual(['/x']);
  });
});

describe('衝突待處理儲存（IndexedDB）', () => {
  it('重新開啟後還在', async () => {
    const idb = new IDBFactory();
    await createIdbConflictStore({ indexedDB: idb }).add('u1', conflict('/api/trips/t1/expenses/a'));

    const reopened = await createIdbConflictStore({ indexedDB: idb }).list('u1');

    expect(reopened.map((c) => [c.path, c.theirs])).toEqual([['/api/trips/t1/expenses/a', { title: 'theirs', version: 2 }]]);
  });
});
