/**
 * T21：web 的登入與 API 呼叫走新 api（唯一的認證路徑）。
 * 以 T18 的 fake-oauth-api 做 HTTP 邊界級測試（fetch 是唯一被替換的東西，auth 用真的實作、不套全域穿透 mock）：
 *   登入（PKCE＋DPoP）→ API 呼叫帶 Authorization＋DPoP → 401→refresh→重試一次 → 登出撤銷並清除。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('../../src/lib/auth');
import { act, render, renderHook, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { createFakeOAuthApi, FAKE_API_BASE, FAKE_EMAIL, FAKE_OTHER_EMAIL, FAKE_PASSWORD, swapRefreshToken } from './__helpers__/fake-oauth-api';

const navigateMock = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigateMock };
});

type Fake = ReturnType<typeof createFakeOAuthApi>;
let api: Fake;
let fetchSpy: ReturnType<typeof vi.fn>;
let lsWrites: string[];
let idb: IDBFactory;

function installBrowserStubs() {
  api = createFakeOAuthApi();
  fetchSpy = vi.fn((input: RequestInfo | URL, init?: RequestInit) => api.fetch(input, init));
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('indexedDB', idb);
  lsWrites = [];
  const realSetItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
    lsWrites.push(`${k}=${v}`);
    realSetItem.call(this, k, v);
  });
}

async function boot() {
  idb = new IDBFactory();
  installBrowserStubs();
  vi.stubEnv('VITE_API_BASE_URL', FAKE_API_BASE);
  vi.resetModules();
  const auth = await import('../../src/lib/auth');
  const apiClient = await import('../../src/lib/apiClient');
  return { auth, apiClient };
}

beforeEach(() => {
  navigateMock.mockClear();
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

const apiCalls = () => api.requests.filter((r) => !new URL(r.url).pathname.startsWith('/api/oauth/'));

describe('apiClient 走新 api', () => {
  it('登入後 apiFetch 打到 VITE_API_BASE_URL，帶 Authorization: DPoP 與 DPoP proof，且不帶 cookie', async () => {
    const { auth, apiClient } = await boot();
    await auth.getNewApiAuth()!.login(FAKE_EMAIL, FAKE_PASSWORD);
    const me = await apiClient.apiFetch<{ email: string }>('/me');
    expect(me.email).toBe(FAKE_EMAIL);
    const req = apiCalls().at(-1)!;
    expect(req.url).toBe(`${FAKE_API_BASE}/api/me`);
    expect(req.headers['authorization']).toMatch(/^DPoP \S+/);
    expect(req.headers['dpop']).toBeTruthy();
    expect(req.dpopClaims).toMatchObject({ htm: 'GET', htu: `${FAKE_API_BASE}/api/me` });
    // 任何請求都不得打到同源相對路徑（舊 cookie 入口）
    for (const call of fetchSpy.mock.calls) expect(String(call[0])).toMatch(/^https:\/\/api\.test\//);
  });

  it('access token 過期（401）→ single-flight refresh 一次 → 重試一次成功', async () => {
    const { auth, apiClient } = await boot();
    await auth.getNewApiAuth()!.login(FAKE_EMAIL, FAKE_PASSWORD);
    api.expireAccessTokens();
    const results = await Promise.all([apiClient.apiFetch<{ email: string }>('/me'), apiClient.apiFetch<{ email: string }>('/me')]);
    expect(results.map((r) => r.email)).toEqual([FAKE_EMAIL, FAKE_EMAIL]);
    expect(api.state.refreshCalls).toBe(1);
  });

  it('refresh 被拒（invalid_grant）→ 丟 AUTH_REQUIRED(401)、清除本機憑證、導回登入頁（帶 redirect_after）', async () => {
    const assign = vi.fn();
    const { auth, apiClient } = await boot();
    vi.stubGlobal('location', { pathname: '/trips', search: '?selected=x', assign });
    await auth.getNewApiAuth()!.login(FAKE_EMAIL, FAKE_PASSWORD);
    api.expireAccessTokens();
    const storage = auth.createIdbAuthStorage({ indexedDB: idb });
    await swapRefreshToken(storage, 'garbage'); // api 端視為未知 → invalid_grant
    await expect(apiClient.apiFetch('/me')).rejects.toMatchObject({ code: 'AUTH_REQUIRED', status: 401 });
    expect(api.state.refreshCalls).toBe(1); // 只 refresh 一次
    expect(assign).toHaveBeenCalledWith('/login?redirect_after=' + encodeURIComponent('/trips?selected=x'));
    expect(await storage.getRefreshToken()).toBeNull();
    expect(await storage.getKeyPair()).toBeNull();
    expect(auth.getNewApiAuth()!.isAuthenticated()).toBe(false);
  });

  it('尚未登入：受保護路徑不送出任何請求，回 401；公開路徑（public-config）以匿名請求送到新 api', async () => {
    const { apiClient } = await boot();
    vi.stubGlobal('location', { pathname: '/login', search: '', assign: vi.fn() });
    const res = await apiClient.apiFetchRaw('/my-trips');
    expect(res.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
    const pub = await apiClient.apiFetchRaw('/public-config');
    expect(pub.status).toBe(200);
    const sent = api.requests.at(-1)!;
    expect(sent.url).toBe(`${FAKE_API_BASE}/api/public-config`);
    expect(sent.headers['authorization']).toBeUndefined();
  });

  it('搜尋地點需要登入：重新載入後記憶體沒有 token，仍以 IndexedDB 還原登入並帶 DPoP 呼叫 /poi-search', async () => {
    const first = await boot();
    await first.auth.getNewApiAuth()!.login(FAKE_EMAIL, FAKE_PASSWORD);
    vi.resetModules();
    const apiClient = await import('../../src/lib/apiClient');
    const res = await apiClient.apiFetchRaw('/poi-search?q=' + encodeURIComponent('東京'));
    expect(res.status).toBe(200);
    const req = apiCalls().at(-1)!;
    expect(new URL(req.url).pathname).toBe('/api/poi-search');
    expect(req.headers['authorization']).toMatch(/^DPoP \S+/);
    expect(req.dpopClaims).toMatchObject({ htm: 'GET' });
  });
});

describe('登出', () => {
  it('撤銷 refresh token 家族、清除 IndexedDB 憑證與記憶體 token，之後的受保護請求被擋在本機', async () => {
    const { auth } = await boot();
    const client = auth.getNewApiAuth()!;
    await client.login(FAKE_EMAIL, FAKE_PASSWORD);
    const storage = auth.createIdbAuthStorage({ indexedDB: idb });
    const refreshToken = (await storage.getRefreshToken())!;
    expect(refreshToken).toBeTruthy();
    const { logoutSession } = await import('../../src/lib/logout');
    await logoutSession();
    expect(api.requests.some((r) => r.url === `${FAKE_API_BASE}/api/oauth/logout` && r.headers['dpop'])).toBe(true);
    expect(api.isRefreshRevoked(refreshToken)).toBe(true);
    expect(await storage.getRefreshToken()).toBeNull();
    expect(await storage.getKeyPair()).toBeNull();
    expect(client.isAuthenticated()).toBe(false);
  });
});

describe('useCurrentUser 走新 api', () => {
  async function probe() {
    const { fetchCurrentUserViaNewApi } = await import('../../src/lib/auth/transport');
    const { getNewApiAuth } = await import('../../src/lib/auth');
    return { fetchCurrentUserViaNewApi, auth: getNewApiAuth()! };
  }

  it('未登入（沒有任何本機憑證）→ 回 401，不送請求、不導頁（行銷頁等公開頁不會被踢）', async () => {
    await boot();
    const assign = vi.fn();
    vi.stubGlobal('location', { pathname: '/', search: '', assign });
    const { fetchCurrentUserViaNewApi, auth } = await probe();
    const res = await fetchCurrentUserViaNewApi(auth);
    expect(res.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it('重新載入頁面：以 IndexedDB 的 refresh token 還原登入後取得 userinfo（帶 DPoP）', async () => {
    const first = await boot();
    await first.auth.getNewApiAuth()!.login(FAKE_EMAIL, FAKE_PASSWORD);
    vi.resetModules(); // 模擬重新載入：記憶體 token 消失，IndexedDB 還在
    const { fetchCurrentUserViaNewApi, auth } = await probe();
    expect(auth.isAuthenticated()).toBe(false);
    const res = await fetchCurrentUserViaNewApi(auth);
    expect(res.status).toBe(200);
    expect((await res.json()).email).toBe(FAKE_EMAIL);
    const req = api.requests.at(-1)!;
    expect(req.url).toBe(`${FAKE_API_BASE}/api/oauth/userinfo`);
    expect(req.headers['authorization']).toMatch(/^DPoP /);
  });

  it('refresh token 被撤銷 → 回 401 且不導頁（探測是靜默的，由 useRequireAuth 決定要不要導）', async () => {
    const first = await boot();
    await first.auth.getNewApiAuth()!.login(FAKE_EMAIL, FAKE_PASSWORD);
    const storage = first.auth.createIdbAuthStorage({ indexedDB: idb });
    vi.resetModules();
    const assign = vi.fn();
    vi.stubGlobal('location', { pathname: '/', search: '', assign });
    await swapRefreshToken(storage, 'garbage'); // api 端視為未知 → invalid_grant
    const { fetchCurrentUserViaNewApi, auth } = await probe();
    const res = await fetchCurrentUserViaNewApi(auth);
    expect(res.status).toBe(401);
    expect(assign).not.toHaveBeenCalled();
  });
});

describe('useCurrentUser hook', () => {
  it('登入後 hook 取得 user（走新 api 的 userinfo，帶 DPoP，不打同源 cookie 端點）', async () => {
    const { auth } = await boot();
    await auth.getNewApiAuth()!.login(FAKE_EMAIL, FAKE_PASSWORD);
    const { useCurrentUser } = await import('../../src/hooks/useCurrentUser');
    const { result } = renderHook(() => useCurrentUser());
    await waitFor(() => expect(result.current.user).toMatchObject({ email: FAKE_EMAIL }));
    for (const call of fetchSpy.mock.calls) expect(String(call[0])).toMatch(/^https:\/\/api\.test\//);
    expect(api.requests.at(-1)!.url).toBe(`${FAKE_API_BASE}/api/oauth/userinfo`);
  });

  it('未登入 → user 為 null，不送任何請求', async () => {
    await boot();
    const { useCurrentUser } = await import('../../src/hooks/useCurrentUser');
    const { result } = renderHook(() => useCurrentUser());
    await waitFor(() => expect(result.current.user).toBeNull());
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('LoginPage 走新 api 第一方登入', () => {
  async function renderLogin(query = '') {
    const { default: LoginPage } = await import('../../src/pages/LoginPage');
    return render(
      <MemoryRouter initialEntries={[`/login${query ? `?${query}` : ''}`]}>
        <LoginPage />
      </MemoryRouter>,
    );
  }
  const submit = (email: string, password: string) => {
    fireEvent.change(screen.getByTestId('login-email'), { target: { value: email } });
    fireEvent.change(screen.getByTestId('login-password'), { target: { value: password } });
    fireEvent.click(screen.getByTestId('login-submit'));
  };

  it('成功：PKCE＋DPoP 登入並兌換 token，導向 /trips；token 不進 localStorage／sessionStorage', async () => {
    const { auth } = await boot();
    await renderLogin();
    submit(FAKE_EMAIL, FAKE_PASSWORD);
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/trips'));
    const login = api.requests.find((r) => r.url === `${FAKE_API_BASE}/api/oauth/login`)!;
    const body = JSON.parse(login.body);
    expect(body).toMatchObject({ client_id: 'tripline-web', code_challenge_method: 'S256' });
    expect(body.dpop_jkt).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(api.tokenRequests().at(-1)!.headers['dpop']).toBeTruthy();
    expect(auth.getNewApiAuth()!.isAuthenticated()).toBe(true);
    const dump = JSON.stringify([lsWrites, { ...sessionStorage }, { ...localStorage }]);
    const storage = auth.createIdbAuthStorage({ indexedDB: idb });
    const rt = (await storage.getRefreshToken())!;
    expect(rt).toBeTruthy();
    expect(dump).not.toContain(rt);
  });

  it('成功且帶 redirect_after → 導向該路徑（與現行一致）', async () => {
    await boot();
    await renderLogin('redirect_after=%2Fexplore');
    submit(FAKE_EMAIL, FAKE_PASSWORD);
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/explore'));
  });

  it('密碼錯誤 → 沿用現有文案「電子郵件或密碼錯誤」、不導頁', async () => {
    await boot();
    await renderLogin();
    submit(FAKE_EMAIL, 'wrong-password');
    await waitFor(() => expect(screen.getByTestId('login-banner-error').textContent).toContain('電子郵件或密碼錯誤'));
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('被限流（429＋Retry-After）→ 顯示鎖定倒數（沿用現有元件）', async () => {
    await boot();
    await renderLogin();
    submit('locked@example.test', 'whatever');
    await waitFor(() => expect(screen.queryByTestId('login-page-locked')).toBeTruthy());
    expect(screen.getByTestId('login-locked-countdown').textContent).toBe('10:00'); // Retry-After: 600
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('網路失敗 → 沿用「網路連線失敗」文案', async () => {
    await boot();
    fetchSpy.mockRejectedValue(new TypeError('offline'));
    await renderLogin();
    submit(FAKE_EMAIL, FAKE_PASSWORD);
    await waitFor(() => expect(screen.getByTestId('login-banner-error').textContent).toContain('網路連線失敗'));
  });
});

describe('別的分頁換了登入 (#1947)', () => {
  const loginInAnotherTab = async (auth: typeof import('../../src/lib/auth'), email: string) => {
    const other = auth.createAuthClient({ apiBase: FAKE_API_BASE, storage: auth.createIdbAuthStorage({ indexedDB: idb }), fetch: api.fetch });
    await other.login(email, FAKE_PASSWORD);
    return other;
  };
  const stubLocation = (pathname: string, search = '') => {
    const location = { pathname, search, assign: vi.fn(), reload: vi.fn() };
    vi.stubGlobal('location', location);
    return location;
  };
  const focusTab = () => fireEvent(window, new Event('focus'));

  it('換成別的帳號：說明並提供重新載入，頁面留在原使用者、不導去登入頁，內容不送出', async () => {
    const { auth, apiClient } = await boot();
    const location = stubLocation('/trips', '?selected=x');
    await auth.getNewApiAuth().login(FAKE_EMAIL, FAKE_PASSWORD);
    const { useCurrentUser } = await import('../../src/hooks/useCurrentUser');
    const { ServerStatusBanner } = await import('../../src/components/ServerStatusBanner');
    const { AUTH_HINT_KEY } = await import('../../src/lib/authHint');
    const first = renderHook(() => useCurrentUser());
    await waitFor(() => expect(first.result.current.user).toMatchObject({ email: FAKE_EMAIL }));
    render(<ServerStatusBanner />);

    const other = await loginInAnotherTab(auth, FAKE_OTHER_EMAIL);
    api.expireAccessTokens();
    await expect(apiClient.apiFetch('/me', { method: 'PATCH', body: 'A 的內容' })).rejects.toMatchObject({ status: 401 });

    expect((await screen.findByTestId('account-changed-banner')).textContent).toContain('別的帳號');
    expect(location.assign).not.toHaveBeenCalled();
    const again = renderHook(() => useCurrentUser());
    await waitFor(() => expect(again.result.current.user).not.toBeUndefined());
    expect(again.result.current.user).toMatchObject({ email: FAKE_EMAIL });
    expect(localStorage.getItem(AUTH_HINT_KEY)).toBe('1');
    expect(await (await other.apiFetch('/api/me')).json()).toMatchObject({ email: FAKE_OTHER_EMAIL });

    fireEvent.click(screen.getByRole('button', { name: '重新載入' }));
    expect(location.reload).toHaveBeenCalledOnce();
  });

  it('切回分頁就發現換了帳號，不必等到存檔；自己的帳號登入回來就收起', async () => {
    const { auth } = await boot();
    stubLocation('/trips');
    await auth.getNewApiAuth().login(FAKE_EMAIL, FAKE_PASSWORD);
    const { useStoredLoginCheck } = await import('../../src/hooks/useStoredLoginCheck');
    const { ServerStatusBanner } = await import('../../src/components/ServerStatusBanner');
    const Host = () => { useStoredLoginCheck(); return <ServerStatusBanner />; };
    render(<Host />);
    await loginInAnotherTab(auth, FAKE_OTHER_EMAIL);
    const sent = api.requests.length;
    focusTab();
    expect(await screen.findByTestId('account-changed-banner')).toBeTruthy();
    expect(api.requests).toHaveLength(sent);
    await loginInAnotherTab(auth, FAKE_EMAIL);
    focusTab();
    await waitFor(() => expect(screen.queryByTestId('account-changed-banner')).toBeNull());
  });

  it.each([
    ['redirect_after=%2Fexplore', '/explore'],
    ['redirect_after=%2F%2Fevil.test', '/trips'],
    ['invitation=a%2Fb', '/invite?token=a%2Fb'],
    ['', '/trips'],
  ])('停在登入頁（%s）時別的分頁登入了：提供重新載入，前往 %s', async (query, target) => {
    const { auth } = await boot();
    const location = stubLocation('/login', query && `?${query}`);
    const { default: LoginPage } = await import('../../src/pages/LoginPage');
    render(<MemoryRouter initialEntries={[`/login?${query}`]}><LoginPage /></MemoryRouter>);
    focusTab();
    await loginInAnotherTab(auth, FAKE_OTHER_EMAIL);
    expect(screen.queryByTestId('login-elsewhere')).toBeNull();
    focusTab();
    expect((await screen.findByTestId('login-elsewhere')).textContent).toContain('已經登入');
    fireEvent.click(screen.getByRole('button', { name: '重新載入' }));
    expect(location.assign).toHaveBeenCalledWith(target);
  });

  it('登入成功就更新瀏覽器記住的帳號，不等下次讀到使用者資料', async () => {
    await boot();
    const { createIdbQueueStore } = await import('../../src/lib/offline/queueStore');
    await createIdbQueueStore().setAccountId('前一個帳號');
    const { default: LoginPage } = await import('../../src/pages/LoginPage');
    render(<MemoryRouter initialEntries={['/login']}><LoginPage /></MemoryRouter>);
    fireEvent.change(screen.getByTestId('login-email'), { target: { value: FAKE_OTHER_EMAIL } });
    fireEvent.change(screen.getByTestId('login-password'), { target: { value: FAKE_PASSWORD } });
    fireEvent.click(screen.getByTestId('login-submit'));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/trips'));
    expect(await createIdbQueueStore().getAccountId()).toBe(FAKE_OTHER_EMAIL);
  });

  describe('離線佇列與登入的帳號', () => {
    const NOTE = { type: 'note.create', method: 'POST' as const, path: '/api/trips/t1/notes', body: { text: 'B 的修改' } };
    const withQueueOfOther = async () => {
      const { auth } = await boot();
      const { getOfflineQueue } = await import('../../src/lib/offline');
      const { createIdbQueueStore } = await import('../../src/lib/offline/queueStore');
      const store = createIdbQueueStore();
      await store.append(FAKE_OTHER_EMAIL, NOTE);
      await auth.getNewApiAuth().login(FAKE_EMAIL, FAKE_PASSWORD);
      const queue = getOfflineQueue();
      await queue.setAccount(FAKE_EMAIL);
      return { auth, queue, store };
    };

    it('授權頁換帳號（撤銷沒送達）：新帳號的離線修改不以主登入的舊帳號送出，也不消失', async () => {
      const { queue, store } = await withQueueOfOther();
      const { useAuthorizeFlow } = await import('../../src/hooks/useAuthorizeFlow');
      const { result } = renderHook(() => useAuthorizeFlow({ requestId: 'req1' }));
      await waitFor(() => expect(result.current.view.kind).not.toBe('init'));
      fetchSpy.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => (String(input).endsWith('/api/oauth/logout') ? Promise.reject(new TypeError('Failed to fetch')) : api.fetch(input, init)));
      await act(async () => { await result.current.switchAccount(); });
      await act(async () => { await result.current.login(FAKE_OTHER_EMAIL, FAKE_PASSWORD, false); });
      await queue.flush();
      expect(api.requests.filter((r) => r.url.endsWith(NOTE.path))).toEqual([]);
      expect(await store.list(FAKE_OTHER_EMAIL)).toHaveLength(1);
      expect(await store.getAccountId()).toBe(FAKE_OTHER_EMAIL);
      expect(queue.getSnapshot().accountId).toBe(FAKE_EMAIL);
    });

    it('佇列與登入的帳號不同時不送出，修改留著；帳號一致後才送', async () => {
      const { auth, queue, store } = await withQueueOfOther();
      await queue.setAccount(FAKE_OTHER_EMAIL);
      await queue.flush();
      expect(api.requests.filter((r) => r.url.endsWith(NOTE.path))).toEqual([]);
      expect(await store.list(FAKE_OTHER_EMAIL)).toHaveLength(1);
      expect(queue.getSnapshot().paused).toBe(true);
      await auth.getNewApiAuth().login(FAKE_OTHER_EMAIL, FAKE_PASSWORD);
      await queue.setAccount(FAKE_OTHER_EMAIL);
      await queue.flush();
      expect(api.requests.filter((r) => r.url.endsWith(NOTE.path))).toHaveLength(1);
    });

    const sentNotes = () => api.requests.filter((r) => r.url.endsWith(NOTE.path));
    const loginUnknown = async (email: string) => {
      const env = await withQueueOfOther();
      await env.store.append(FAKE_EMAIL, { ...NOTE, body: { text: 'A 的修改' } });
      const net = { isUserinfoDown: true, isDown: false };
      fetchSpy.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
        if (net.isDown) return Promise.reject(new TypeError('Failed to fetch'));
        if (net.isUserinfoDown && String(input).endsWith('/api/oauth/userinfo')) return Promise.resolve(new Response('{}', { status: 503 }));
        return api.fetch(input, init);
      });
      const { rememberSignedInAccount } = await import('../../src/lib/signedInAccount');
      const { useQueueAccountResume } = await import('../../src/hooks/useQueueAccountResume');
      const { sendOrQueue } = await import('../../src/lib/offline/sendOrQueue');
      await rememberSignedInAccount(await env.auth.getNewApiAuth().login(email, FAKE_PASSWORD));
      renderHook(() => useQueueAccountResume());
      return { ...env, net, sendOrQueue };
    };

    it('登入後問不到帳號：連得上就直接送，連不上就回報沒存到，都不進前一個帳號的佇列', async () => {
      const { auth, net, queue, store, sendOrQueue } = await loginUnknown(FAKE_OTHER_EMAIL);
      await queue.flush();
      expect(sentNotes()).toEqual([]);
      const send = () => auth.getNewApiAuth().apiFetch(NOTE.path, { method: 'POST', body: 'B 的新修改' });
      expect(await sendOrQueue(NOTE, send)).toMatchObject({ queued: false });
      expect(sentNotes()).toHaveLength(1);
      net.isDown = true;
      const { ApiError } = await import('../../src/lib/errors');
      await expect(sendOrQueue(NOTE, () => Promise.reject(new ApiError('NET_OFFLINE', 0)))).rejects.toMatchObject({ status: 0 });
      expect(await store.list(FAKE_EMAIL)).toHaveLength(1);
      expect(await store.getAccountId()).toBeNull();
      await queue.restore();
      expect(queue.getSnapshot()).toMatchObject({ accountId: null, paused: true });
    });

    it.each([
      ['別的帳號', FAKE_OTHER_EMAIL, 'B 的修改'],
      ['同一個帳號', FAKE_EMAIL, 'A 的修改'],
    ])('問到帳號後自動續送，不必重新載入（%s）', async (_, email, text) => {
      const { auth, net, queue, store } = await loginUnknown(email);
      fireEvent(window, new Event('online'));
      await waitFor(() => expect(fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('/api/oauth/userinfo')).length).toBeGreaterThan(1));
      expect(queue.getSnapshot().accountId).toBeNull();
      net.isUserinfoDown = false;
      focusTab();
      await waitFor(() => expect(sentNotes()).toHaveLength(1));
      expect(sentNotes()[0]!.body).toContain(text);
      await waitFor(() => expect(queue.getSnapshot()).toMatchObject({ accountId: email, paused: false }));
      expect(await store.getAccountId()).toBe(email);
      expect(auth.getNewApiAuth().getAccount()).toBe(email);
      expect((await auth.createIdbAuthStorage({ indexedDB: idb }).readSession()).account).toBe(email);
      expect(await store.list(email === FAKE_EMAIL ? FAKE_OTHER_EMAIL : FAKE_EMAIL)).toHaveLength(1);
    });

    it('接回前一個帳號的途中改由別人登入且問不到帳號：佇列不留在前一個帳號', async () => {
      const { auth, net, queue, store } = await loginUnknown(FAKE_EMAIL);
      const { rememberSignedInAccount, resumeQueueAccount } = await import('../../src/lib/signedInAccount');
      const setAccount = queue.setAccount.bind(queue);
      vi.spyOn(queue, 'setAccount').mockImplementationOnce(async (id) => {
        net.isUserinfoDown = true;
        await rememberSignedInAccount(await auth.getNewApiAuth().login(FAKE_OTHER_EMAIL, FAKE_PASSWORD));
        await setAccount(id);
      });
      net.isUserinfoDown = false;
      await resumeQueueAccount();
      expect(auth.getNewApiAuth().getAccount()).toBeNull();
      expect(queue.getSnapshot()).toMatchObject({ accountId: null, paused: true });
      expect(sentNotes()).toEqual([]);
      expect(await store.list(FAKE_EMAIL)).toHaveLength(1);
      net.isUserinfoDown = false;
      await resumeQueueAccount();
      expect(queue.getSnapshot()).toMatchObject({ accountId: FAKE_OTHER_EMAIL, paused: false });
      expect(await store.list(FAKE_EMAIL)).toHaveLength(1);
    });

    it('登入後的頁面讀到使用者資料，就接著續送', async () => {
      const { net, queue } = await loginUnknown(FAKE_OTHER_EMAIL);
      net.isUserinfoDown = false;
      const { useCurrentUser } = await import('../../src/hooks/useCurrentUser');
      renderHook(() => useCurrentUser());
      await waitFor(() => expect(queue.getSnapshot()).toMatchObject({ accountId: FAKE_OTHER_EMAIL, paused: false }));
    });

    it('自己的帳號在別的分頁登入回來：因換帳號暫停的佇列跟著恢復並送出', async () => {
      const { auth, queue, store } = await withQueueOfOther();
      const { useQueueAccountResume } = await import('../../src/hooks/useQueueAccountResume');
      const { useStoredLoginCheck } = await import('../../src/hooks/useStoredLoginCheck');
      stubLocation('/trips');
      renderHook(() => { useStoredLoginCheck(); useQueueAccountResume(); });
      await loginInAnotherTab(auth, FAKE_OTHER_EMAIL);
      api.expireAccessTokens();
      await queue.enqueue(NOTE);
      await queue.flush();
      expect(queue.getSnapshot()).toMatchObject({ accountId: FAKE_EMAIL, paused: true, pending: 1 });
      focusTab();
      await loginInAnotherTab(auth, FAKE_EMAIL);
      expect(queue.getSnapshot().pending).toBe(1);
      focusTab();
      await waitFor(() => expect(queue.getSnapshot()).toMatchObject({ accountId: FAKE_EMAIL, paused: false, pending: 0 }));
      expect(await store.list(FAKE_OTHER_EMAIL)).toHaveLength(1);
    });
  });

  it('在舊分頁按登出：只清自己的本機資料，新帳號記住的帳號、離線修改、快取與帳本都還在', async () => {
    const { auth } = await boot();
    await auth.getNewApiAuth().login(FAKE_EMAIL, FAKE_PASSWORD);
    const { getOfflineQueue } = await import('../../src/lib/offline');
    const { createIdbQueueStore } = await import('../../src/lib/offline/queueStore');
    const { createIdbReadCacheStore } = await import('../../src/lib/offline/readCache');
    const { createIdbLedgerStore } = await import('../../src/lib/expense/ledgerStore');
    const { logoutSession } = await import('../../src/lib/logout');
    await getOfflineQueue().setAccount(FAKE_EMAIL);
    await loginInAnotherTab(auth, FAKE_OTHER_EMAIL);
    const [queueStore, cache, ledgers] = [createIdbQueueStore(), createIdbReadCacheStore(), createIdbLedgerStore()];
    await queueStore.setAccountId(FAKE_OTHER_EMAIL);
    const ledger = { tripId: 't1', settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 0, updatedAt: null }, members: [], expenses: [], myMemberId: null, canWrite: true };
    for (const id of [FAKE_EMAIL, FAKE_OTHER_EMAIL]) {
      await queueStore.append(id, { type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: {} });
      await cache.put(id, 'k', 1);
      await ledgers.put(id, ledger);
    }
    await logoutSession();
    const left = async (id: string) => [(await queueStore.list(id)).length, await cache.get(id, 'k'), (await ledgers.get(id, 't1'))?.tripId];
    expect(await left(FAKE_EMAIL)).toEqual([0, undefined, undefined]);
    expect(await left(FAKE_OTHER_EMAIL)).toEqual([1, 1, 't1']);
    expect(await queueStore.getAccountId()).toBe(FAKE_OTHER_EMAIL);
  });
});
