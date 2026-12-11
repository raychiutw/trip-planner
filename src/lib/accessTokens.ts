/**
 * 存取權杖（ADR-0014、#1769）頁面用的常數與純函式。詞彙依 GLOSSARY「第三方存取」。
 *
 * 存取範圍的顯示名稱與「會改動資料」標記沿用共用的 `accessScopes.ts`（已連結的應用、同意頁同一份）；
 * 這裡只補建立表單需要的順序與說明（照 #1766 簽核的 A2）。
 */
import { isWriteScope, scopeLabel } from './accessScopes';

export type AccessScope = 'trips:read' | 'trips:write' | 'trips:delete' | 'trips:manage' | 'favorites:read' | 'favorites:write';

export interface AccessScopeInfo {
  key: AccessScope;
  label: string;
  desc: string;
  /** 會改動資料：建立表單的群組 bot 警告會轉紅並點名。 */
  write: boolean;
}

const SCOPE_DESC: readonly [AccessScope, string][] = [
  ['trips:read', '讀取行程、景點與筆記'],
  ['trips:write', '新增、編輯、移動景點與行程內容'],
  ['trips:delete', '刪除景點與整個行程'],
  ['trips:manage', '加入或移除旅伴、寄送邀請、建立或關閉分享連結'],
  ['favorites:read', '讀取你收藏的地點'],
  ['favorites:write', '新增、移除收藏'],
];

/** 建立表單的存取範圍清單（固定順序）。 */
export const ACCESS_SCOPES: readonly AccessScopeInfo[] = SCOPE_DESC.map(([key, desc]) => ({ key, label: scopeLabel(key), desc, write: isWriteScope(key) }));

/** 建立表單的預設存取範圍：只勾查看行程（ticket 驗收條件）。 */
export const DEFAULT_ACCESS_SCOPES: readonly AccessScope[] = ['trips:read'];

/** 到期天數：預設 30、上限 90（api 必填 1–90）。重新建立一律重設為預設天數。 */
export const ACCESS_TOKEN_DEFAULT_DAYS = 30;
export const ACCESS_TOKEN_MAX_DAYS = 90;
export const ACCESS_TOKEN_EXPIRY_PRESETS = [7, 30, 60, 90] as const;
/** 連續這麼多天沒有使用就自動失效（ADR-0014 研究 D5）。 */
export const ACCESS_TOKEN_IDLE_DAYS = 90;
/** 剩幾天以內算「快到期」：顯示提示並提供「重新建立」。 */
export const ACCESS_TOKEN_SOON_DAYS = 7;
/** 每人同時有效的上限（api 的 ACCESS_TOKEN_LIMIT_PER_USER）。 */
export const ACCESS_TOKEN_LIMIT = 10;

/**
 * 公開 MCP 的網址（MuseBot 設定範例用）。固定指向 production api：
 * 使用者貼進第三方工具的一定是正式環境，不跟著本機或 e2e 的 VITE_API_BASE_URL 走。
 */
export const PUBLIC_MCP_URL = 'https://trip-planner-api-production.lean-lean.workers.dev/mcp';

/** 群組 bot 警告的標題（建立表單與接入說明共用）。 */
export const GROUP_WARNING = '填進群組 bot，等於讓群組成員使用你的權限';

/** 存取範圍與成員角色取交集的說明（建立表單與接入說明共用）。 */
export const INTERSECTION_NOTE = '實際能做的事是存取範圍與你在該行程的角色取交集：你是唯讀旅伴的行程，勾了「修改行程」也改不了。改密碼、刪帳號、管理憑證不在任何存取範圍內。';

/** 說明頁範例裡代替真實權杖的佔位字。 */
export const TOKEN_PLACEHOLDER = '<你的存取權杖>';

/** Claude Code 用 OAuth 連線的指令（加入後在 Claude Code 裡用 /mcp 登入授權）。 */
export const CLAUDE_CODE_OAUTH_COMMAND = `claude mcp add --transport http tripline ${PUBLIC_MCP_URL}`;

/** Claude Code 改用存取權杖的指令（以 --header 帶 Authorization）。 */
export function claudeCodeTokenCommand(token: string): string {
  return `${CLAUDE_CODE_OAUTH_COMMAND} --header "Authorization: Bearer ${token}"`;
}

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
