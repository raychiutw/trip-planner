/**
 * 存取範圍（scope）的使用者文案，已連結的應用、之後的存取權杖與同意頁共用（詞彙依 GLOSSARY「第三方存取」）。
 */

/** trips:manage 的文案 owner 尚未定案（#1776），定案後只改這裡。 */
export const TRIPS_MANAGE_LABEL = '管理成員、邀請與分享連結';

interface ScopeInfo {
  label: string;
  /** 會改動資料的存取範圍，介面以警示底色區分。 */
  write: boolean;
}

const SCOPES: Record<string, ScopeInfo> = {
  'trips:read': { label: '查看行程', write: false },
  'trips:write': { label: '修改行程', write: true },
  'trips:delete': { label: '刪除行程', write: true },
  'trips:manage': { label: TRIPS_MANAGE_LABEL, write: true },
  'favorites:read': { label: '查看收藏', write: false },
  'favorites:write': { label: '修改收藏', write: true },
  // 預先註冊 OAuth client 的 OIDC 與舊命名
  openid: { label: '身分識別', write: false },
  profile: { label: '基本資料', write: false },
  email: { label: '電子郵件', write: false },
  offline_access: { label: '離線存取', write: false },
  'trips.read': { label: '查看行程', write: false },
  'trips.write': { label: '修改行程', write: true },
  'read:trips': { label: '查看行程', write: false },
  'write:trips': { label: '修改行程', write: true },
};

/** 未知的存取範圍原樣顯示。 */
export function scopeLabel(scope: string): string {
  return SCOPES[scope]?.label ?? scope;
}

export function isWriteScope(scope: string): boolean {
  return SCOPES[scope]?.write ?? false;
}
