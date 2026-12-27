import type { Fields } from './fieldMerge';
import type { EnteredAt, NewQueuedOp, OfflineMethod, SeenVersions } from './queueStore';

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
  undone?: NewQueuedOp;
  entered?: EnteredAt;
  seenVersions?: SeenVersions;
  typedOn?: SeenVersions;
  unseen?: string[];
  earlier?: string[];
}

export interface ConflictRecord extends NewConflict {
  id: number;
  accountId: string;
  createdAt: string;
}

export interface ConflictChange {
  add?: NewConflict;
  put?: ConflictRecord;
  remove?: readonly number[];
}

export interface OfflineConflictStore {
  list(accountId: string): Promise<ConflictRecord[]>;
  add(accountId: string, conflict: NewConflict): Promise<ConflictRecord>;
  remove(accountId: string, id: number): Promise<void>;
  apply(accountId: string, change: ConflictChange): Promise<ConflictRecord | null>;
  clear(accountId: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}

function createListeners() {
  const listeners = new Set<() => void>();
  return {
    notify() { for (const listener of listeners) listener(); },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export function createMemoryConflictStore(): OfflineConflictStore {
  let rows: ConflictRecord[] = [];
  let nextId = 1;
  const { notify, subscribe } = createListeners();
  const insert = (accountId: string, conflict: NewConflict) => {
    const row: ConflictRecord = { ...structuredClone(conflict), id: nextId++, accountId, createdAt: new Date().toISOString() };
    rows.push(row);
    return structuredClone(row);
  };
  return {
    subscribe,
    async list(accountId) { return rows.filter((c) => c.accountId === accountId).map((c) => structuredClone(c)); },
    async add(accountId, conflict) {
      const row = insert(accountId, conflict);
      notify();
      return row;
    },
    async remove(accountId, id) {
      rows = rows.filter((c) => !(c.accountId === accountId && c.id === id));
      notify();
    },
    async apply(accountId, { add, put, remove = [] }) {
      rows = rows.filter((c) => !(c.accountId === accountId && remove.includes(c.id)))
        .map((c) => (put && c.accountId === accountId && c.id === put.id ? structuredClone(put) : c));
      const row = add ? insert(accountId, add) : null;
      notify();
      return row;
    },
    async clear(accountId) {
      rows = rows.filter((c) => c.accountId !== accountId);
      notify();
    },
  };
}

const DB_NAME = 'tripline-offline-conflicts';
const STORE = 'conflicts';
const BY_ACCOUNT = 'accountId';

export function createIdbConflictStore(opts: { indexedDB?: IDBFactory } = {}): OfflineConflictStore {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const { notify, subscribe } = createListeners();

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

  const ifOwned = (store: IDBObjectStore, accountId: string, id: number, act: () => void) => {
    const req = store.get(id);
    req.onsuccess = () => { if ((req.result as ConflictRecord | undefined)?.accountId === accountId) act(); };
  };

  return {
    subscribe,
    async list(accountId) {
      const rows = await run('readonly', (store) => store.index(BY_ACCOUNT).getAll(accountId));
      return ((rows ?? []) as ConflictRecord[]).sort((a, b) => a.id - b.id);
    },
    async add(accountId, conflict) {
      const row = { ...conflict, accountId, createdAt: new Date().toISOString() };
      const id = await run('readwrite', (store) => store.add(row));
      notify();
      return { ...row, id: id as number };
    },
    async remove(accountId, id) {
      await run('readwrite', (store) => ifOwned(store, accountId, id, () => store.delete(id)));
      notify();
    },
    async apply(accountId, { add, put, remove = [] }) {
      const row = add && { ...add, accountId, createdAt: new Date().toISOString() };
      const id = await run('readwrite', (store) => {
        if (put) ifOwned(store, accountId, put.id, () => store.put({ ...put, accountId }));
        for (const old of remove) ifOwned(store, accountId, old, () => store.delete(old));
        return row ? store.add(row) : undefined;
      });
      notify();
      return row ? { ...row, id: id as number } : null;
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
      notify();
    },
  };
}
