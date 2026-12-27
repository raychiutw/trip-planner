/**
 * 授權頁（/oauth/authorize）的流程：view 狀態機（init／login／confirm／error）、登入、
 * 生物辨識意圖（wantBio）、批准、拒絕。元件只負責呈現。
 * MCP OAuth client（client.kind = 'mcp_oauth'）多帶 mcp：可勾選的存取範圍、回呼網址主機；批准時帶使用者的勾選（#1775）。
 *
 * seam 是 `getAuthorizeAuth()`；批准本身見 lib/auth/authorizeApprove。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getAuthorizeAuth } from '../lib/auth';
import { approveAuthorization, denyAuthorization, type ApproveResult } from '../lib/auth/authorizeApprove';
import { MY_TRIPS_PATH, REQUEST_ID, USERINFO_PATH, authorizePath, type McpGrant } from '../lib/auth/authorizeContract';
import { ACCESS_SCOPES, REQUIRED_ACCESS_SCOPE, isAccessScope, type AccessScope } from '../lib/accessScopes';
import { classifyLoginError } from '../lib/auth/loginError';
import { clearApiCache } from '../lib/logout';
import { rememberAccountOnly } from '../lib/offline';

/** MCP OAuth 授權的同意資料。 */
export interface McpRequestView {
  /**
   * 步驟 1 列出的存取範圍：api 的 scopes（可勾選）∪ mcp.requested_scopes（client 申請的）∪ 必要的 trips:read，依固定順序。
   * client 沒申請 trips:read 時它也一定在列表裡（標「必要」），不會只出現在摘要。
   */
  options: AccessScope[];
  /** 預設勾選：api 的 scopes ∪ trips:read（依固定順序）。 */
  scopes: AccessScope[];
  /** 回呼網址主機（MCP 規範要求清楚顯示）。 */
  redirectHost: string;
  /** 回呼到 localhost：要加警示。 */
  localhostRedirect: boolean;
}

export interface AuthRequestView {
  appName: string;
  scopes: string[];
  mcp?: McpRequestView;
}

/** 同意頁「指定行程」的選項（GET /api/my-trips）。 */
export interface TripOption {
  tripId: string;
  name: string;
  role: 'owner' | 'member' | 'viewer' | null;
  startDate: string | null;
  endDate: string | null;
}

interface AuthRequestBody {
  client?: { app_name?: string; kind?: string };
  scopes?: unknown;
  redirect_host?: unknown;
  localhost_redirect?: unknown;
  mcp?: unknown;
}

function parseMcp(body: AuthRequestBody): McpRequestView | undefined {
  if (body.client?.kind !== 'mcp_oauth' || !body.mcp || !Array.isArray(body.scopes)) return undefined;
  const offered = new Set<AccessScope>([...body.scopes.filter(isAccessScope), REQUIRED_ACCESS_SCOPE]);
  const requested = (body.mcp as { requested_scopes?: unknown }).requested_scopes;
  const listed = new Set<AccessScope>([...offered, ...(Array.isArray(requested) ? requested.filter(isAccessScope) : [])]);
  return {
    options: ACCESS_SCOPES.filter((s) => listed.has(s)),
    scopes: ACCESS_SCOPES.filter((s) => offered.has(s)),
    redirectHost: typeof body.redirect_host === 'string' ? body.redirect_host : '',
    localhostRedirect: body.localhost_redirect === true,
  };
}

function parseTrips(raw: unknown): TripOption[] | null {
  if (!Array.isArray(raw)) return null;
  const roles = ['owner', 'member', 'viewer'] as const;
  return raw.flatMap((t: Record<string, unknown>) => (typeof t?.tripId === 'string' ? [{
    tripId: t.tripId,
    name: typeof t.name === 'string' && t.name ? t.name : t.tripId,
    role: roles.find((r) => r === t.role) ?? null,
    startDate: typeof t.startDate === 'string' ? t.startDate : null,
    endDate: typeof t.endDate === 'string' ? t.endDate : null,
  }] : []));
}

export type AuthorizeView =
  | { kind: 'init' }
  | { kind: 'login'; error?: string; credential?: boolean }
  | { kind: 'confirm'; request: AuthRequestView; email: string; approveError?: string }
  | { kind: 'error'; message: string };

const OFFLINE: AuthorizeView = { kind: 'error', message: '無法連線，請稍後再試。' };

const FAILURE_MESSAGE: Record<Extract<ApproveResult, { kind: 'failed' }>['reason'], string> = {
  expired: '授權失敗：請求已過期或已使用，請回到 App 重新發起登入。',
  forbidden: '這個帳號沒有權限完成這次授權，請回 App 換用其他帳號或重新發起登入。',
  'bad-redirect': '授權完成但無法回到 App，請回到 App 重新發起登入。',
  network: '無法連線，請稍後再試。',
};

function loginFailure(err: unknown): AuthorizeView {
  const c = classifyLoginError(err);
  if (c.kind === 'invalid') return { kind: 'login', error: '電子郵件或密碼錯誤。', credential: true };
  if (c.kind === 'rate-limited') {
    return { kind: 'login', error: c.retryAfter ? `嘗試次數過多，請 ${Math.ceil(c.retryAfter / 60)} 分鐘後再試。` : '嘗試次數過多，請稍後再試。', credential: false };
  }
  return { kind: 'login', error: '登入失敗，請稍後再試。', credential: false };
}

export function useAuthorizeFlow({ requestId }: { requestId: string }) {
  const [view, setView] = useState<AuthorizeView>({ kind: 'init' });
  const [busy, setBusy] = useState(false);
  const approving = useRef(false);
  // 按專門鈕登入 = 使用者要開啟生物辨識登入；等批准時才送意圖（ADR-0018）。
  const wantBio = useRef(false);

  const loadRequest = useCallback(async (): Promise<AuthorizeView> => {
    const auth = getAuthorizeAuth();
    const reqRes = await auth.apiFetch(authorizePath('request', requestId));
    if (!reqRes.ok) return { kind: 'error', message: '授權請求不存在、已過期或已使用，請回到 App 重新發起登入。' };
    const body = await reqRes.json() as AuthRequestBody;
    const appName = body.client?.app_name?.trim();
    if (!appName || !Array.isArray(body.scopes)) return { kind: 'error', message: '無法確認應用程式資訊，請稍後再試。' };
    const mcp = parseMcp(body);
    if (body.client?.kind === 'mcp_oauth' && (!mcp || !mcp.redirectHost)) return { kind: 'error', message: '無法確認應用程式資訊，請稍後再試。' };
    const meRes = await auth.apiFetch(USERINFO_PATH);
    if (!meRes.ok) return { kind: 'login' };
    const me = await meRes.json() as { email?: string };
    const scopes = body.scopes.filter((s): s is string => typeof s === 'string');
    return { kind: 'confirm', request: { appName, scopes, ...(mcp ? { mcp } : {}) }, email: me.email ?? '' };
  }, [requestId]);

  useEffect(() => {
    if (!REQUEST_ID.test(requestId)) {
      setView({ kind: 'error', message: '授權連結不完整，請回到 App 重新發起登入。' });
      return;
    }
    let cancelled = false;
    (async () => {
      let auth;
      try {
        auth = getAuthorizeAuth();
      } catch {
        if (!cancelled) setView({ kind: 'error', message: '目前無法使用瀏覽器登入，請稍後再試。' });
        return;
      }
      try {
        const restored = auth.isAuthenticated() || (await auth.restoreSession());
        const next: AuthorizeView = restored ? await loadRequest() : { kind: 'login' };
        if (!cancelled) setView(next);
      } catch {
        if (!cancelled) setView(OFFLINE);
      }
    })();
    return () => { cancelled = true; };
  }, [requestId, loadRequest]);

  /** grant：MCP 授權的勾選；預先註冊 client 不帶。 */
  const approve = useCallback(async (grant?: McpGrant) => {
    if (approving.current) return;
    approving.current = true;
    setBusy(true);
    try {
      const r = await approveAuthorization(requestId, { wantBio: wantBio.current, ...(grant ? { grant } : {}) });
      if (r.kind === 'redirect') {
        window.location.assign(r.url);
      } else if (r.kind === 'invalid') {
        // 勾選不合規則：授權請求沒被消耗，留在同意頁顯示 api 的訊息，讓使用者修正後重送
        approving.current = false;
        setView((v) => (v.kind === 'confirm' ? { ...v, approveError: r.message } : v));
      } else {
        setView({ kind: 'error', message: FAILURE_MESSAGE[r.reason] });
      }
    } finally {
      // 成功導向後不再解鎖 approving（避免頁面還在時被連點）；失敗已切到錯誤畫面
      setBusy(false);
    }
  }, [requestId]);

  const deny = useCallback(async () => {
    if (approving.current) return;
    approving.current = true;
    setBusy(true);
    try {
      const r = await denyAuthorization(requestId);
      if (r.kind === 'redirect') window.location.assign(r.url);
      else setView({ kind: 'error', message: r.kind === 'failed' ? FAILURE_MESSAGE[r.reason] : r.message });
    } finally {
      setBusy(false);
    }
  }, [requestId]);

  /** 讀使用者的行程（同意頁「指定行程」用）；失敗回 null。 */
  const loadTrips = useCallback(async (): Promise<TripOption[] | null> => {
    try {
      const res = await getAuthorizeAuth().apiFetch(MY_TRIPS_PATH);
      return res.ok ? parseTrips(await res.json()) : null;
    } catch {
      return null;
    }
  }, []);

  /** 帳密通過後、批准／讀請求之前呼叫 onAuthenticated（頁面據此清掉密碼欄）；回傳帳密是否通過。 */
  const login = useCallback(async (email: string, password: string, enableBio: boolean, onAuthenticated?: () => void): Promise<boolean> => {
    if (busy) return false;
    wantBio.current = enableBio;
    setBusy(true);
    try {
      const account = await getAuthorizeAuth().login(email.trim(), password);
      if (account) await rememberAccountOnly(account).catch(() => undefined);
    } catch (err) {
      setView(loginFailure(err));
      setBusy(false);
      return false;
    }
    onAuthenticated?.();
    try {
      setView(await loadRequest());
    } catch {
      setView(OFFLINE);
    } finally {
      setBusy(false);
    }
    return true;
  }, [busy, loadRequest]);

  const switchAccount = useCallback(async () => {
    await getAuthorizeAuth().logout();
    await clearApiCache();
    wantBio.current = false;
    setView({ kind: 'login' });
  }, []);

  return { view, busy, login, approve, deny, loadTrips, switchAccount };
}
