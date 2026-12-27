/**
 * 持久儲存介面：只放 refresh token、DPoP 金鑰對與這組登入的帳號識別碼。
 * access token **刻意不在這個介面裡** —— 它只活在 client 的記憶體（見 client.ts），
 * 所以結構上就沒有寫進任何持久儲存的路徑。
 */
import { keyThumbprint } from './dpop';

export interface AuthSession {
  refreshToken: string;
  keyPair: CryptoKeyPair;
  account?: string | null;
}

export interface StoredSession {
  refreshToken: string | null;
  keyPair: CryptoKeyPair | null;
  account: string | null;
}

export interface AuthStorage {
  getRefreshToken(): Promise<string | null>;
  getKeyPair(): Promise<CryptoKeyPair | null>;
  readSession(): Promise<StoredSession>;
  saveSession(session: AuthSession): Promise<void>;
  replaceSession(seen: string | null, next: AuthSession | null): Promise<boolean>;
  clear(): Promise<void>;
}

/** 記憶體實作（測試用、也可當 IndexedDB 不可用時的退路 —— 此時重新整理即登出）。 */
export function createMemoryAuthStorage(): AuthStorage & { dumpValues(): string[] } {
  const EMPTY: StoredSession = { refreshToken: null, keyPair: null, account: null };
  let stored = EMPTY;
  const put = (next: AuthSession | null) => { stored = next ? { account: null, ...next } : EMPTY; };
  return {
    async getRefreshToken() { return stored.refreshToken; },
    async getKeyPair() { return stored.keyPair; },
    async readSession() { return stored; },
    async saveSession(s) { put(s); },
    async replaceSession(seen, next) {
      if (stored.refreshToken !== seen) return false;
      put(next);
      return true;
    },
    async clear() { put(null); },
    /** 測試用：目前存著的所有字串值（金鑰以標記代替）。 */
    dumpValues() { return [stored.refreshToken ?? '', stored.keyPair ? '[CryptoKeyPair]' : '', stored.account ?? '']; },
  };
}

const DB_NAME = 'tripline-auth';
const STORE = 'kv';
const KEY_REFRESH = 'refreshToken';
const KEY_PAIR = 'keyPair';
const KEY_ACCOUNT = 'account';

interface AccountOfKey { id: string; loginId: string }

/**
 * IndexedDB 轉接層。CryptoKey 可結構化複製，所以不可匯出的私鑰可以直接存進去。
 * 延遲開啟：建立物件時不碰 indexedDB（flag 關閉時整條路徑都不會被呼叫到）。
 * `indexedDB` 可注入，jsdom 沒有 IndexedDB 時測試以 fake-indexeddb 替代。
 */
export function createIdbAuthStorage(opts: { indexedDB?: IDBFactory } = {}): AuthStorage {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    dbPromise ??= new Promise((resolve, reject) => {
      const factory = opts.indexedDB ?? globalThis.indexedDB;
      if (!factory) { reject(new Error('IndexedDB 不可用')); return; }
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  };

  const run = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };

  const accountRow = async ({ account, keyPair }: AuthSession): Promise<AccountOfKey | null> => (account ? { id: account, loginId: await keyThumbprint(keyPair) } : null);
  const put = (store: IDBObjectStore, { refreshToken, keyPair }: AuthSession, account: AccountOfKey | null) => {
    store.put(refreshToken, KEY_REFRESH);
    store.put(keyPair, KEY_PAIR);
    if (account) store.put(account, KEY_ACCOUNT);
    else store.delete(KEY_ACCOUNT);
  };
  const tokenOf = (v: unknown) => (typeof v === 'string' ? v : null);
  const keyPairOf = (v: unknown) => {
    const pair = v as CryptoKeyPair | undefined;
    return pair?.privateKey && pair.publicKey ? pair : null;
  };

  return {
    async getRefreshToken() {
      return tokenOf(await run('readonly', (s) => s.get(KEY_REFRESH)));
    },
    async getKeyPair() {
      return keyPairOf(await run('readonly', (s) => s.get(KEY_PAIR)));
    },
    async readSession() {
      const reads: IDBRequest<unknown>[] = [];
      await run('readonly', (s) => { reads.push(s.get(KEY_REFRESH), s.get(KEY_PAIR), s.get(KEY_ACCOUNT)); });
      const keyPair = keyPairOf(reads[1]!.result);
      const account = reads[2]!.result as AccountOfKey | undefined;
      const isOfThisKey = !!account && !!keyPair && account.loginId === await keyThumbprint(keyPair);
      return { refreshToken: tokenOf(reads[0]!.result), keyPair, account: isOfThisKey ? account.id : null };
    },
    async saveSession(session) {
      const account = await accountRow(session);
      // 同一個 transaction：不會出現只寫一半（有 refresh 沒金鑰）的狀態
      await run('readwrite', (s) => { put(s, session, account); });
    },
    async replaceSession(seen, next) {
      const account = next && await accountRow(next);
      let isReplaced = false;
      await run('readwrite', (s) => {
        const current = s.get(KEY_REFRESH);
        current.onsuccess = () => {
          if (tokenOf(current.result) !== seen) return;
          isReplaced = true;
          if (next) put(s, next, account);
          else s.clear();
        };
      });
      return isReplaced;
    },
    async clear() {
      await run('readwrite', (s) => { s.clear(); });
    },
  };
}
