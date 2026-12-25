import type { Fields } from './fieldMerge';
import type { OfflineMethod } from './queueStore';

export type ConflictKind = 'stale' | 'deleteStale' | 'rejected';

export interface NewConflict {
  kind: ConflictKind;
  type: string;
  method: OfflineMethod;
  path: string;
  body?: unknown;
  args?: Record<string, unknown>;
  base?: Fields | null;
  theirs?: Fields | null;
  fields: string[];
  errorCode?: string;
  reason?: string;
}

export interface ConflictRecord extends NewConflict {
  id: number;
  accountId: string;
  createdAt: string;
}

export interface OfflineConflictStore {
  list(accountId: string): Promise<ConflictRecord[]>;
  add(accountId: string, conflict: NewConflict): Promise<ConflictRecord>;
  remove(accountId: string, id: number): Promise<void>;
  clear(accountId: string): Promise<void>;
}

export function createMemoryConflictStore(): OfflineConflictStore {
  let rows: ConflictRecord[] = [];
  let nextId = 1;
  return {
    async list(accountId) { return rows.filter((c) => c.accountId === accountId).map((c) => structuredClone(c)); },
    async add(accountId, conflict) {
      const row: ConflictRecord = { ...structuredClone(conflict), id: nextId++, accountId, createdAt: new Date().toISOString() };
      rows.push(row);
      return structuredClone(row);
    },
    async remove(accountId, id) { rows = rows.filter((c) => !(c.accountId === accountId && c.id === id)); },
    async clear(accountId) { rows = rows.filter((c) => c.accountId !== accountId); },
  };
}

const DB_NAME = 'tripline-offline-conflicts';
const STORE = 'conflicts';
const BY_ACCOUNT = 'accountId';

export function createIdbConflictStore(opts: { indexedDB?: IDBFactory } = {}): OfflineConflictStore {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    dbPromise ??= new Promise((resolve, reject) => {
      const factory = opts.indexedDB ?? globalThis.indexedDB;
      if (!factory) { reject(new Error('IndexedDB 不可用')); return; }
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }).createIndex(BY_ACCOUNT, BY_ACCOUNT);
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
      const tx = db.transaction([STORE], mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };

  return {
    async list(accountId) {
      const rows = await run('readonly', (store) => store.index(BY_ACCOUNT).getAll(accountId));
      return ((rows ?? []) as ConflictRecord[]).sort((a, b) => a.id - b.id);
    },
    async add(accountId, conflict) {
      const row = { ...conflict, accountId, createdAt: new Date().toISOString() };
      const id = await run('readwrite', (store) => store.add(row));
      return { ...row, id: id as number };
    },
    async remove(accountId, id) {
      await run('readwrite', (store) => {
        const req = store.get(id);
        req.onsuccess = () => { if ((req.result as ConflictRecord | undefined)?.accountId === accountId) store.delete(id); };
      });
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
  };
}
