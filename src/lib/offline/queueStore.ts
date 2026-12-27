export type OfflineMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type EnteredAt = Record<string, number>;
export type SeenVersions = Record<string, number>;

export interface NewQueuedOp {
  type: string;
  method: OfflineMethod;
  path: string;
  body?: unknown;
  args?: Record<string, unknown>;
  tempId?: number;
  base?: Record<string, unknown>;
  undone?: NewQueuedOp;
  entered?: EnteredAt;
  seenVersions?: SeenVersions;
  typedOn?: SeenVersions;
  unseen?: string[];
  overlaid?: string[];
  earlier?: string[];
}

export interface QueuedOp extends NewQueuedOp {
  seq: number;
  accountId: string;
  createdAt: string;
}

export interface QueueChange {
  put?: QueuedOp;
  append?: NewQueuedOp;
  remove?: readonly number[];
}

export type SavedFields = Record<string, { value: unknown; version: number }>;
type SavedRows = Record<string, SavedFields>;

const MAX_SAVED_ROWS = 200;

function withSavedRow(rows: SavedRows, path: string, fields: SavedFields | null): SavedRows {
  const { [path]: before, ...others } = rows;
  if (!fields) return others;
  return Object.fromEntries([...Object.entries(others).slice(1 - MAX_SAVED_ROWS), [path, { ...before, ...fields }]]);
}

export interface OfflineQueueStore {
  list(accountId: string): Promise<QueuedOp[]>;
  append(accountId: string, op: NewQueuedOp): Promise<QueuedOp>;
  replace(accountId: string, op: QueuedOp): Promise<void>;
  remove(accountId: string, seq: number): Promise<void>;
  apply(accountId: string, change: QueueChange): Promise<void>;
  savedFields(accountId: string, path: string): Promise<SavedFields>;
  rememberSaved(accountId: string, path: string, fields: SavedFields | null): Promise<void>;
  clear(accountId: string): Promise<void>;
  getAccountId(): Promise<string | null>;
  setAccountId(accountId: string | null): Promise<void>;
}

export function createMemoryQueueStore(): OfflineQueueStore {
  let ops: QueuedOp[] = [];
  let nextSeq = 1;
  let accountId: string | null = null;
  const saved = new Map<string, SavedRows>();
  const add = (id: string, op: NewQueuedOp): QueuedOp => {
    const queued: QueuedOp = { ...op, seq: nextSeq++, accountId: id, createdAt: new Date().toISOString() };
    ops.push(queued);
    return queued;
  };
  return {
    async list(id) { return ops.filter((op) => op.accountId === id).map((op) => ({ ...op })); },
    async append(id, op) {
      return { ...add(id, op) };
    },
    async replace(id, op) { ops = ops.map((cur) => (cur.accountId === id && cur.seq === op.seq ? { ...op, accountId: id } : cur)); },
    async remove(id, seq) { ops = ops.filter((op) => !(op.accountId === id && op.seq === seq)); },
    async apply(id, { put, append, remove = [] }) {
      ops = ops.filter((op) => !(op.accountId === id && remove.includes(op.seq)))
        .map((op) => (put && op.accountId === id && op.seq === put.seq ? { ...put, accountId: id } : op));
      if (append) add(id, append);
    },
    async savedFields(id, path) { return structuredClone(saved.get(id)?.[path] ?? {}); },
    async rememberSaved(id, path, fields) { saved.set(id, structuredClone(withSavedRow(saved.get(id) ?? {}, path, fields))); },
    async clear(id) {
      ops = ops.filter((op) => op.accountId !== id);
      saved.delete(id);
    },
    async getAccountId() { return accountId; },
    async setAccountId(id) { accountId = id; },
  };
}

const DB_NAME = 'tripline-offline-queue';
const OPS = 'ops';
const META = 'meta';
const KEY_ACCOUNT = 'accountId';
const savedKey = (accountId: string) => `saved:${accountId}`;

export function createIdbQueueStore(opts: { indexedDB?: IDBFactory } = {}): OfflineQueueStore {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    dbPromise ??= new Promise((resolve, reject) => {
      const factory = opts.indexedDB ?? globalThis.indexedDB;
      if (!factory) { reject(new Error('IndexedDB 不可用')); return; }
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const ops = req.result.createObjectStore(OPS, { keyPath: 'seq', autoIncrement: true });
        ops.createIndex(KEY_ACCOUNT, KEY_ACCOUNT);
        req.result.createObjectStore(META);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  };

  const run = async <T>(stores: string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const req = fn(tx);
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };

  const ifOwned = (store: IDBObjectStore, accountId: string, seq: number, act: () => void) => {
    const req = store.get(seq);
    req.onsuccess = () => { if ((req.result as QueuedOp | undefined)?.accountId === accountId) act(); };
  };

  return {
    async list(accountId) {
      const rows = await run([OPS], 'readonly', (tx) => tx.objectStore(OPS).index(KEY_ACCOUNT).getAll(accountId));
      return ((rows ?? []) as QueuedOp[]).sort((a, b) => a.seq - b.seq);
    },
    async append(accountId, op) {
      const row = { ...op, accountId, createdAt: new Date().toISOString() };
      const seq = await run([OPS], 'readwrite', (tx) => tx.objectStore(OPS).add(row));
      return { ...row, seq: seq as number };
    },
    async replace(accountId, op) {
      await run([OPS], 'readwrite', (tx) => {
        const store = tx.objectStore(OPS);
        ifOwned(store, accountId, op.seq, () => store.put({ ...op, accountId }));
      });
    },
    async remove(accountId, seq) {
      await run([OPS], 'readwrite', (tx) => {
        const store = tx.objectStore(OPS);
        ifOwned(store, accountId, seq, () => store.delete(seq));
      });
    },
    async apply(accountId, { put, append, remove = [] }) {
      await run([OPS], 'readwrite', (tx) => {
        const store = tx.objectStore(OPS);
        if (put) ifOwned(store, accountId, put.seq, () => store.put({ ...put, accountId }));
        for (const seq of remove) ifOwned(store, accountId, seq, () => store.delete(seq));
        if (append) store.add({ ...append, accountId, createdAt: new Date().toISOString() });
      });
    },
    async savedFields(accountId, path) {
      const rows = await run([META], 'readonly', (tx) => tx.objectStore(META).get(savedKey(accountId)));
      return (rows as SavedRows | undefined)?.[path] ?? {};
    },
    async rememberSaved(accountId, path, fields) {
      await run([META], 'readwrite', (tx) => {
        const store = tx.objectStore(META);
        const req = store.get(savedKey(accountId));
        req.onsuccess = () => { store.put(withSavedRow((req.result as SavedRows | undefined) ?? {}, path, fields), savedKey(accountId)); };
      });
    },
    async clear(accountId) {
      await run([OPS, META], 'readwrite', (tx) => {
        tx.objectStore(META).delete(savedKey(accountId));
        const req = tx.objectStore(OPS).index(KEY_ACCOUNT).openCursor(accountId);
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          cursor.delete();
          cursor.continue();
        };
      });
    },
    async getAccountId() {
      const v = await run([META], 'readonly', (tx) => tx.objectStore(META).get(KEY_ACCOUNT));
      return typeof v === 'string' ? v : null;
    },
    async setAccountId(accountId) {
      await run([META], 'readwrite', (tx) => {
        const store = tx.objectStore(META);
        if (accountId === null) store.delete(KEY_ACCOUNT);
        else store.put(accountId, KEY_ACCOUNT);
      });
    },
  };
}
