/**
 * 存取權杖（ADR-0014、#1769）頁面用的常數與純函式。詞彙依 GLOSSARY「第三方存取」。
 *
 * 存取範圍的順序、說明與「會改動資料」標記照 #1766 簽核的 A2；顯示名稱與 api 的 ACCESS_SCOPES 一一對應。
 */

export type AccessScope = 'trips:read' | 'trips:write' | 'trips:delete' | 'trips:manage' | 'favorites:read' | 'favorites:write';

export interface AccessScopeInfo {
  key: AccessScope;
  label: string;
  desc: string;
  /** 會改動資料：建立表單的群組 bot 警告會轉紅並點名。 */
  write: boolean;
}

export const ACCESS_SCOPES: readonly AccessScopeInfo[] = [
  { key: 'trips:read', label: '查看行程', desc: '讀取行程、景點與筆記', write: false },
  { key: 'trips:write', label: '修改行程', desc: '新增、編輯、移動景點與行程內容', write: true },
  { key: 'trips:delete', label: '刪除行程', desc: '刪除景點與整個行程', write: true },
  { key: 'trips:manage', label: '管理成員、邀請與分享連結', desc: '加入或移除旅伴、寄送邀請、建立或關閉分享連結', write: true },
  { key: 'favorites:read', label: '查看收藏', desc: '讀取你收藏的地點', write: false },
  { key: 'favorites:write', label: '修改收藏', desc: '新增、移除收藏', write: true },
];

const BY_KEY = new Map<string, AccessScopeInfo>(ACCESS_SCOPES.map((s) => [s.key, s]));

/** 未知的存取範圍原樣顯示（api 之後新增範圍時不會顯示成空白）。 */
export function accessScopeLabel(scope: string): string {
  return BY_KEY.get(scope)?.label ?? scope;
}

export function isWriteAccessScope(scope: string): boolean {
  return BY_KEY.get(scope)?.write ?? false;
}

/** 建立表單的預設存取範圍：只勾查看行程（ticket 驗收條件）。 */
export const DEFAULT_ACCESS_SCOPES: readonly AccessScope[] = ['trips:read'];

/** 到期天數：預設 30、上限 90（api 必填 1–90）。重新建立一律重設為預設天數。 */
export const ACCESS_TOKEN_DEFAULT_DAYS = 30;
export const ACCESS_TOKEN_MAX_DAYS = 90;
export const ACCESS_TOKEN_EXPIRY_PRESETS = [7, 30, 60, 90] as const;
/** 剩幾天以內算「快到期」：顯示提示並提供「重新建立」。 */
export const ACCESS_TOKEN_SOON_DAYS = 7;
/** 每人同時有效的上限（api 的 ACCESS_TOKEN_LIMIT_PER_USER）。 */
export const ACCESS_TOKEN_LIMIT = 10;

/**
 * 公開 MCP 的網址（MuseBot 設定範例用）。固定指向 production api：
 * 使用者貼進第三方工具的一定是正式環境，不跟著本機或 e2e 的 VITE_API_BASE_URL 走。
 */
export const PUBLIC_MCP_URL = 'https://trip-planner-api-production.lean-lean.workers.dev/mcp';

/** MuseBot 的 mcp.json 範例（`mcpServers.<name>` 的 url＋headers，見研究報告 A2）。 */
export function museBotMcpJson(token: string): string {
  return JSON.stringify({ mcpServers: { tripline: { url: PUBLIC_MCP_URL, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 距離到期還有幾天（無條件進位；已到期 ≤ 0）。 */
export function daysUntil(expiresAt: string, now = Date.now()): number {
  return Math.ceil((new Date(expiresAt).getTime() - now) / DAY_MS);
}

/** 到期日（YYYY/MM/DD，使用者時區）。 */
export function formatExpiryDate(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${p(date.getMonth() + 1)}/${p(date.getDate())}`;
}

/** 從今天起 days 天後的到期日。 */
export function expiryDateAfter(days: number, now = Date.now()): Date {
  return new Date(now + days * DAY_MS);
}

/** 最後使用時間的相對文字；沒用過回「從未使用」。 */
export function formatLastUsed(lastUsedAt: string | null, now = Date.now()): string {
  if (!lastUsedAt) return '從未使用';
  const diff = Math.max(0, now - new Date(lastUsedAt).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return '剛剛';
  if (min < 60) return `${min} 分鐘前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小時前`;
  const day = Math.floor(hr / 24);
  if (day === 1) return '昨天';
  return `${day} 天前`;
}
