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

  describe('讀到一半帳號變了', () => {
    const pendingOf = (item: string) => ({ type: 'list.append', method: 'POST' as const, path: '/api/lists/a', args: { list: 'a', item } });
    const change = {
      換成另一個帳號: async (queue: Awaited<ReturnType<typeof setup>>['queue']) => {
        await queue.setAccount('u2');
        await queue.enqueue(pendingOf('u2 待送'));
      },
      登出: (queue: Awaited<ReturnType<typeof setup>>['queue']) => queue.logout(),
    };

    it.each(Object.keys(change) as (keyof typeof change)[])('%s：不寫回上一個帳號的快取', async (what) => {
      const { queue, store, cache } = await setup('u1');
      let reads = 0;
      const shown = await cache.read('/api/lists/a', async ({ update }) => {
        if (++reads > 1) return ['u2 的內容'];
        await change[what](queue);
        await store.put('u1', '/api/lists/all', ['別的分頁存的']);
        await update('/api/lists/all', () => ['u1 的內容']);
        return ['u1 的內容'];
      });
      expect(shown).toEqual(what === '登出' ? ['u1 的內容'] : ['u2 的內容', 'u2 待送']);
      expect(await store.get('u1', '/api/lists/all')).toEqual(['別的分頁存的']);
      expect(await store.get('u1', '/api/lists/a')).toBeUndefined();
      expect(await store.get('u2', '/api/lists/a')).toEqual(what === '登出' ? undefined : ['u2 的內容']);
    });

    it.each(Object.keys(change) as (keyof typeof change)[])('%s，接著斷線：不拿上一個帳號的快取來顯示', async (what) => {
      const { queue, store, cache } = await setup('u1');
      await store.put('u1', '/api/lists/a', ['u1 的內容']);
      let changed = false;
      await expect(cache.read('/api/lists/a', async () => {
        if (!changed) await change[what](queue);
        changed = true;
        return offline();
      })).rejects.toMatchObject({ code: 'NET_OFFLINE' });
    });

    it('只讀快取、改寫快取的途中也一樣', async () => {
      const { queue, store, cache } = await setup('u1');
      await store.put('u1', '/api/lists/a', ['u1 的內容']);
      const get = store.get.bind(store);
      store.get = async (...args) => {
        const found = await get(...args);
        await queue.setAccount('u2');
        return found;
      };
      expect(await cache.peek('/api/lists/a')).toBeUndefined();
      await queue.setAccount('u1');
      await cache.update('/api/lists/a', () => ['改寫']);
      expect(await get('u1', '/api/lists/a')).toEqual(['u1 的內容']);
    });

    it('剛開啟、讀取途中才確認帳號：照常顯示，並疊上待送的內容', async () => {
      const { queue, store, cache } = await setup(null);
      expect(await cache.read('/api/lists/a', async () => {
        await queue.setAccount('u1');
        await queue.enqueue(pendingOf('待送'));
        return ['x'];
      })).toEqual(['x', '待送']);
      expect(await store.get('u1', '/api/lists/a')).toBeUndefined();
    });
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
