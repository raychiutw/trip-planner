import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { createOfflineQueue, type OfflineOpSpec } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import { createIdbReadCacheStore, createMemoryReadCacheStore, createReadCache, type ReadCacheStore } from '../../src/lib/offline/readCache';

const offline = () => Promise.reject(new ApiError('NET_OFFLINE', 0));

const APPEND: OfflineOpSpec = {
  type: 'list.append',
  cacheKeys: (op) => [`/api/lists/${String(op.args?.list)}`],
  patch: (cached, op) => [...(cached as unknown[]), op.args?.item],
};

async function setup(accountId: string | null = 'u1') {
  const queue = createOfflineQueue({ send: async () => ({}), store: createMemoryQueueStore(), ops: [APPEND] });
  if (accountId) await queue.setAccount(accountId);
  const store = createMemoryReadCacheStore();
  const cache = createReadCache({ store, queue, ops: [APPEND] });
  return { queue, store, cache };
}

describe('讀取快取', () => {
  it('線上讀到的資料會存起來，離線時改用存下的資料', async () => {
    const { cache } = await setup();
    expect(await cache.read('/api/lists/a', async () => ['x'])).toEqual(['x']);

    expect(await cache.read('/api/lists/a', offline)).toEqual(['x']);
  });

  it('離線又沒有快取時丟出原本的錯誤', async () => {
    const { cache } = await setup();
    await expect(cache.read('/api/lists/a', offline)).rejects.toMatchObject({ code: 'NET_OFFLINE' });
  });

  it.each([
    ['伺服器回 404', new ApiError('DATA_NOT_FOUND', 404)],
    ['呼叫端取消', new ApiError('NET_ABORTED', 0)],
  ])('%s 不退回快取', async (_label, error) => {
    const { cache } = await setup();
    await cache.read('/api/lists/a', async () => ['x']);
    await expect(cache.read('/api/lists/a', () => Promise.reject(error))).rejects.toBe(error);
  });

  it('依帳號分開：換帳號讀不到上一位的快取', async () => {
    const { queue, cache } = await setup('u1');
    await cache.read('/api/lists/a', async () => ['secret']);
    await queue.setAccount('u2');

    await expect(cache.read('/api/lists/a', offline)).rejects.toMatchObject({ code: 'NET_OFFLINE' });
  });

  it('沒有確認的帳號時不存快取', async () => {
    const { queue, cache } = await setup(null);
    await cache.read('/api/lists/a', async () => ['x']);
    await queue.setAccount('u1');

    await expect(cache.read('/api/lists/a', offline)).rejects.toMatchObject({ code: 'NET_OFFLINE' });
  });

  it('尚未送出的操作疊在快取與新抓的資料上，存下的仍是伺服器原樣', async () => {
    const { queue, store, cache } = await setup();
    await cache.read('/api/lists/a', async () => ['x']);
    await queue.enqueue({ type: 'list.append', method: 'POST', path: '/api/lists/a', args: { list: 'a', item: 'y' } });
    await queue.enqueue({ type: 'list.append', method: 'POST', path: '/api/lists/b', args: { list: 'b', item: 'z' } });

    expect(await cache.read('/api/lists/a', offline)).toEqual(['x', 'y']);
    expect(await cache.read('/api/lists/a', async () => ['x', 'w'])).toEqual(['x', 'w', 'y']);
    expect(await store.get('u1', '/api/lists/a')).toEqual(['x', 'w']);
  });

  it('改寫已存的快取：沒有快取或沒有帳號時不動', async () => {
    const { cache, store } = await setup();
    await cache.update('/api/lists/a', (cur) => [...(cur as string[]), 'nope']);
    expect(await store.get('u1', '/api/lists/a')).toBeUndefined();

    await cache.read('/api/lists/a', async () => ['x']);
    await cache.update('/api/lists/a', (cur) => [...(cur as string[]), 'y']);
    expect(await cache.read('/api/lists/a', offline)).toEqual(['x', 'y']);
  });

  it('只讀快取：有就回傳（含尚未送出的操作），沒有回 undefined', async () => {
    const { queue, cache } = await setup();
    expect(await cache.peek('/api/lists/a')).toBeUndefined();
    await cache.read('/api/lists/a', async () => ['x']);
    await queue.enqueue({ type: 'list.append', method: 'POST', path: '/api/lists/a', args: { list: 'a', item: 'y' } });

    expect(await cache.peek('/api/lists/a')).toEqual(['x', 'y']);
  });
});

const adapters: [string, () => ReadCacheStore][] = [
  ['記憶體', () => createMemoryReadCacheStore()],
  ['IndexedDB', () => createIdbReadCacheStore({ indexedDB: new IDBFactory() })],
];

describe.each(adapters)('讀取快取儲存（%s）', (_name, make) => {
  it('依帳號存取，清除只清該帳號', async () => {
    const store = make();
    await store.put('u1', '/k', { a: 1 });
    await store.put('u2', '/k', { b: 2 });

    expect(await store.get('u1', '/k')).toEqual({ a: 1 });
    expect(await store.get('u1', '/missing')).toBeUndefined();

    await store.clear('u1');
    expect(await store.get('u1', '/k')).toBeUndefined();
    expect(await store.get('u2', '/k')).toEqual({ b: 2 });

    await store.clearAll();
    expect(await store.get('u2', '/k')).toBeUndefined();
  });
});
