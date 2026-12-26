import { ApiError } from '../errors';
import type { OfflineOpSpec, OfflineQueue } from './queueEngine';
import type { QueuedOp } from './queueStore';

export interface ReadCacheStore {
  get(accountId: string, key: string): Promise<unknown>;
  put(accountId: string, key: string, value: unknown): Promise<void>;
  clear(accountId: string): Promise<void>;
  clearAll(): Promise<void>;
}

export function isNetworkFailure(error: unknown): boolean {
  if (error instanceof ApiError) return error.status === 0 && error.code !== 'NET_ABORTED';
  return error instanceof TypeError;
}

export function createMemoryReadCacheStore(): ReadCacheStore {
  const rows = new Map<string, Map<string, unknown>>();
  return {
    async get(accountId, key) { return structuredClone(rows.get(accountId)?.get(key)); },
    async put(accountId, key, value) {
      const account = rows.get(accountId) ?? new Map<string, unknown>();
      account.set(key, structuredClone(value));
      rows.set(accountId, account);
    },
    async clear(accountId) { rows.delete(accountId); },
    async clearAll() { rows.clear(); },
  };
}

const DB_NAME = 'tripline-read-cache';
const ENTRIES = 'entries';
const BY_ACCOUNT = 'accountId';

interface CacheRow { id: string; accountId: string; key: string; value: unknown }

export function createIdbReadCacheStore(opts: { indexedDB?: IDBFactory } = {}): ReadCacheStore {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    dbPromise ??= new Promise((resolve, reject) => {
      const factory = opts.indexedDB ?? globalThis.indexedDB;
      if (!factory) { reject(new Error('IndexedDB 不可用')); return; }
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(ENTRIES, { keyPath: 'id' });
        store.createIndex(BY_ACCOUNT, BY_ACCOUNT);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  };

  const run = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([ENTRIES], mode);
      const req = fn(tx.objectStore(ENTRIES));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };

  const rowId = (accountId: string, key: string) => JSON.stringify([accountId, key]);

  return {
    async get(accountId, key) {
      const row = (await run('readonly', (store) => store.get(rowId(accountId, key)))) as CacheRow | undefined;
      return row?.value;
    },
    async put(accountId, key, value) {
      const row: CacheRow = { id: rowId(accountId, key), accountId, key, value };
      await run('readwrite', (store) => store.put(row));
    },
    async clear(accountId) {
      await run('readwrite', (store) => {
        const req = store.index(BY_ACCOUNT).openCursor(accountId);
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          cursor.delete();
          cursor.continue();
        };
      });
    },
    async clearAll() {
      await run('readwrite', (store) => store.clear());
    },
  };
}

type CacheQueue = Pick<OfflineQueue, 'getSnapshot' | 'listPending'>;

export function createReadCache({ store, queue, ops }: { store: ReadCacheStore; queue: CacheQueue; ops: readonly OfflineOpSpec[] }) {
  const specs = new Map(ops.map((spec) => [spec.type, spec]));

  const applyPending = async (key: string, data: unknown): Promise<unknown> => {
    let pending: QueuedOp[];
    try {
      pending = await queue.listPending();
    } catch {
      return data;
    }
    let result = data;
    for (const op of pending) {
      const spec = specs.get(op.type);
      if (spec?.patch && spec.cacheKeys?.(op).includes(key)) result = spec.patch(result, op, key);
    }
    return result;
  };

  const safeGet = async (accountId: string, key: string): Promise<unknown> => {
    try {
      return await store.get(accountId, key);
    } catch {
      return undefined;
    }
  };

  const isSignedInAs = (accountId: string | null) => queue.getSnapshot().accountId === accountId;

  const updateFor = (accountId: string | null) => async (key: string, fn: (cached: unknown) => unknown): Promise<void> => {
    if (!accountId || !isSignedInAs(accountId)) return;
    const cached = await safeGet(accountId, key);
    if (cached === undefined || !isSignedInAs(accountId)) return;
    await store.put(accountId, key, fn(cached)).catch(() => undefined);
  };

  type Load<T> = (cache: { update: ReturnType<typeof updateFor> }) => Promise<T>;

  const read = async <T>(key: string, load: Load<T>): Promise<T> => {
    const accountId = queue.getSnapshot().accountId;
    const isSwitched = () => !!accountId && !!queue.getSnapshot().accountId && !isSignedInAs(accountId);
    let data: T;
    try {
      data = await load({ update: updateFor(accountId) });
      if (accountId && isSignedInAs(accountId)) await store.put(accountId, key, data).catch(() => undefined);
    } catch (error) {
      const cached = accountId && isNetworkFailure(error) && isSignedInAs(accountId) ? await safeGet(accountId, key) : undefined;
      if (isSwitched()) return read(key, load);
      if (cached === undefined || !isSignedInAs(accountId)) throw error;
      data = cached as T;
    }
    return isSwitched() ? read(key, load) : ((await applyPending(key, data)) as T);
  };

  return {
    read,
    async peek<T>(key: string): Promise<T | undefined> {
      const accountId = queue.getSnapshot().accountId;
      if (!accountId) return undefined;
      const cached = await safeGet(accountId, key);
      return cached === undefined || !isSignedInAs(accountId) ? undefined : ((await applyPending(key, cached)) as T);
    },
    update: (key: string, fn: (cached: unknown) => unknown) => updateFor(queue.getSnapshot().accountId)(key, fn),
    clear: (accountId: string) => store.clear(accountId),
    clearAll: () => store.clearAll(),
  };
}

export type ReadCache = ReturnType<typeof createReadCache>;
