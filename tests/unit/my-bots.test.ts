import { describe, it, expect } from 'vitest';
import { toMyBots, permissionSummary, tripRangeSummary, isExpiringSoon, myBotPath, formatGrantedAt } from '../../src/lib/myBots';

const NOW = new Date('2026-12-11T04:00:00Z').getTime();
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

const token = (over: Record<string, unknown> = {}) => ({
  id: 'at_1', name: '家族群組 MuseBot', tokenHint: 'aB3x', scopes: ['trips:read'], tripRange: { kind: 'all' },
  createdAt: iso(NOW - 2 * DAY), expiresAt: iso(NOW + 28 * DAY), lastUsedAt: null, ...over,
}) as never;
const app = (over: Record<string, unknown> = {}) => ({
  client_id: 'https://claude.ai/oauth/mcp-client-metadata', app_name: 'Claude', app_description: null, app_logo_url: null,
  homepage_url: null, status: 'active', scopes: ['trips:read', 'trips:write'], granted_at: NOW - DAY, kind: 'mcp_oauth',
  trip_range: { kind: 'selected', tripIds: ['a', 'b'] }, ...over,
}) as never;

describe('toMyBots', () => {
  it('權杖與 登入授權合成一張，依建立／授權時間新到舊，各帶類型', () => {
    const bots = toMyBots([token({ id: 'old', createdAt: iso(NOW - 5 * DAY) }), token({ id: 'new', createdAt: iso(NOW - 1000) })], [app()], NOW);
    expect(bots.map((b) => [b.kind, b.id])).toEqual([
      ['token', 'new'],
      ['oauth', 'https://claude.ai/oauth/mcp-client-metadata'],
      ['token', 'old'],
    ]);
    expect(bots[1]!.name).toBe('Claude');
  });

  it('不列已過期的權杖', () => {
    const bots = toMyBots([token({ id: 'gone', expiresAt: iso(NOW - 1000) }), token({ id: 'ok' })], [], NOW);
    expect(bots.map((b) => b.id)).toEqual(['ok']);
  });

  it('已停用的應用照 api 回的列出（停用過濾在 api 做）', () => {
    expect(toMyBots([], [app({ status: 'suspended' })], NOW)).toHaveLength(1);
  });
});

describe('permissionSummary', () => {
  it('只列查看／修改／刪除／管理成員，依固定順序', () => {
    expect(permissionSummary(['trips:manage', 'favorites:read', 'trips:read', 'trips:write', 'trips:delete'])).toEqual(['可查看', '可修改', '可刪除', '可管理成員']);
  });
  it('舊命名的 OAuth 範圍也算，身分類範圍不算', () => {
    expect(permissionSummary(['openid', 'profile', 'trips.read', 'write:trips'])).toEqual(['可查看', '可修改']);
  });
});

describe('tripRangeSummary', () => {
  it('全部行程／N 個行程', () => {
    expect(tripRangeSummary({ kind: 'all' })).toBe('全部行程');
    expect(tripRangeSummary({ kind: 'selected', tripIds: ['a', 'b', 'c'] })).toBe('3 個行程');
  });
});

describe('isExpiringSoon', () => {
  it('權杖到期前 7 天內算即將到期；登入授權永遠不算', () => {
    const [soon] = toMyBots([token({ expiresAt: iso(NOW + 7 * DAY) })], [], NOW);
    const [later] = toMyBots([token({ expiresAt: iso(NOW + 8 * DAY) })], [], NOW);
    const [oauth] = toMyBots([], [app()], NOW);
    expect(isExpiringSoon(soon!, NOW)).toBe(true);
    expect(isExpiringSoon(later!, NOW)).toBe(false);
    expect(isExpiringSoon(oauth!, NOW)).toBe(false);
  });
});

describe('myBotPath', () => {
  it('權杖與 登入授權各自的詳情網址；client_id 是網址時要編碼', () => {
    const [t] = toMyBots([token()], [], NOW);
    const [o] = toMyBots([], [app()], NOW);
    expect(myBotPath(t!)).toBe('/bot/token/at_1');
    expect(myBotPath(o!)).toBe('/bot/oauth/https%3A%2F%2Fclaude.ai%2Foauth%2Fmcp-client-metadata');
  });
});

describe('formatGrantedAt', () => {
  it('授權時間顯示當地日期；壞掉的時間回 null', () => {
    expect(formatGrantedAt(Date.UTC(2026, 11, 2, 4))).toBe('2026年12月2日');
    expect(formatGrantedAt(Number.NaN)).toBeNull();
  });
});
