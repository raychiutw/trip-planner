import { describe, it, expect } from 'vitest';
import { audienceDefaults } from '../../src/lib/connectBot';

describe('接上新的 Bot：依「誰會使用」帶預設（規格決策 6）', () => {
  it('群組 bot：只勾查看行程、行程範圍預設指定行程', () => {
    expect(audienceDefaults('group')).toEqual({ scopes: ['trips:read'], tripRange: { kind: 'selected', tripIds: [] } });
  });

  it('只有我自己：勾查看＋修改、不勾刪除與管理成員、預設全部行程', () => {
    expect(audienceDefaults('self')).toEqual({ scopes: ['trips:read', 'trips:write'], tripRange: { kind: 'all' } });
  });
});
