/**
 * `/s/:token`、`/trip/*` 的 OG meta 注入共用部分。
 *
 * Pages 專案沒有 D1 綁定（#1627）：資料一律向 trip-planner-api 的公開端點取得。
 */

/** Pages Function 實際用到的 binding。 */
export interface Env {
  /** trip-planner-api 的網址（wrangler.toml 各環境的 vars）；沒設就只回預設 OG。 */
  API_BASE_URL?: string;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

/** 連結預覽的 crawler 等待時間有限，逾時寧可回預設 OG。 */
const API_TIMEOUT_MS = 2000;

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

/** 在打 api 之前先擋掉明顯的垃圾請求（api 端的分享端點有限流）。 */
export function isValidShareToken(token: string): boolean {
  return TOKEN_RE.test(token);
}

/**
 * 匿名 GET api 的公開端點。回 `{ status, data }`（非 200 時 data 為 null）；
 * 沒設網址、逾時、連線失敗、回應不是 JSON 都回 null —— 呼叫端一律退回原 shell。
 */
export async function fetchPublic<T>(env: Env, path: string): Promise<{ status: number; data: T | null } | null> {
  if (!env.API_BASE_URL) return null;
  try {
    const res = await fetch(`${env.API_BASE_URL}${path}`, { signal: AbortSignal.timeout(API_TIMEOUT_MS) });
    return { status: res.status, data: res.ok ? ((await res.json()) as T) : null };
  } catch {
    return null;
  }
}
