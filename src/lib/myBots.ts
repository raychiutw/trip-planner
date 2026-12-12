import type { components } from '../api/schema';
import { ACCESS_TOKEN_SOON_DAYS, daysUntil } from './accessTokens';

type AccessToken = components['schemas']['Account_AccessToken'];
type ConnectedApp = components['schemas']['Account_ConnectedApp'];
export type TripRange = components['schemas']['Account_TripRange'];

export type MyBot =
  | { kind: 'token'; id: string; name: string; scopes: string[]; tripRange: TripRange; token: AccessToken; sortAt: number }
  | { kind: 'oauth'; id: string; name: string; scopes: string[]; tripRange: TripRange | undefined; app: ConnectedApp; sortAt: number };

export const MY_BOT_KIND_LABEL: Record<MyBot['kind'], string> = { token: '存取權杖', oauth: 'OAuth 連結' };

export function toMyBots(tokens: readonly AccessToken[], apps: readonly ConnectedApp[], now = Date.now()): MyBot[] {
  const bots: MyBot[] = [
    ...tokens
      .filter((t) => daysUntil(t.expiresAt, now) > 0)
      .map((t): MyBot => ({ kind: 'token', id: t.id, name: t.name, scopes: [...t.scopes], tripRange: t.tripRange, token: t, sortAt: new Date(t.createdAt).getTime() })),
    ...apps.map((a): MyBot => ({ kind: 'oauth', id: a.client_id, name: a.app_name, scopes: a.scopes, tripRange: a.trip_range, app: a, sortAt: a.granted_at })),
  ];
  return bots.sort((a, b) => b.sortAt - a.sortAt);
}

const PERMISSIONS: { label: string; scopes: string[] }[] = [
  { label: '可查看', scopes: ['trips:read', 'trips.read', 'read:trips'] },
  { label: '可修改', scopes: ['trips:write', 'trips.write', 'write:trips'] },
  { label: '可刪除', scopes: ['trips:delete'] },
  { label: '可管理成員', scopes: ['trips:manage'] },
];

export function permissionSummary(scopes: readonly string[]): string[] {
  return PERMISSIONS.filter((p) => p.scopes.some((s) => scopes.includes(s))).map((p) => p.label);
}

export function tripRangeSummary(range: TripRange): string {
  return range.kind === 'all' ? '全部行程' : `${range.tripIds.length} 個行程`;
}

export function isExpiringSoon(bot: MyBot, now = Date.now()): boolean {
  return bot.kind === 'token' && daysUntil(bot.token.expiresAt, now) <= ACCESS_TOKEN_SOON_DAYS;
}

export function myBotPath(bot: Pick<MyBot, 'kind' | 'id'>): string {
  return `/bot/${bot.kind}/${encodeURIComponent(bot.id)}`;
}

export const BOT_CONNECT_PATH = '/bot/connect';

export function botRecreatePath(tokenId: string): string {
  return `${BOT_CONNECT_PATH}?from=${encodeURIComponent(tokenId)}`;
}

export function revokeConfirmMessage(name: string): string {
  return `「${name}」會立即失去存取權，已經貼在工具裡的設定會失效，無法復原。`;
}

export function formatGrantedAt(grantedAt: number): string | null {
  const d = new Date(grantedAt);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' }) : null;
}
