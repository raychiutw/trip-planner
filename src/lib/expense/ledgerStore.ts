import type { ExpenseLedger } from './types';

export interface LedgerSnapshotStore {
  get(accountId: string, tripId: string): Promise<ExpenseLedger | null>;
  put(accountId: string, ledger: ExpenseLedger): Promise<void>;
  remove(accountId: string, tripId: string): Promise<void>;
  clear(accountId: string): Promise<void>;
  clearAll(): Promise<void>;
}

const keyOf = (accountId: string, tripId: string) => JSON.stringify([accountId, tripId]);

export function createMemoryLedgerStore(): LedgerSnapshotStore {
  const rows = new Map<string, ExpenseLedger>();
  return {
    async get(accountId, tripId) { return structuredClone(rows.get(keyOf(accountId, tripId)) ?? null); },
    async put(accountId, ledger) { rows.set(keyOf(accountId, ledger.tripId), structuredClone(ledger)); },
    async remove(accountId, tripId) { rows.delete(keyOf(accountId, tripId)); },
    async clear(accountId) { for (const key of [...rows.keys()]) if (JSON.parse(key)[0] === accountId) rows.delete(key); },
    async clearAll() { rows.clear(); },
  };
}

const DB_NAME = 'tripline-expense-ledger';
const LEDGERS = 'ledgers';

interface Row {
  accountId: string;
  tripId: string;
  ledger: ExpenseLedger;
}

export function createIdbLedgerStore(opts: { indexedDB?: IDBFactory } = {}): LedgerSnapshotStore {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    dbPromise ??= new Promise((resolve, reject) => {
      const factory = opts.indexedDB ?? globalThis.indexedDB;
      if (!factory) { reject(new Error('IndexedDB 不可用')); return; }
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(LEDGERS, { keyPath: ['accountId', 'tripId'] }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  };

  const run = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([LEDGERS], mode);
      const req = fn(tx.objectStore(LEDGERS));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };

  return {
    async get(accountId, tripId) {
      const row = (await run('readonly', (store) => store.get([accountId, tripId]))) as Row | undefined;
      return row?.ledger ?? null;
    },
    async put(accountId, ledger) {
      await run('readwrite', (store) => { store.put({ accountId, tripId: ledger.tripId, ledger } satisfies Row); });
    },
    async remove(accountId, tripId) {
      await run('readwrite', (store) => { store.delete([accountId, tripId]); });
    },
    async clear(accountId) {
      await run('readwrite', (store) => { store.delete(IDBKeyRange.bound([accountId], [accountId, []])); });
    },
    async clearAll() {
      await run('readwrite', (store) => { store.clear(); });
    },
  };
}
