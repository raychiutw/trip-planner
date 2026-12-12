/**
 * 存取範圍（scope）的單一來源：型別、固定順序、使用者文案（名稱＋補充說明）、「會改動資料」標記，
 * 以及存取範圍與成員角色取交集的共用說明。已連結的應用、存取權杖頁、接入說明與同意頁共用這一份
 * （詞彙依 GLOSSARY「第三方存取」）。
 */
import type { components } from '../api/schema';

/** 存取範圍（api 的 enum；api 改 enum 時下面的窮舉檢查編譯會紅）。 */
export type AccessScope = components['schemas']['Account_AccessToken']['scopes'][number];

export type TripRange = components['schemas']['Account_TripRange'];

/** 存取範圍的固定順序（同 api 的 ACCESS_SCOPES）。 */
export const ACCESS_SCOPES = ['trips:read', 'trips:write', 'trips:delete', 'trips:manage', 'favorites:read', 'favorites:write'] as const satisfies readonly AccessScope[];
type MissingScope = Exclude<AccessScope, (typeof ACCESS_SCOPES)[number]>;
const assertAllScopes: [MissingScope] extends [never] ? true : MissingScope = true;
void assertAllScopes;

/** 一定要有的範圍（MCP 至少要能讀；api 沒勾會回 400）。 */
export const REQUIRED_ACCESS_SCOPE: AccessScope = 'trips:read';

export function isAccessScope(s: unknown): s is AccessScope {
  return typeof s === 'string' && (ACCESS_SCOPES as readonly string[]).includes(s);
}

interface ScopeInfo {
  label: string;
  /** 補充說明（同意頁、建立表單、接入說明顯示）。 */
  desc?: string;
  /** 會改動資料的存取範圍，介面以警示底色區分。 */
  write: boolean;
}

const ACCESS_SCOPE_INFO: Record<AccessScope, Required<ScopeInfo>> = {
  'trips:read': { label: '查看行程', desc: '讀取行程、景點與筆記', write: false },
  'trips:write': { label: '修改行程', desc: '新增、編輯、移動景點與行程內容', write: true },
  'trips:delete': { label: '刪除行程', desc: '刪除景點與整個行程', write: true },
  'trips:manage': { label: '管理成員、邀請與分享連結', desc: '加入或移除旅伴、寄送邀請、建立或關閉分享連結', write: true },
  'favorites:read': { label: '查看收藏', desc: '讀取你收藏的地點', write: false },
  'favorites:write': { label: '修改收藏', desc: '新增、移除收藏', write: true },
};

const SCOPES: Record<string, ScopeInfo> = {
  ...ACCESS_SCOPE_INFO,
  // 預先註冊 OAuth client 的 OIDC 與舊命名
  openid: { label: '身分識別', desc: '識別您的身分（唯一 ID）', write: false },
  profile: { label: '基本資料', desc: '名稱與頭像', write: false },
  email: { label: '電子郵件', desc: '您的電子郵件地址', write: false },
  offline_access: { label: '離線存取', desc: '保持登入，不必每次重新輸入', write: false },
  'trips.read': { label: '查看行程', write: false },
  'trips.write': { label: '修改行程', write: true },
  'read:trips': { label: '查看行程', write: false },
  'write:trips': { label: '修改行程', write: true },
};

/** 未知的存取範圍原樣顯示。 */
export function scopeLabel(scope: string): string {
  return SCOPES[scope]?.label ?? scope;
}

/** 補充說明；沒有就回 undefined。 */
export function scopeDescription(scope: string): string | undefined {
  return SCOPES[scope]?.desc;
}

export function isWriteScope(scope: string): boolean {
  return SCOPES[scope]?.write ?? false;
}

export interface AccessScopeOption {
  key: AccessScope;
  label: string;
  desc: string;
  /** 會改動資料：建立表單的群組 bot 警告會轉紅並點名。 */
  write: boolean;
}

/** 建立表單與接入說明的存取範圍清單（固定順序，含名稱與說明）。 */
export const ACCESS_SCOPE_OPTIONS: readonly AccessScopeOption[] = ACCESS_SCOPES.map((key) => ({ key, ...ACCESS_SCOPE_INFO[key] }));

/** 存取範圍與成員角色取交集的說明（建立表單、接入說明、同意頁共用）。 */
export const INTERSECTION_NOTE = '實際能做的事是存取範圍與你在該行程的角色取交集：你是唯讀旅伴的行程，勾了「修改行程」也改不了。改密碼、刪帳號、管理憑證不在任何存取範圍內。';

/** 指定行程清單上的角色標籤（/api/my-trips 的 role）。 */
export const TRIP_ROLE_LABEL: Record<'owner' | 'member' | 'viewer', string> = { owner: '擁有者', member: '旅伴（可編輯）', viewer: '旅伴（唯讀）' };
