import type { components } from '../api/schema';
import { ACCESS_TOKEN_SOON_DAYS, daysUntil, formatExpiryDate, formatLastUsed } from './accessTokens';
import { isAccessScope, type AccessScope, type TripRange } from './accessScopes';

type AccessToken = components['schemas']['Account_AccessToken'];
type ConnectedApp = components['schemas']['Account_ConnectedApp'];

interface MyBotBase { id: string; name: string; scopes: AccessScope[]; tripRange: TripRange; sortAt: number }
export type TokenBot = MyBotBase & { kind: 'token'; tokenHint: string; expiresAt: string; lastUsedAt: string | null };
export type OauthBot = MyBotBase & { kind: 'oauth'; description: string | null; grantedAt: number };
export type MyBot = TokenBot | OauthBot;

export const MY_BOT_KIND_LABEL: Record<MyBot['kind'], string> = { token: '存取權杖', oauth: '登入授權' };

export function toTokenBot(t: AccessToken): TokenBot {
  return {
    kind: 'token', id: t.id, name: t.name, scopes: [...t.scopes], tripRange: t.tripRange, sortAt: new Date(t.createdAt).getTime(),
    tokenHint: t.tokenHint, expiresAt: t.expiresAt, lastUsedAt: t.lastUsedAt,
  };
}

function toOauthBot(a: ConnectedApp): OauthBot {
  return {
    kind: 'oauth', id: a.client_id, name: a.app_name, scopes: a.scopes.filter(isAccessScope), tripRange: a.trip_range ?? { kind: 'all' },
    sortAt: a.granted_at, description: a.app_description, grantedAt: a.granted_at,
  };
}

export function toMyBots(tokens: readonly AccessToken[], apps: readonly ConnectedApp[], now = Date.now()): MyBot[] {
  const bots: MyBot[] = [
    ...tokens.filter((t) => daysUntil(t.expiresAt, now) > 0).map(toTokenBot),
    ...apps.map(toOauthBot),
  ];
  return bots.sort((a, b) => b.sortAt - a.sortAt);
}

const PERMISSIONS: { label: string; scope: AccessScope }[] = [
  { label: '可查看', scope: 'trips:read' },
  { label: '可修改', scope: 'trips:write' },
  { label: '可刪除', scope: 'trips:delete' },
  { label: '可管理成員', scope: 'trips:manage' },
];

export function permissionSummary(scopes: readonly AccessScope[]): string[] {
  return PERMISSIONS.filter((p) => scopes.includes(p.scope)).map((p) => p.label);
}

export function tripRangeSummary(range: TripRange): string {
  return range.kind === 'all' ? '全部行程' : `${range.tripIds.length} 個行程`;
}

export function expiringInDays(bot: MyBot, now = Date.now()): number | null {
  if (bot.kind !== 'token') return null;
  const days = daysUntil(bot.expiresAt, now);
  return days <= ACCESS_TOKEN_SOON_DAYS ? days : null;
}

export function myBotPath(bot: Pick<MyBot, 'kind' | 'id'>): string {
  return `/bot/${bot.kind}/${encodeURIComponent(bot.id)}`;
}

export function revokeConfirmMessage(bot: Pick<MyBot, 'kind' | 'name'>): string {
  return bot.kind === 'token'
    ? `「${bot.name}」會立即失去存取權，貼在 Bot 設定裡的這組存取權杖會失效，無法復原。`
    : `「${bot.name}」會立即失去存取權，登入授權會被撤銷，要再用得在 Bot 那邊重新登入同意，無法復原。`;
}

export function formatGrantedAt(grantedAt: number): string | null {
  const d = new Date(grantedAt);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' }) : null;
}

export function myBotListMeta(bot: MyBot, now = Date.now()): string[] {
  if (bot.kind === 'token') return [`最後使用：${formatLastUsed(bot.lastUsedAt, now)}`, `${formatExpiryDate(new Date(bot.expiresAt))} 到期`];
  const granted = formatGrantedAt(bot.grantedAt);
  return [granted ? `授權於 ${granted}` : '授權時間未知'];
}

export function myBotDetailFacts(bot: MyBot, now = Date.now()): { label: string; value: string }[] {
  if (bot.kind === 'token') {
    return [
      { label: '到期日', value: formatExpiryDate(new Date(bot.expiresAt)) },
      { label: '最後使用', value: formatLastUsed(bot.lastUsedAt, now) },
      { label: '權杖結尾', value: `…${bot.tokenHint}` },
    ];
  }
  return [
    ...(bot.description ? [{ label: '說明', value: bot.description }] : []),
    { label: '授權於', value: formatGrantedAt(bot.grantedAt) ?? '未知' },
  ];
}
