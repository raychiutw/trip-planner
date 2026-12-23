import { describe, it, expect } from 'vitest';
import { toMyBots, permissionSummary, tripRangeSummary, expiringInDays, myBotPath, formatGrantedAt, revokeConfirmMessage, myBotListMeta, myBotDetailFacts } from '../../src/lib/myBots';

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

  it('預先註冊的登入授權沒有行程範圍時算全部行程', () => {
    const [bot] = toMyBots([], [app({ kind: 'oauth', trip_range: undefined })], NOW);
    expect(bot!.tripRange).toEqual({ kind: 'all' });
    expect(tripRangeSummary(bot!.tripRange)).toBe('全部行程');
  });

  it('登入授權的身分類範圍（openid、profile）不算存取範圍', () => {
    const [bot] = toMyBots([], [app({ scopes: ['openid', 'profile', 'trips:read'] })], NOW);
    expect(bot!.scopes).toEqual(['trips:read']);
  });
});

describe('permissionSummary', () => {
  it('只列查看／修改／刪除／管理成員，依固定順序', () => {
    expect(permissionSummary(['trips:manage', 'favorites:read', 'trips:read', 'trips:write', 'trips:delete'])).toEqual(['可查看', '可修改', '可刪除', '可管理成員']);
  });
  it('收藏類範圍不算行程權限', () => {
    expect(permissionSummary(['favorites:read', 'favorites:write'])).toEqual([]);
  });
});

describe('tripRangeSummary', () => {
  it('全部行程／N 個行程', () => {
    expect(tripRangeSummary({ kind: 'all' })).toBe('全部行程');
    expect(tripRangeSummary({ kind: 'selected', tripIds: ['a', 'b', 'c'] })).toBe('3 個行程');
  });
});

describe('expiringInDays', () => {
  it('權杖到期前 7 天內回剩幾天；其餘與登入授權回 null', () => {
    const [soon] = toMyBots([token({ expiresAt: iso(NOW + 7 * DAY) })], [], NOW);
    const [later] = toMyBots([token({ expiresAt: iso(NOW + 8 * DAY) })], [], NOW);
    const [oauth] = toMyBots([], [app()], NOW);
    expect(expiringInDays(soon!, NOW)).toBe(7);
    expect(expiringInDays(later!, NOW)).toBeNull();
    expect(expiringInDays(oauth!, NOW)).toBeNull();
  });
});

describe('revokeConfirmMessage', () => {
  it('兩種連線方式的文案都含名稱、立即失去存取權、無法復原', () => {
    for (const kind of ['token', 'oauth'] as const) {
      const msg = revokeConfirmMessage({ kind, name: '家族群組 MuseBot' });
      expect(msg).toContain('「家族群組 MuseBot」');
      expect(msg).toContain('立即失去存取權');
      expect(msg).toContain('無法復原');
    }
  });
});

describe('myBotListMeta', () => {
  it('權杖列最後使用與到期日；登入授權列授權時間', () => {
    const [t] = toMyBots([token({ lastUsedAt: iso(NOW - 2 * 60 * 60 * 1000), expiresAt: '2027-01-08T04:00:00Z' })], [], NOW);
    const [o] = toMyBots([], [app({ granted_at: Date.UTC(2026, 11, 2, 4) })], NOW);
    expect(myBotListMeta(t!, NOW)).toEqual(['最後使用：2 小時前', '2027/01/08 到期']);
    expect(myBotListMeta(o!, NOW)).toEqual(['授權於 2026年12月2日']);
    const [broken] = toMyBots([], [app({ granted_at: Number.NaN })], NOW);
    expect(myBotListMeta(broken!, NOW)).toEqual(['授權時間未知']);
  });
});

describe('myBotDetailFacts', () => {
  it('權杖：到期日、最後使用、權杖結尾；登入授權：說明（有才列）與授權於', () => {
    const [t] = toMyBots([token({ expiresAt: '2027-01-08T04:00:00Z' })], [], NOW);
    const [o] = toMyBots([], [app({ app_description: '匯出到行事曆', granted_at: Date.UTC(2026, 11, 2, 4) })], NOW);
    const [bare] = toMyBots([], [app({ granted_at: Number.NaN })], NOW);
    expect(myBotDetailFacts(t!, NOW)).toEqual([
      { label: '到期日', value: '2027/01/08' },
      { label: '最後使用', value: '從未使用' },
      { label: '權杖結尾', value: '…aB3x' },
    ]);
    expect(myBotDetailFacts(o!, NOW)).toEqual([
      { label: '說明', value: '匯出到行事曆' },
      { label: '授權於', value: '2026年12月2日' },
    ]);
    expect(myBotDetailFacts(bare!, NOW)).toEqual([{ label: '授權於', value: '未知' }]);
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
