/**
 * T18：web 登入改 OAuth public client（PKCE + DPoP）的 plumbing。
 * 以「假 api」（tests/unit/__helpers__/fake-oauth-api.ts）做往返測試；不連任何外部服務。
 * 認證只有這一條路徑（旗標已移除）；auth 用真的實作，不套全域穿透 mock。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.unmock('../../src/lib/auth');
import { IDBFactory } from 'fake-indexeddb';
import { createPkcePair } from '../../src/lib/auth/pkce';
import { createDpopProof, exportPublicJwk, generateDpopKeyPair, jwkThumbprint } from '../../src/lib/auth/dpop';
import { createIdbAuthStorage, createMemoryAuthStorage, type AuthStorage } from '../../src/lib/auth/storage';
import { AuthError, createAuthClient } from '../../src/lib/auth/client';
import { sendViaNewApi } from '../../src/lib/auth/transport';
import { ApiError } from '../../src/lib/errors';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import { createFakeOAuthApi, FAKE_API_BASE, FAKE_EMAIL, FAKE_OTHER_EMAIL, FAKE_PASSWORD, swapRefreshToken } from './__helpers__/fake-oauth-api';

const B64URL = /^[A-Za-z0-9_-]+$/;
const b64u = (bytes: ArrayBuffer) => {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const sha256B64u = async (s: string) => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const decodePart = (jwt: string, i: number) => {
  const part = jwt.split('.')[i]!;
  const pad = '='.repeat((4 - (part.length % 4)) % 4);
  return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/') + pad));
};

// ---- 持久儲存探針：任何寫進 localStorage／sessionStorage／cookie 的值都會被記下 ----
function installStorageSpies() {
  const writes: string[] = [];
  const makeStorage = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => { writes.push(`${k}=${v}`); m.set(k, String(v)); },
      removeItem: (k: string) => { m.delete(k); },
      clear: () => m.clear(),
      key: () => null,
      get length() { return m.size; },
    };
  };
  vi.stubGlobal('localStorage', makeStorage());
  vi.stubGlobal('sessionStorage', makeStorage());
  const doc = {
    get cookie() { return ''; },
    set cookie(v: string) { writes.push(`cookie:${v}`); },
  };
  vi.stubGlobal('document', doc);
  return writes;
}

function setup() {
  const api = createFakeOAuthApi();
  const storage = createMemoryAuthStorage();
  const onReauthRequired = vi.fn();
  const make = (overrides: Partial<Parameters<typeof createAuthClient>[0]> = {}) =>
    createAuthClient({ apiBase: FAKE_API_BASE, storage, fetch: api.fetch, onReauthRequired, ...overrides });
  return { api, storage, onReauthRequired, make, client: make() };
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe('PKCE', () => {
  it('code_verifier 是 43–128 字元的 base64url，每次不同', async () => {
    const a = await createPkcePair();
    const b = await createPkcePair();
    expect(a.verifier).toMatch(B64URL);
    expect(a.verifier.length).toBeGreaterThanOrEqual(43);
    expect(a.verifier.length).toBeLessThanOrEqual(128);
    expect(a.verifier).not.toBe(b.verifier);
  });

  it('challenge = base64url(SHA-256(verifier))，43 字元', async () => {
    const { verifier, challenge } = await createPkcePair();
    expect(challenge).toBe(await sha256B64u(verifier));
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('DPoP 金鑰與 proof', () => {
  it('私鑰不可匯出（exportKey 失敗），公鑰 jwk 不含 d', async () => {
    const kp = await generateDpopKeyPair();
    expect(kp.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('jwk', kp.privateKey)).rejects.toThrow();
    const jwk = await exportPublicJwk(kp);
    expect(jwk).toEqual({ kty: 'EC', crv: 'P-256', x: expect.any(String), y: expect.any(String) });
    expect('d' in jwk).toBe(false);
  });

  it('thumbprint 依 RFC 7638：crv、kty、x、y 字典序、無空白的 SHA-256', async () => {
    const jwk = await exportPublicJwk(await generateDpopKeyPair());
    const expected = await sha256B64u(`{"crv":"P-256","kty":"EC","x":"${jwk.x}","y":"${jwk.y}"}`);
    expect(await jwkThumbprint(jwk)).toBe(expected);
  });

  it('proof 的 header／claims 正確：htm、htu（去掉 query 與 fragment）、iat、每次新 jti；token endpoint 不帶 ath', async () => {
    const kp = await generateDpopKeyPair();
    const jwk = await exportPublicJwk(kp);
    const now = 1_800_000_000_000;
    const p1 = await createDpopProof({ keyPair: kp, method: 'post', url: 'https://api.test/api/oauth/token?x=1#frag', now });
    const p2 = await createDpopProof({ keyPair: kp, method: 'post', url: 'https://api.test/api/oauth/token', now });
    const h = decodePart(p1, 0);
    const c1 = decodePart(p1, 1);
    const c2 = decodePart(p2, 1);
    expect(h).toEqual({ typ: 'dpop+jwt', alg: 'ES256', jwk });
    expect(c1.htm).toBe('POST');
    expect(c1.htu).toBe('https://api.test/api/oauth/token');
    expect(c1.iat).toBe(1_800_000_000);
    expect('ath' in c1).toBe(false);
    expect(c1.jti).toBeTruthy();
    expect(c1.jti).not.toBe(c2.jti);
  });

  it('資源請求的 proof 帶 ath = base64url(SHA-256(access_token))，且簽章可用公鑰驗證', async () => {
    const kp = await generateDpopKeyPair();
    const jwk = await exportPublicJwk(kp);
    const proof = await createDpopProof({ keyPair: kp, method: 'GET', url: 'https://api.test/api/me', accessToken: 'tok-123' });
    expect(decodePart(proof, 1).ath).toBe(await sha256B64u('tok-123'));
    const [h, p, s] = proof.split('.') as [string, string, string];
    const pad = '='.repeat((4 - (s.length % 4)) % 4);
    const sig = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad), (ch) => ch.charCodeAt(0));
    const pub = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, sig, new TextEncoder().encode(`${h}.${p}`))).toBe(true);
  });
});

describe('儲存層', () => {
  it('記憶體實作：refresh token 與金鑰存取、clear 清全部', async () => {
    const s = createMemoryAuthStorage();
    const kp = await generateDpopKeyPair();
    await s.saveSession({ refreshToken: 'r1', keyPair: kp });
    expect(await s.getRefreshToken()).toBe('r1');
    expect(await s.getKeyPair()).toBe(kp);
    await s.clear();
    expect(await s.getRefreshToken()).toBeNull();
    expect(await s.getKeyPair()).toBeNull();
  });

  it('IndexedDB 轉接層：refresh token 與不可匯出的 CryptoKey 往返，重開連線仍在，clear 清全部', async () => {
    const idb = new IDBFactory();
    const a = createIdbAuthStorage({ indexedDB: idb });
    const kp = await generateDpopKeyPair();
    await a.saveSession({ refreshToken: 'r1', keyPair: kp });
    const b = createIdbAuthStorage({ indexedDB: idb }); // 模擬重新載入
    expect(await b.getRefreshToken()).toBe('r1');
    const loaded = await b.getKeyPair();
    expect(loaded).not.toBeNull();
    expect(loaded!.privateKey.extractable).toBe(false);
    // 取回的金鑰仍可簽章
    const proof = await createDpopProof({ keyPair: loaded!, method: 'GET', url: 'https://api.test/x' });
    expect(proof.split('.')).toHaveLength(3);
    await b.clear();
    expect(await a.getRefreshToken()).toBeNull();
    expect(await a.getKeyPair()).toBeNull();
  });

  it('還沒更新的舊版分頁換了登入、沒寫帳號：不當成前一個帳號 (#1947)', async () => {
    const idb = new IDBFactory();
    const s = createIdbAuthStorage({ indexedDB: idb });
    await s.saveSession({ refreshToken: 'a1', keyPair: await generateDpopKeyPair(), account: 'a' });
    const keyPair = await generateDpopKeyPair();
    await new Promise<void>((resolve, reject) => {
      const open = idb.open('tripline-auth');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put('b1', 'refreshToken');
        tx.objectStore('kv').put(keyPair, 'keyPair');
        tx.oncomplete = () => resolve();
      };
    });
    expect(await s.readSession()).toMatchObject({ refreshToken: 'b1', account: null });
  });

  it('建立轉接層時不碰 indexedDB（延遲到第一次使用）', () => {
    const touched = vi.fn();
    vi.stubGlobal('indexedDB', undefined);
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, get: () => { touched(); return undefined; } });
    createIdbAuthStorage();
    expect(touched).not.toHaveBeenCalled();
    Reflect.deleteProperty(globalThis, 'indexedDB');
  });
});

describe.each([
  ['記憶體', () => createMemoryAuthStorage()],
  ['IndexedDB', () => createIdbAuthStorage({ indexedDB: new IDBFactory() })],
])('儲存區只換自己讀到的那組（%s，#1947）', (_name, create) => {
  const session = async (refreshToken: string, account: string | null) => ({ refreshToken, keyPair: await generateDpopKeyPair(), account });

  it('仍是讀到的那顆才寫入；別的分頁換過就不寫也不清', async () => {
    const s = create();
    await s.saveSession(await session('a1', 'a'));
    expect(await s.replaceSession('a1', await session('a2', 'a'))).toBe(true);
    await s.saveSession(await session('b1', 'b'));
    expect(await s.replaceSession('a2', await session('a3', 'a'))).toBe(false);
    expect(await s.replaceSession('a2', null)).toBe(false);
    expect(await s.replaceSession(null, null)).toBe(false);
    expect(await s.readSession()).toMatchObject({ refreshToken: 'b1', account: 'b' });
    expect(await s.replaceSession('b1', null)).toBe(true);
    expect(await s.readSession()).toEqual({ refreshToken: null, keyPair: null, account: null });
  });

  it('沒有帳號的登入不沿用前一個帳號', async () => {
    const s = create();
    await s.saveSession(await session('a1', 'a'));
    await s.saveSession(await session('b1', null));
    expect((await s.readSession()).account).toBeNull();
  });
});

describe('login 往返', () => {
  it('帳密 → PKCE + dpop_jkt 換 code → token endpoint 帶 DPoP proof → 已登入，資源請求成功', async () => {
    const { api, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    expect(client.isAuthenticated()).toBe(true);

    const loginReq = api.requests.find((r) => r.url.endsWith('/api/oauth/login'))!;
    const body = JSON.parse(loginReq.body);
    expect(body).toMatchObject({ email: FAKE_EMAIL, client_id: 'tripline-web', code_challenge_method: 'S256' });
    expect(body.code_challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.dpop_jkt).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const tokenReq = api.tokenRequests()[0]!;
    const params = Object.fromEntries(new URLSearchParams(tokenReq.body));
    expect(params).toMatchObject({ grant_type: 'authorization_code', client_id: 'tripline-web' });
    expect(params.code_verifier).toBeTruthy();
    expect('redirect_uri' in params).toBe(false);
    expect(tokenReq.headers['dpop']).toBeTruthy();

    const res = await client.apiFetch(`${FAKE_API_BASE}/api/me`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: FAKE_EMAIL });
  });

  it('登入請求明確帶 scope：保留 openid profile email，並加上 trips:read trips:write（#521）', async () => {
    const { api, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    const body = JSON.parse(api.requests.find((r) => r.url.endsWith('/api/oauth/login'))!.body);
    expect(typeof body.scope).toBe('string');
    expect(body.scope.split(' ').sort()).toEqual(['email', 'openid', 'profile', 'trips:read', 'trips:write']);
  });

  it('密碼錯誤 → AuthError(LOGIN_INVALID, 401)，沒有任何東西被存起來', async () => {
    const { storage, client } = setup();
    await expect(client.login(FAKE_EMAIL, 'wrong')).rejects.toMatchObject({ code: 'LOGIN_INVALID', status: 401 });
    expect(client.isAuthenticated()).toBe(false);
    expect(await storage.getRefreshToken()).toBeNull();
    expect(await storage.getKeyPair()).toBeNull();
  });

  it('被鎖定 → LOGIN_RATE_LIMITED，帶 retryAfter 秒數', async () => {
    const { client } = setup();
    const err = await client.login('locked@example.test', 'x').catch((e) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect(err).toMatchObject({ code: 'LOGIN_RATE_LIMITED', status: 429, retryAfter: 600 });
  });
});

describe('access token 不落地', () => {
  it('登入、refresh、restore 之後，localStorage／sessionStorage／cookie／IndexedDB 都不含 access token', async () => {
    const writes = installStorageSpies();
    const { api, storage } = setup();
    const seen = new Set<string>();
    const origFetch = api.fetch;
    const spy: typeof fetch = async (i, init) => {
      const res = await origFetch(i, init);
      if (new URL(typeof i === 'string' ? i : (i as Request).url).pathname === '/api/oauth/token') {
        const j = await res.clone().json();
        seen.add(j.access_token);
      }
      return res;
    };
    const c = createAuthClient({ apiBase: FAKE_API_BASE, storage, fetch: spy });
    await c.login(FAKE_EMAIL, FAKE_PASSWORD);
    await c.refresh();
    expect(seen.size).toBe(2);

    const persisted = [
      ...writes,
      JSON.stringify(await storage.getRefreshToken()),
      ...storage.dumpValues(),
    ].join('\n');
    for (const t of seen) expect(persisted).not.toContain(t);
    // 同時確認探針有效：refresh token 確實有存進去（不是「什麼都沒存」的假綠）
    expect(persisted).toContain((await storage.getRefreshToken())!);
  });

  it('真 IndexedDB 轉接層也不含 access token（只有 refresh token 與金鑰）', async () => {
    const idb = new IDBFactory();
    const api = createFakeOAuthApi();
    const issued: string[] = [];
    const capture: typeof fetch = async (i, init) => {
      const res = await api.fetch(i, init);
      if (String(i).endsWith('/api/oauth/token')) issued.push((await res.clone().json()).access_token);
      return res;
    };
    const storage = createIdbAuthStorage({ indexedDB: idb });
    const c = createAuthClient({ apiBase: FAKE_API_BASE, storage, fetch: capture });
    await c.login(FAKE_EMAIL, FAKE_PASSWORD);
    await c.refresh();
    expect(issued).toHaveLength(2);

    const all = await new Promise<unknown[]>((resolve, reject) => {
      const open = idb.open('tripline-auth');
      open.onsuccess = () => {
        const db = open.result;
        const name = db.objectStoreNames[0]!;
        const out: unknown[] = [];
        const cur = db.transaction(name, 'readonly').objectStore(name).openCursor();
        cur.onsuccess = () => {
          const cursor = cur.result;
          if (cursor) { out.push(cursor.value); cursor.continue(); } else resolve(out);
        };
        cur.onerror = () => reject(cur.error);
      };
      open.onerror = () => reject(open.error);
    });
    expect(all).toHaveLength(3); // refresh token、金鑰對，與這組登入是哪個帳號
    const strings = all.filter((v): v is string => typeof v === 'string');
    expect(strings).toEqual([(await storage.getRefreshToken())!]);
    for (const t of issued) expect(strings.join('')).not.toContain(t);
  });
});

describe('restoreSession（重新整理頁面）', () => {
  it('重新載入模組後，用持久的 refresh token ＋金鑰換新 access token，仍然登入且 refresh 已輪替', async () => {
    const { api, storage } = setup();
    const first = createAuthClient({ apiBase: FAKE_API_BASE, storage, fetch: api.fetch });
    await first.login(FAKE_EMAIL, FAKE_PASSWORD);
    const before = await storage.getRefreshToken();

    vi.resetModules();
    const fresh = await import('../../src/lib/auth/client');
    const reloaded = fresh.createAuthClient({ apiBase: FAKE_API_BASE, storage, fetch: api.fetch });
    expect(reloaded.isAuthenticated()).toBe(false); // 記憶體裡的 access token 沒了
    expect(await reloaded.restoreSession()).toBe(true);
    expect(reloaded.isAuthenticated()).toBe(true);
    expect(await storage.getRefreshToken()).not.toBe(before);
    expect((await reloaded.apiFetch(`${FAKE_API_BASE}/api/me`)).status).toBe(200);
  });

  it('沒有 refresh token＋金鑰（含只剩舊 cookie 的人）→ 視為未登入，不打任何請求', async () => {
    const { api, client } = setup();
    expect(await client.restoreSession()).toBe(false);
    expect(api.requests).toHaveLength(0);
  });

  it('只有 refresh token、缺金鑰 → 視為未登入並清掉殘留', async () => {
    const { api, storage, client } = setup();
    await swapRefreshToken(storage, 'orphan');
    expect(await client.restoreSession()).toBe(false);
    expect(await storage.getRefreshToken()).toBeNull();
    expect(api.requests).toHaveLength(0);
  });
});

describe('refresh', () => {
  it('輪替：存新 refresh token；舊的重放 → invalid_grant，整個 family 失效（新的也不能用）', async () => {
    const { api, storage, client, onReauthRequired } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    const r0 = (await storage.getRefreshToken())!;
    await client.refresh();
    const r1 = (await storage.getRefreshToken())!;
    expect(r1).not.toBe(r0);

    // 攻擊者／舊分頁拿舊 refresh 重放（用同一把金鑰簽 proof，等於最壞情況）
    const kp = (await storage.getKeyPair())!;
    const proof = await createDpopProof({ keyPair: kp, method: 'POST', url: `${FAKE_API_BASE}/api/oauth/token` });
    const replay = await api.fetch(`${FAKE_API_BASE}/api/oauth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', DPoP: proof },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: r0, client_id: 'tripline-web' }),
    });
    expect((await replay.json()).error).toBe('invalid_grant');
    expect(api.isRefreshRevoked(r1)).toBe(true);

    // 合法 client 下一次 refresh 也失敗 → 清除並要求重新登入
    await expect(client.refresh()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(client.isAuthenticated()).toBe(false);
    expect(await storage.getRefreshToken()).toBeNull();
    expect(await storage.getKeyPair()).toBeNull();
    expect(onReauthRequired).toHaveBeenCalledTimes(1);
  });

  it('single-flight：併發 5 次 refresh 只送一個請求，共用結果', async () => {
    const { api, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    api.state.tokenDelayMs = 20;
    await Promise.all([client.refresh(), client.refresh(), client.refresh(), client.refresh(), client.refresh()]);
    expect(api.state.refreshCalls).toBe(1);
    // 結束後可以再發新的一輪
    await client.refresh();
    expect(api.state.refreshCalls).toBe(2);
  });

  it('暫時性失敗（5xx）不清除本地憑證、不要求重新登入', async () => {
    const { api, storage, client, onReauthRequired } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    api.state.failRefreshWith503 = true;
    await expect(client.refresh()).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE' });
    expect(await storage.getRefreshToken()).not.toBeNull();
    expect(onReauthRequired).not.toHaveBeenCalled();
    api.state.failRefreshWith503 = false;
    await client.refresh(); // 之後恢復正常，舊 refresh 仍有效
    expect(client.isAuthenticated()).toBe(true);
  });

  it('跨分頁：兩個 client 共用儲存時，後者在鎖內讀到前者輪替後的 refresh token（不會誤觸重用偵測）', async () => {
    const { api, storage, make } = setup();
    const a = make();
    await a.login(FAKE_EMAIL, FAKE_PASSWORD);
    const b = make();
    await b.restoreSession();
    await a.refresh();
    await b.refresh();
    expect(api.isRefreshRevoked((await storage.getRefreshToken())!)).toBe(false);
  });

  it('登出期間進行中的 refresh 不會讓 session 復活', async () => {
    const { api, storage, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    api.state.tokenDelayMs = 30;
    const pending = client.refresh().catch((e) => e);
    await new Promise((r) => setTimeout(r, 5));
    await client.logout();
    await pending;
    expect(client.isAuthenticated()).toBe(false);
    expect(await storage.getRefreshToken()).toBeNull();
  });
});

describe('apiFetch', () => {
  it('附 Authorization: DPoP 與新 proof：htm／htu／ath 正確、每次 jti 不同', async () => {
    const { api, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    await client.apiFetch(`${FAKE_API_BASE}/api/me?x=1`);
    await client.apiFetch(`${FAKE_API_BASE}/api/me?x=1`);
    const reqs = api.requests.filter((r) => r.url.includes('/api/me'));
    expect(reqs).toHaveLength(2);
    const [r1, r2] = reqs as [typeof reqs[0], typeof reqs[0]];
    const token = r1!.headers['authorization']!.replace(/^DPoP /, '');
    expect(r1!.headers['authorization']).toMatch(/^DPoP \S+$/);
    expect(r1!.dpopClaims).toMatchObject({ htm: 'GET', htu: `${FAKE_API_BASE}/api/me`, ath: await sha256B64u(token) });
    expect(r1!.dpopClaims!.jti).not.toBe(r2!.dpopClaims!.jti);
  });

  it('401 → refresh 一次後重試一次，成功', async () => {
    const { api, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    api.expireAccessTokens();
    const res = await client.apiFetch(`${FAKE_API_BASE}/api/me`);
    expect(res.status).toBe(200);
    expect(api.state.refreshCalls).toBe(1);
    expect(api.requests.filter((r) => r.url.endsWith('/api/me'))).toHaveLength(2);
  });

  it('重試後仍 401 → 不無限重試：只 refresh 一次、只重試一次，把 401 回給呼叫端', async () => {
    const { api, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    api.state.rejectResource = true;
    const res = await client.apiFetch(`${FAKE_API_BASE}/api/me`);
    expect(res.status).toBe(401);
    expect(api.state.refreshCalls).toBe(1);
    expect(api.requests.filter((r) => r.url.endsWith('/api/me'))).toHaveLength(2);
  });

  it('refresh 失敗（被撤銷）→ 清除並通知需要重新登入', async () => {
    const { api, storage, client, onReauthRequired } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    // 讓 api 端把 refresh 撤銷：先正常 refresh 一次，再用舊 token 無法……直接用重放製造 family 撤銷
    const r0 = (await storage.getRefreshToken())!;
    await client.refresh();
    const kp = (await storage.getKeyPair())!;
    await api.fetch(`${FAKE_API_BASE}/api/oauth/token`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        DPoP: await createDpopProof({ keyPair: kp, method: 'POST', url: `${FAKE_API_BASE}/api/oauth/token` }),
      },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: r0, client_id: 'tripline-web' }),
    });
    api.expireAccessTokens();
    await expect(client.apiFetch(`${FAKE_API_BASE}/api/me`)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(onReauthRequired).toHaveBeenCalledTimes(1);
    expect(await storage.getRefreshToken()).toBeNull();
  });

  describe('登入失效後頁面還留著，另一個分頁重新登入', () => {
    const lostThenLogin = async (email: string, withIdToken = true) => {
      const world = setup();
      world.api.state.withIdToken = withIdToken;
      await world.client.login(FAKE_EMAIL, FAKE_PASSWORD);
      await world.storage.clear();
      world.api.expireAccessTokens();
      await expect(world.client.apiFetch('/api/me')).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      const otherTab = world.make();
      await otherTab.login(email, FAKE_PASSWORD);
      return { ...world, otherTab };
    };
    const sentAs = async (send: Promise<Response>) => ((await (await send).json()) as { email: string }).email;

    it.each([['有 id_token', true], ['沒有 id_token', false]])('換成別的帳號（%s）：不以新帳號送出，要求重新登入，新帳號的登入不受影響', async (_, withIdToken) => {
      const { api, client, otherTab, onReauthRequired } = await lostThenLogin(FAKE_OTHER_EMAIL, withIdToken);
      const before = api.requests.filter((r) => r.url.endsWith('/api/me')).length;
      onReauthRequired.mockClear();
      for (let i = 0; i < 2; i += 1) await expect(client.apiFetch('/api/me', { method: 'PATCH' })).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(onReauthRequired).toHaveBeenCalledTimes(2);
      expect(api.requests.filter((r) => r.url.endsWith('/api/me'))).toHaveLength(before);
      api.expireAccessTokens();
      expect(await sentAs(otherTab.apiFetch('/api/me'))).toBe(FAKE_OTHER_EMAIL);
    });

    it('同一個帳號：接著用，不必重新整理', async () => {
      const { client } = await lostThenLogin(FAKE_EMAIL);
      expect(await sentAs(client.apiFetch('/api/me'))).toBe(FAKE_EMAIL);
    });

    it('在這個分頁自己登入或登出過：可以換帳號', async () => {
      const lost = await lostThenLogin(FAKE_OTHER_EMAIL);
      await lost.client.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      expect(await sentAs(lost.client.apiFetch('/api/me'))).toBe(FAKE_OTHER_EMAIL);

      const { client, make } = setup();
      await client.login(FAKE_EMAIL, FAKE_PASSWORD);
      await client.logout();
      await make().login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      expect(await sentAs(client.apiFetch('/api/me'))).toBe(FAKE_OTHER_EMAIL);
    });
  });

  describe('頁面只用記住的帳號顯示過畫面，還沒拿到登入', () => {
    const me = (client: ReturnType<typeof createAuthClient>) => client.apiFetch('/api/me', { method: 'PATCH' });
    const openedOffline = async (failure: 'offline' | '5xx') => {
      const world = setup();
      world.api.state.withIdToken = true;
      const otherTab = world.make();
      await otherTab.login(FAKE_EMAIL, FAKE_PASSWORD);
      let isDown = true;
      const page = world.make({
        fetch: async (input, init) => {
          if (!isDown) return world.api.fetch(input, init);
          if (failure === 'offline') throw new TypeError('Failed to fetch');
          return new Response('{}', { status: 503 });
        },
      });
      await expect(page.restoreSession()).rejects.toBeInstanceOf(AuthError);
      page.assumeAccount(FAKE_EMAIL);
      isDown = false;
      return { ...world, page, otherTab, meCount: () => world.api.requests.filter((r) => r.url.endsWith('/api/me')).length };
    };

    it.each(['offline', '5xx'] as const)('（%s）別的分頁登出後換帳號：不以新帳號送出', async (failure) => {
      const { page, otherTab, meCount, onReauthRequired, api } = await openedOffline(failure);
      await otherTab.logout();
      await expect(me(page)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      await otherTab.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      onReauthRequired.mockClear();
      await expect(me(page)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(meCount()).toBe(0);
      expect(onReauthRequired).toHaveBeenCalledTimes(1);
      api.expireAccessTokens();
      expect((await me(otherTab)).status).toBe(200);
    });

    it.each(['offline', '5xx'] as const)('（%s）別的分頁直接換帳號，這個分頁失敗後新帳號又登入一次：不以新帳號送出', async (failure) => {
      const { page, otherTab, meCount } = await openedOffline(failure);
      await otherTab.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      await expect(me(page)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      await otherTab.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      await expect(me(page)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(meCount()).toBe(0);
    });

    it('儲存區裡已經是別的帳號：第一次更新登入就不接手', async () => {
      const { page, meCount, storage, make } = await openedOffline('offline');
      await make().login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      const reopened = make();
      reopened.assumeAccount(FAKE_EMAIL);
      await expect(me(reopened)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(meCount()).toBe(0);
      expect(await storage.getRefreshToken()).not.toBeNull();
      expect(page.isAuthenticated()).toBe(false);
    });

    it('同一個帳號接續，沒有失效或別的分頁重新登入都照常送出', async () => {
      const first = await openedOffline('offline');
      expect((await me(first.page)).status).toBe(200);

      const second = await openedOffline('offline');
      await second.otherTab.logout();
      await expect(me(second.page)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      await second.otherTab.login(FAKE_EMAIL, FAKE_PASSWORD);
      expect((await me(second.page)).status).toBe(200);
    });

    it('在這個頁面登入別的帳號：之後以新帳號為準，記住的帳號不再蓋回來', async () => {
      const { page, api } = await openedOffline('offline');
      await page.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      page.assumeAccount(FAKE_EMAIL);
      api.expireAccessTokens();
      expect((await (await me(page)).json() as { email: string }).email).toBe(FAKE_OTHER_EMAIL);
    });
  });

  describe('分頁還留著前一次登入，別的分頁重新登入 (#1947)', () => {
    type Client = ReturnType<typeof createAuthClient>;
    const emailOf = async (client: Client) => ((await (await client.apiFetch('/api/me')).json()) as { email: string }).email;
    const twoTabs = async (email: string, { withLogout = false, withIdToken = true, storage }: { withLogout?: boolean; withIdToken?: boolean; storage?: AuthStorage } = {}) => {
      const world = setup();
      const onAccountChange = vi.fn();
      const make = (overrides = {}) => world.make({ onAccountChange, ...(storage && { storage }), ...overrides });
      world.api.state.withIdToken = withIdToken;
      const tab1 = make();
      await tab1.login(FAKE_EMAIL, FAKE_PASSWORD);
      const tab2 = make();
      if (withLogout) { await tab2.restoreSession(); await tab2.logout(); }
      await tab2.login(email, FAKE_PASSWORD);
      world.api.expireAccessTokens();
      onAccountChange.mockClear();
      return { ...world, make, tab1, tab2, onAccountChange };
    };

    it.each([['有 id_token', true], ['沒有 id_token', false]])('同一個帳號、舊分頁先更新（%s）：接著用，兩個分頁都不會被登出', async (_, withIdToken) => {
      const { api, tab1, tab2, onReauthRequired, onAccountChange } = await twoTabs(FAKE_EMAIL, { withLogout: true, withIdToken });
      expect(await emailOf(tab1)).toBe(FAKE_EMAIL);
      expect(await emailOf(tab2)).toBe(FAKE_EMAIL);
      api.expireAccessTokens();
      expect(await emailOf(tab2)).toBe(FAKE_EMAIL);
      expect(await emailOf(tab1)).toBe(FAKE_EMAIL);
      expect(onReauthRequired).not.toHaveBeenCalled();
      expect(onAccountChange).not.toHaveBeenCalledWith(true);
    });

    it.each([['有 id_token', true], ['沒有 id_token', false]])('別的帳號（%s）：舊分頁不送出、不清掉新帳號的登入，說明已換帳號而不是要求登入', async (_, withIdToken) => {
      const { api, make, tab1, tab2, onReauthRequired, onAccountChange } = await twoTabs(FAKE_OTHER_EMAIL, { withIdToken });
      api.state.refreshCalls = 0;
      for (let i = 0; i < 2; i += 1) await expect(tab1.apiFetch('/api/me', { method: 'PATCH', body: 'A 的內容' })).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(api.requests.filter((r) => r.body === 'A 的內容')).toHaveLength(1);
      expect(api.state.refreshCalls).toBe(0);
      expect(onAccountChange).toHaveBeenLastCalledWith(true);
      expect(onReauthRequired).not.toHaveBeenCalled();
      expect(await emailOf(tab2)).toBe(FAKE_OTHER_EMAIL);
      expect(await emailOf(make())).toBe(FAKE_OTHER_EMAIL);
    });

    const refreshingWhile = async (meanwhile: (world: ReturnType<typeof setup> & { tab2: Client }) => Promise<unknown>, isRefused = false) => {
      const world = setup();
      world.api.state.withIdToken = true;
      const onAccountChange = vi.fn();
      let release!: () => void;
      let arrived!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      const waiting = new Promise<void>((r) => { arrived = r; });
      let isHolding = false;
      const tab1 = world.make({
        onAccountChange,
        fetch: async (input, init) => {
          const response = await world.api.fetch(input, init);
          if (!isHolding || !String(input).endsWith('/api/oauth/token')) return response;
          isHolding = false;
          arrived();
          await gate;
          return response;
        },
      });
      await tab1.login(FAKE_EMAIL, FAKE_PASSWORD);
      const tab2 = world.make({ lock: (fn) => fn() });
      world.api.expireAccessTokens();
      if (isRefused) await swapRefreshToken(world.storage, '已撤銷');
      isHolding = true;
      const sending = emailOf(tab1);
      sending.catch(() => undefined);
      await waiting;
      await meanwhile({ ...world, tab2 });
      release();
      return { ...world, tab1, tab2, sending, onAccountChange };
    };

    it('更新還沒回應時別的分頁登入別的帳號：這次仍以自己的帳號送出，新帳號的登入不被蓋掉', async () => {
      const { api, make, tab1, tab2, sending } = await refreshingWhile((w) => w.tab2.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD));
      expect(await sending).toBe(FAKE_EMAIL);
      api.expireAccessTokens();
      expect(await emailOf(make())).toBe(FAKE_OTHER_EMAIL);
      expect(await emailOf(tab2)).toBe(FAKE_OTHER_EMAIL);
      api.expireAccessTokens();
      await expect(emailOf(tab1)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(await emailOf(tab2)).toBe(FAKE_OTHER_EMAIL);
    });

    it('更新被拒絕前別的分頁登入別的帳號：不清掉新帳號的登入', async () => {
      const { api, make, sending, onReauthRequired, onAccountChange } = await refreshingWhile((w) => w.tab2.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD), true);
      await expect(sending).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(onReauthRequired).not.toHaveBeenCalled();
      expect(onAccountChange).toHaveBeenLastCalledWith(true);
      api.expireAccessTokens();
      expect(await emailOf(make())).toBe(FAKE_OTHER_EMAIL);
    });

    it('更新被拒絕前別的分頁登入同一個帳號：改用新的登入接著送出', async () => {
      const { sending, tab2, onReauthRequired } = await refreshingWhile((w) => w.tab2.login(FAKE_EMAIL, FAKE_PASSWORD), true);
      expect(await sending).toBe(FAKE_EMAIL);
      expect(await emailOf(tab2)).toBe(FAKE_EMAIL);
      expect(onReauthRequired).not.toHaveBeenCalled();
    });

    it('更新還沒回應時別的分頁登出：不讓登入復活', async () => {
      const { sending, storage, tab1 } = await refreshingWhile((w) => w.storage.clear());
      await expect(sending).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(await storage.readSession()).toEqual({ refreshToken: null, keyPair: null, account: null });
      expect(tab1.isAuthenticated()).toBe(false);
    });

    it.each(['offline', '503'] as const)('同一個帳號重新登入後，舊分頁更新時（%s）：不清登入，恢復後接著用', async (failure) => {
      let isDown = false;
      const world = setup();
      const tab1 = world.make({
        fetch: async (input, init) => {
          if (!isDown) return world.api.fetch(input, init);
          if (failure === 'offline') throw new TypeError('Failed to fetch');
          return new Response('{}', { status: 503 });
        },
      });
      await tab1.login(FAKE_EMAIL, FAKE_PASSWORD);
      const tab2 = world.make();
      await tab2.login(FAKE_EMAIL, FAKE_PASSWORD);
      const before = await world.storage.readSession();
      world.api.expireAccessTokens();
      isDown = true;
      await expect(tab1.refresh()).rejects.toMatchObject({ code: failure === 'offline' ? 'AUTH_NETWORK' : 'AUTH_UNAVAILABLE' });
      expect(await world.storage.readSession()).toEqual(before);
      expect(world.onReauthRequired).not.toHaveBeenCalled();
      isDown = false;
      expect(await emailOf(tab1)).toBe(FAKE_EMAIL);
      expect(await emailOf(tab2)).toBe(FAKE_EMAIL);
    });

    it('兩個分頁同時更新：排隊輪替，都接著用', async () => {
      let last: Promise<unknown> = Promise.resolve();
      const lock = <T,>(fn: () => Promise<T>): Promise<T> => {
        const next = last.then(fn, fn);
        last = next.catch(() => undefined);
        return next;
      };
      const { api, make, onReauthRequired } = setup();
      const tab1 = make({ lock });
      await tab1.login(FAKE_EMAIL, FAKE_PASSWORD);
      const tab2 = make({ lock });
      await tab2.login(FAKE_EMAIL, FAKE_PASSWORD);
      for (let i = 0; i < 3; i += 1) {
        api.expireAccessTokens();
        expect(await Promise.all([emailOf(tab1), emailOf(tab2), emailOf(tab1)])).toEqual([FAKE_EMAIL, FAKE_EMAIL, FAKE_EMAIL]);
      }
      expect(onReauthRequired).not.toHaveBeenCalled();
    });

    it('瀏覽器沒有 navigator.locks：兩個分頁同時更新會重用同一顆 token，登入被撤銷（現況）', async () => {
      vi.stubGlobal('navigator', {});
      const { api, make, storage, onReauthRequired } = setup();
      const tab1 = make();
      await tab1.login(FAKE_EMAIL, FAKE_PASSWORD);
      const tab2 = make();
      await tab2.login(FAKE_EMAIL, FAKE_PASSWORD);
      api.expireAccessTokens();
      const results = await Promise.allSettled([tab1.refresh(), tab2.refresh()]);
      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'AUTH_REQUIRED' } });
      expect(await storage.getRefreshToken()).toBeNull();
      expect(onReauthRequired).toHaveBeenCalledTimes(1);
    });

    it('在舊分頁按登出：只登出自己，新帳號的登入還在', async () => {
      const { api, make, tab1, tab2 } = await twoTabs(FAKE_OTHER_EMAIL);
      await tab1.logout();
      expect(tab1.isAuthenticated()).toBe(false);
      expect(await emailOf(tab2)).toBe(FAKE_OTHER_EMAIL);
      api.expireAccessTokens();
      expect(await emailOf(make())).toBe(FAKE_OTHER_EMAIL);
    });

    it('自己的帳號又登入回來：接著用，並取消換帳號的說明', async () => {
      const { tab1, tab2, onAccountChange } = await twoTabs(FAKE_OTHER_EMAIL);
      await expect(emailOf(tab1)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      await tab2.login(FAKE_EMAIL, FAKE_PASSWORD);
      expect(await emailOf(tab1)).toBe(FAKE_EMAIL);
      expect(onAccountChange).toHaveBeenLastCalledWith(false);
    });

    describe('API 沒有回 id_token、頁面只有記住的帳號', () => {
      const openPage = async (remembered: string, account: string | null) => {
        const world = setup();
        const onAccountChange = vi.fn();
        await world.make().login(FAKE_EMAIL, FAKE_PASSWORD);
        await world.storage.saveSession({ ...(await world.storage.readSession()) as { refreshToken: string; keyPair: CryptoKeyPair }, account });
        let isUserinfoDown = false;
        const page = world.make({
          onAccountChange,
          fetch: async (input, init) => (isUserinfoDown && String(input).endsWith('/userinfo') ? new Response('{}', { status: 503 }) : world.api.fetch(input, init)),
        });
        page.assumeAccount(remembered);
        return { ...world, page, onAccountChange, setUserinfoDown: (down: boolean) => { isUserinfoDown = down; } };
      };

      it.each([['儲存區記著帳號', FAKE_EMAIL], ['舊版存的登入，沒記帳號', null]])('同一個帳號（%s）：接著用，不必重新登入', async (_, account) => {
        const { page, onReauthRequired } = await openPage(FAKE_EMAIL, account);
        expect(await emailOf(page)).toBe(FAKE_EMAIL);
        expect(onReauthRequired).not.toHaveBeenCalled();
      });

      it.each([['儲存區記著帳號', FAKE_EMAIL], ['舊版存的登入，沒記帳號', null]])('別的帳號（%s）：不送出，登入留著', async (_, account) => {
        const { api, page, make, onAccountChange } = await openPage(FAKE_OTHER_EMAIL, account);
        await expect(emailOf(page)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
        expect(api.requests.some((r) => r.url.endsWith('/api/me'))).toBe(false);
        expect(onAccountChange).toHaveBeenLastCalledWith(true);
        expect(await emailOf(make())).toBe(FAKE_EMAIL);
      });

      it('暫時問不到是哪個帳號：不送出也不登出，恢復後接著用', async () => {
        const { api, page, setUserinfoDown, onReauthRequired, onAccountChange } = await openPage(FAKE_EMAIL, null);
        setUserinfoDown(true);
        await expect(emailOf(page)).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE' });
        expect(api.requests.some((r) => r.url.endsWith('/api/me'))).toBe(false);
        expect(onReauthRequired).not.toHaveBeenCalled();
        expect(onAccountChange).not.toHaveBeenCalled();
        setUserinfoDown(false);
        expect(await emailOf(page)).toBe(FAKE_EMAIL);
      });
    });

    it('查看儲存區的登入跟這個分頁的關係，不送請求', async () => {
      const { api, make, tab1, tab2, storage, onAccountChange } = await twoTabs(FAKE_EMAIL);
      const before = api.requests.length;
      expect(await make().checkStoredLogin()).toBe('unclaimed');
      expect(await tab1.checkStoredLogin()).toBe('mine');
      expect(onAccountChange).not.toHaveBeenCalledWith(true);
      expect(api.requests).toHaveLength(before);
      await tab2.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      onAccountChange.mockClear();
      expect(await tab1.checkStoredLogin()).toBe('other');
      expect(onAccountChange).toHaveBeenCalledWith(true);
      await storage.clear();
      expect(await tab1.checkStoredLogin()).toBe('none');
    });

    it('登入回傳帳號，沒有 id_token 時改問 userinfo；問不到仍算登入成功', async () => {
      const { api, make } = setup();
      expect(await make().login(FAKE_OTHER_EMAIL, FAKE_PASSWORD)).toBe(FAKE_OTHER_EMAIL);
      api.state.withIdToken = true;
      expect(await make().login(FAKE_EMAIL, FAKE_PASSWORD)).toBe(FAKE_EMAIL);
      api.state.withIdToken = false;
      const client = make({ fetch: async (input, init) => (String(input).endsWith('/userinfo') ? new Response('{}', { status: 503 }) : api.fetch(input, init)) });
      expect(await client.login(FAKE_EMAIL, FAKE_PASSWORD)).toBeNull();
      expect(client.isAuthenticated()).toBe(true);
    });
  });

  it('從未登入過的分頁：先失敗過，之後別的分頁登入仍可接手', async () => {
    const { client, make } = setup();
    await expect(client.apiFetch('/api/me')).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    await make().login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
    expect((await client.apiFetch('/api/me')).status).toBe(200);
  });

  it('已判定是別的帳號：那顆 refresh token 沒換就直接拒絕，不再輪替', async () => {
    const { client, make, api, storage } = setup();
    api.state.withIdToken = true;
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    await storage.clear();
    api.expireAccessTokens();
    await expect(client.apiFetch('/api/me')).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    const other = make();
    await other.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
    api.state.refreshCalls = 0;
    for (let i = 0; i < 3; i += 1) await expect(client.apiFetch('/api/me')).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(api.state.refreshCalls).toBe(0);

    await make().login(FAKE_EMAIL, FAKE_PASSWORD);
    expect((await client.apiFetch('/api/me')).status).toBe(200);
  });

  describe('請求還沒回應，同一個分頁換了登入', () => {
    type Client = ReturnType<typeof createAuthClient>;
    const hold = (part: string, count = 1) => {
      const world = setup();
      let release!: () => void;
      let arrived!: () => void;
      let left = count;
      const gate = new Promise<void>((r) => { release = r; });
      const waiting = new Promise<void>((r) => { arrived = r; });
      let isHolding = false;
      const slow: typeof fetch = async (input, init) => {
        if (isHolding && left > 0 && String(input).endsWith(part)) {
          left -= 1;
          arrived();
          await gate;
        }
        return world.api.fetch(input, init);
      };
      return { ...world, client: world.make({ fetch: slow }), makeSlow: () => world.make({ fetch: slow }), startHolding: () => { isHolding = true; }, waiting, release };
    };
    const emailOf = async (client: Client) => ((await (await client.apiFetch('/api/me')).json()) as { email: string }).email;
    const patch = (client: Client) => client.apiFetch('/api/me', { method: 'PATCH', body: 'A 的內容' });
    const bodiesSent = (api: ReturnType<typeof createFakeOAuthApi>) => api.requests.filter((r) => r.body === 'A 的內容').length;
    const expectSignedInAs = async (email: string, client: Client, api: ReturnType<typeof createFakeOAuthApi>, make: () => Client) => {
      expect(await emailOf(client)).toBe(email);
      api.expireAccessTokens();
      expect(await emailOf(client)).toBe(email);
      expect(await emailOf(make())).toBe(email);
    };

    it.each([
      ['登出後登入別的帳號', true, FAKE_OTHER_EMAIL],
      ['沒登出就登入別的帳號', false, FAKE_OTHER_EMAIL],
      ['登出後同一個帳號再登入', true, FAKE_EMAIL],
    ])('%s：遲到的 401 不重送，也不影響現在的登入', async (_what, withLogout, email) => {
      const t = hold('/api/me');
      await t.client.login(FAKE_EMAIL, FAKE_PASSWORD);
      t.startHolding();
      const sending = patch(t.client);
      await t.waiting;
      if (withLogout) await t.client.logout();
      t.api.expireAccessTokens();
      await t.client.login(email, FAKE_PASSWORD);
      t.release();

      await expect(sending).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(bodiesSent(t.api)).toBe(1);
      expect(t.onReauthRequired).not.toHaveBeenCalled();
      await expectSignedInAs(email, t.client, t.api, t.make);
    });

    it('只登出、還沒登入：不重送，也不再要求一次重新登入', async () => {
      const t = hold('/api/me');
      await t.client.login(FAKE_EMAIL, FAKE_PASSWORD);
      t.startHolding();
      const sending = patch(t.client);
      await t.waiting;
      await t.client.logout();
      t.release();

      await expect(sending).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(bodiesSent(t.api)).toBe(1);
      expect(t.onReauthRequired).not.toHaveBeenCalled();
    });

    it.each([
      ['401 之後等 refresh', false, false],
      ['401 之後等 refresh，refresh 被拒絕', false, true],
      ['剛載入頁面、先等 refresh', true, false],
      ['剛載入頁面、先等 refresh，refresh 被拒絕', true, true],
    ])('%s 時登入別的帳號：不以新帳號送出，也不蓋掉或清掉新的登入', async (_what, isReloaded, isRefused) => {
      const t = hold('/api/oauth/token');
      await t.client.login(FAKE_EMAIL, FAKE_PASSWORD);
      const client = isReloaded ? t.makeSlow() : t.client;
      t.api.expireAccessTokens();
      if (isRefused) await swapRefreshToken(t.storage, '已撤銷');
      t.startHolding();
      const sending = patch(client);
      await t.waiting;
      await client.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      const before = bodiesSent(t.api);
      t.release();

      await expect(sending).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(bodiesSent(t.api)).toBe(before);
      expect(t.onReauthRequired).not.toHaveBeenCalled();
      await expectSignedInAs(FAKE_OTHER_EMAIL, client, t.api, t.make);
    });

    it('前一個帳號的 refresh 還沒回應：新帳號的請求不跟著它失敗', async () => {
      const t = hold('/api/oauth/token');
      await t.client.login(FAKE_EMAIL, FAKE_PASSWORD);
      t.api.expireAccessTokens();
      t.startHolding();
      const sending = patch(t.client);
      await t.waiting;
      await t.client.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      t.api.expireAccessTokens();
      sending.catch(() => undefined);
      const mine = emailOf(t.client);
      await new Promise((r) => setTimeout(r, 20));
      t.release();

      expect(await mine).toBe(FAKE_OTHER_EMAIL);
      await expect(sending).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(t.onReauthRequired).not.toHaveBeenCalled();
    });

    it('新的登入正在寫入時送出的請求：不改用新帳號重送', async () => {
      const t = setup();
      await t.client.login(FAKE_EMAIL, FAKE_PASSWORD);
      t.api.expireAccessTokens();
      const save = t.storage.saveSession;
      let sending!: Promise<Response>;
      t.storage.saveSession = async (session) => {
        sending = patch(t.client);
        sending.catch(() => undefined);
        await save(session);
      };
      await t.client.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);

      await expect(sending).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(bodiesSent(t.api)).toBe(1);
      await expectSignedInAs(FAKE_OTHER_EMAIL, t.client, t.api, t.make);
    });

    it.each([['有登出', true], ['沒登出', false]])('離線佇列送到一半換帳號（%s）：不記到新帳號名下，新帳號的佇列照常送出', async (_what, withLogout) => {
      const t = hold('/api/me');
      const conflicts = createMemoryConflictStore();
      const store = createMemoryQueueStore();
      const onRejected = vi.fn();
      const send: OfflineSend = async (method, path, body) => {
        const res = await sendViaNewApi(t.client, FAKE_API_BASE, path, { method, body: JSON.stringify(body) });
        if (!res.ok) throw await ApiError.fromResponse(res);
        return res.json();
      };
      const queue = createOfflineQueue({ send, store, ops: [{ type: 'me.patch', keepWhenRejected: true }], conflicts, onRejected });
      const op = (note: string) => ({ type: 'me.patch', method: 'PATCH' as const, path: '/api/me', body: { note } });
      await t.client.login(FAKE_EMAIL, FAKE_PASSWORD);
      await queue.setAccount('a');
      await queue.enqueue(op('A 的'));
      t.startHolding();
      const flushing = queue.flush();
      await t.waiting;
      if (withLogout) {
        await t.client.logout();
        await queue.logout();
      }
      t.api.expireAccessTokens();
      await t.client.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      await queue.setAccount('b');
      await queue.enqueue(op('B 的'));
      t.release();
      await flushing;

      expect(t.api.requests.filter((r) => r.body.includes('A 的'))).toHaveLength(1);
      expect(queue.getSnapshot()).toMatchObject({ accountId: 'b', pending: 1, paused: false });
      expect(await store.list('a')).toHaveLength(withLogout ? 0 : 1);
      expect(await queue.flush()).toMatchObject({ synced: 1, rejected: [] });
      expect([...await conflicts.list('a'), ...await conflicts.list('b')]).toEqual([]);
      expect(onRejected).not.toHaveBeenCalled();
      expect(t.onReauthRequired).not.toHaveBeenCalled();
    });
  });

  it('沒有登入就呼叫 → AUTH_REQUIRED 並通知，不送出任何請求', async () => {
    const { api, client, onReauthRequired } = setup();
    await expect(client.apiFetch(`${FAKE_API_BASE}/api/me`)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(onReauthRequired).toHaveBeenCalled();
    expect(api.requests).toHaveLength(0);
  });

  it('別的請求已經 refresh 過 → 遲到的 401 直接用新 token 重試，不多輪替一次', async () => {
    const { api, storage, onReauthRequired } = setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let held = false;
    const slow: typeof fetch = async (i, init) => {
      const res = await api.fetch(i, init); // 先在 api 端得到結果（此時 token 已過期 → 401）
      if (!held && String(i).endsWith('/api/me')) { held = true; await gate; }
      return res;
    };
    const c = createAuthClient({ apiBase: FAKE_API_BASE, storage, fetch: slow, onReauthRequired });
    await c.login(FAKE_EMAIL, FAKE_PASSWORD);
    api.expireAccessTokens();
    const b = c.apiFetch('/api/me'); // 401 的回應被扣住
    await new Promise((r) => setTimeout(r, 5));
    const a = await c.apiFetch('/api/me'); // 這個走完 refresh＋重試
    expect(a.status).toBe(200);
    release();
    expect((await b).status).toBe(200);
    expect(api.state.refreshCalls).toBe(1);
  });

  it('頁面重新整理後第一次呼叫會自動用 refresh 還原 access token', async () => {
    const { api, storage, make } = setup();
    await make().login(FAKE_EMAIL, FAKE_PASSWORD);
    const reloaded = make();
    const res = await reloaded.apiFetch(`${FAKE_API_BASE}/api/me`);
    expect(res.status).toBe(200);
    expect(api.state.refreshCalls).toBe(1);
    expect(await storage.getRefreshToken()).not.toBeNull();
  });

  it('相對路徑以 apiBase 解析', async () => {
    const { api, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    await client.apiFetch('/api/me');
    expect(api.requests.at(-1)!.url).toBe(`${FAKE_API_BASE}/api/me`);
  });
});

describe('logout', () => {
  it('呼叫 api logout 撤銷 grant；舊 access 與 refresh 都失效；本地清空', async () => {
    const { api, storage, client } = setup();
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    await client.apiFetch(`${FAKE_API_BASE}/api/me`);
    const oldAccess = api.requests.at(-1)!.headers['authorization']!.replace(/^DPoP /, '');
    const oldRefresh = (await storage.getRefreshToken())!;
    expect(api.isAccessValid(oldAccess)).toBe(true);
    await client.logout();
    expect(api.requests.some((r) => r.url.endsWith('/api/oauth/logout') && r.method === 'POST')).toBe(true);
    expect(api.isAccessValid(oldAccess)).toBe(false);
    expect(api.isRefreshRevoked(oldRefresh)).toBe(true);
    expect(client.isAuthenticated()).toBe(false);
    expect(await storage.getRefreshToken()).toBeNull();
    expect(await storage.getKeyPair()).toBeNull();
  });

  it('api logout 失敗（網路錯誤）時仍清掉本地', async () => {
    const { storage } = setup();
    const api2 = createFakeOAuthApi();
    const flaky: typeof fetch = async (i, init) => {
      if (String(i).endsWith('/api/oauth/logout')) throw new TypeError('network down');
      return api2.fetch(i, init);
    };
    const c = createAuthClient({ apiBase: FAKE_API_BASE, storage, fetch: flaky });
    await c.login(FAKE_EMAIL, FAKE_PASSWORD);
    await expect(c.logout()).resolves.toBeUndefined();
    expect(c.isAuthenticated()).toBe(false);
    expect(await storage.getRefreshToken()).toBeNull();
  });

  it('只有 refresh token（重新整理後尚未還原）登出時，先還原再撤銷 grant', async () => {
    const { api, storage, make } = setup();
    await make().login(FAKE_EMAIL, FAKE_PASSWORD);
    const reloaded = make();
    await reloaded.logout();
    expect(api.requests.some((r) => r.url.endsWith('/api/oauth/logout'))).toBe(true);
    expect(await storage.getRefreshToken()).toBeNull();
  });
});

describe('入口 getNewApiAuth（沒有旗標，認證只有這一條路）', () => {
  it('有 VITE_API_BASE_URL → 回同一個單例 client；建立時不呼叫 fetch、不碰 IndexedDB（延遲到第一次使用）', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const idbTouched = vi.fn();
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, get: () => { idbTouched(); return undefined; } });
    vi.stubEnv('VITE_API_BASE_URL', FAKE_API_BASE);
    vi.resetModules();
    const mod = await import('../../src/lib/auth');
    const c = mod.getNewApiAuth();
    expect(c).toBeTruthy();
    expect(mod.getNewApiAuth()).toBe(c);
    expect(c.isAuthenticated()).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(idbTouched).not.toHaveBeenCalled();
    Reflect.deleteProperty(globalThis, 'indexedDB');
  });

  it('沒設 VITE_API_BASE_URL → 明確丟設定錯誤（不要悄悄打到同源）', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.resetModules();
    const mod = await import('../../src/lib/auth');
    expect(() => mod.getNewApiAuth()).toThrow(/VITE_API_BASE_URL/);
  });

  it('旗標已移除：模組不再匯出 isNewApiAuthEnabled／useNewApiAuth', async () => {
    const mod = await import('../../src/lib/auth') as Record<string, unknown>;
    expect(mod.isNewApiAuthEnabled).toBeUndefined();
    expect(mod.useNewApiAuth).toBeUndefined();
  });
});
