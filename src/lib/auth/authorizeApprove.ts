/**
 * 批准／拒絕授權：（選用）先記下開啟生物辨識登入的意圖，再 POST approve；MCP 授權帶使用者的勾選（#1775）。
 * 回傳兩種結果，由流程 hook 決定畫面；這裡不碰畫面狀態。
 */
import { getAuthorizeAuth } from './index';
import { authorizePath, type IntentValue, type McpGrant } from './authorizeContract';
import { ErrorCode } from '../../types/api';

export type ApproveResult =
  | { kind: 'redirect'; url: string }
  /** MCP 勾選不合規則（api 400 DATA_VALIDATION）：授權請求沒被消耗，使用者可修正後重送；message 是 api 的訊息。 */
  | { kind: 'invalid'; message: string }
  | { kind: 'failed'; reason: 'expired' | 'forbidden' | 'bad-redirect' | 'network' };

async function redirectFrom(res: Response): Promise<ApproveResult> {
  const { redirect_to }: { redirect_to?: string } = await res.json();
  if (!redirect_to || !isSafeRedirect(redirect_to)) return { kind: 'failed', reason: 'bad-redirect' };
  return { kind: 'redirect', url: redirect_to };
}

async function apiError(res: Response): Promise<{ code?: string; message?: string }> {
  try {
    const body = await res.json() as { error?: { code?: string; message?: string } };
    return body.error ?? {};
  } catch {
    return {};
  }
}

/**
 * approve／deny 失敗的分類，依 api 的錯誤碼（trip-planner-api#121）：
 * - 403 → forbidden
 * - OAUTH_REQUEST_GONE（410：不存在、已過期、已使用）→ expired，重送也沒用
 * - MCP 勾選不合規則（400 DATA_VALIDATION，請求沒被消耗）→ invalid，留在同意頁可修正重送；只有帶勾選的 approve 才可能
 * - 其他 → expired（保守：不讓使用者重送一個狀態不明的請求）
 */
async function failureFrom(res: Response, opts: { grant: boolean }): Promise<ApproveResult> {
  if (res.status === 403) return { kind: 'failed', reason: 'forbidden' };
  const { code, message } = await apiError(res);
  if (code === ErrorCode.OAUTH_REQUEST_GONE) return { kind: 'failed', reason: 'expired' };
  if (opts.grant && res.status === 400 && code === ErrorCode.DATA_VALIDATION && message) return { kind: 'invalid', message };
  return { kind: 'failed', reason: 'expired' };
}

/** redirect_to 由 api 組成；這裡是 defense in depth：只接受 https，或本機 loopback 的 http（行動端開發用）。 */
function isSafeRedirect(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  } catch {
    return false;
  }
}

/** 意圖失敗不擋登入：只是沒開啟。網路錯誤與 5xx 最多共試 3 次（間隔 300ms）；4xx 是確定性拒絕，不重試。 */
async function sendEnableIntent(requestId: string): Promise<void> {
  const intent: IntentValue = 'enable';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await getAuthorizeAuth().apiFetch(authorizePath('intent', requestId), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ intent }),
      });
      if (r.status < 500) return;
    } catch { /* 網路錯誤：視同可重試 */ }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

export async function approveAuthorization(
  requestId: string,
  opts: { wantBio: boolean; grant?: McpGrant },
): Promise<ApproveResult> {
  try {
    if (opts.wantBio) await sendEnableIntent(requestId);
    // 預先註冊 client 不帶 body（api 對它帶勾選欄位會回 400）
    const init: RequestInit = opts.grant
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(opts.grant) }
      : { method: 'POST' };
    const res = await getAuthorizeAuth().apiFetch(authorizePath('approve', requestId), init);
    if (!res.ok) return await failureFrom(res, { grant: !!opts.grant });
    return await redirectFrom(res);
  } catch {
    return { kind: 'failed', reason: 'network' };
  }
}

/** 拒絕：api 回帶 error=access_denied 的 redirect_to，導回 client。 */
export async function denyAuthorization(requestId: string): Promise<ApproveResult> {
  try {
    const res = await getAuthorizeAuth().apiFetch(authorizePath('deny', requestId), { method: 'POST' });
    if (!res.ok) return await failureFrom(res, { grant: false });
    return await redirectFrom(res);
  } catch {
    return { kind: 'failed', reason: 'network' };
  }
}
