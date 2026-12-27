import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createIdbQueueStore, createMemoryQueueStore, type OfflineQueueStore } from '../../src/lib/offline/queueStore';

const adapters: [string, () => OfflineQueueStore][] = [
  ['記憶體', () => createMemoryQueueStore()],
  ['IndexedDB', () => createIdbQueueStore({ indexedDB: new IDBFactory() })],
];

describe.each(adapters)('離線佇列儲存（%s）', (_name, make) => {
  it('依插入順序列出，只列該帳號的', async () => {
    const store = make();
    await store.append('u1', { type: 'a', method: 'POST', path: '/1', body: { n: 1 } });
    await store.append('u2', { type: 'a', method: 'POST', path: '/x' });
    await store.append('u1', { type: 'b', method: 'DELETE', path: '/2' });

    const ops = await store.list('u1');

    expect(ops.map((op) => [op.type, op.method, op.path, op.body])).toEqual([
      ['a', 'POST', '/1', { n: 1 }],
      ['b', 'DELETE', '/2', undefined],
    ]);
    expect(ops[0].seq).toBeLessThan(ops[1].seq);
    expect(ops.every((op) => op.accountId === 'u1' && typeof op.createdAt === 'string')).toBe(true);
  });

  it('移除單筆、清除單一帳號', async () => {
    const store = make();
    const first = await store.append('u1', { type: 'a', method: 'POST', path: '/1' });
    await store.append('u1', { type: 'a', method: 'POST', path: '/2' });
    await store.append('u2', { type: 'a', method: 'POST', path: '/x' });

    await store.remove('u1', first.seq);
    expect((await store.list('u1')).map((op) => op.path)).toEqual(['/2']);

    await store.clear('u1');
    expect(await store.list('u1')).toEqual([]);
    expect((await store.list('u2')).map((op) => op.path)).toEqual(['/x']);
  });

  it('改寫已排入的操作，保留順序與 seq；別的帳號改不到', async () => {
    const store = make();
    const first = await store.append('u1', { type: 'a', method: 'POST', path: '/1', tempId: -5, args: { rowId: -5 } });
    await store.append('u1', { type: 'b', method: 'PATCH', path: '/1/-5', body: { expectedVersion: 0 } });

    await store.replace('u1', { ...first, path: '/1/9', args: { rowId: 9 } });
    await store.replace('u2', { ...first, path: '/hijack' });

    const ops = await store.list('u1');
    expect(ops.map((op) => [op.seq, op.path, op.args, op.tempId])).toEqual([
      [first.seq, '/1/9', { rowId: 9 }, -5],
      [ops[1].seq, '/1/-5', undefined, undefined],
    ]);
  });

  it('一次改寫、新增、移除多筆；別的帳號的不受影響', async () => {
    const store = make();
    const first = await store.append('u1', { type: 'a', method: 'PATCH', path: '/1' });
    const second = await store.append('u1', { type: 'a', method: 'PATCH', path: '/1' });
    const other = await store.append('u2', { type: 'a', method: 'PATCH', path: '/x' });

    await store.apply('u1', { put: { ...second, path: '/2' }, append: { type: 'b', method: 'PATCH', path: '/3' }, remove: [first.seq, other.seq] });

    expect((await store.list('u1')).map((op) => op.path)).toEqual(['/2', '/3']);
    expect((await store.list('u2')).map((op) => op.path)).toEqual(['/x']);
  });

  it('記住目前的帳號', async () => {
    const store = make();
    expect(await store.getAccountId()).toBeNull();
    await store.setAccountId('u1');
    expect(await store.getAccountId()).toBe('u1');
    await store.setAccountId(null);
    expect(await store.getAccountId()).toBeNull();
  });

  it('記住自己存好的欄位：同一筆逐欄更新，別的帳號看不到，清除帳號時一起清掉', async () => {
    const store = make();
    await store.rememberSaved('u1', '/1', { amount: { value: 1200, version: 2 }, note: { value: '我', version: 2 } });
    await store.rememberSaved('u1', '/1', { amount: { value: 1300, version: 3 } });
    await store.rememberSaved('u1', '/2', { amount: { value: 5, version: 9 } });

    expect(await store.savedFields('u1', '/1')).toEqual({ amount: { value: 1300, version: 3 }, note: { value: '我', version: 2 } });
    expect(await store.savedFields('u2', '/1')).toEqual({});

    await store.rememberSaved('u1', '/2', null);
    expect(await store.savedFields('u1', '/2')).toEqual({});

    await store.setAccountId('u1');
    await store.clear('u1');
    expect(await store.savedFields('u1', '/1')).toEqual({});
    expect(await store.getAccountId()).toBe('u1');
  });
});

describe('IndexedDB 儲存跨實例保留', () => {
  it('同一個資料庫重新開啟後佇列與帳號都還在', async () => {
    const idb = new IDBFactory();
    const first = createIdbQueueStore({ indexedDB: idb });
    await first.setAccountId('u1');
    await first.append('u1', { type: 'a', method: 'PATCH', path: '/1', body: { v: 2 } });

    const second = createIdbQueueStore({ indexedDB: idb });

    expect(await second.getAccountId()).toBe('u1');
    expect((await second.list('u1')).map((op) => op.body)).toEqual([{ v: 2 }]);
  });
});
