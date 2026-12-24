import { describe, it, expect } from 'vitest';
import { deriveRegion, filterFavorites, sortFavorites, type FavoriteSort } from '../../src/lib/favoriteList';

const row = (id: number, poiName: string, poiAddress: string | null, favoritedAt: string, poiType = 'attraction', note: string | null = null) =>
  ({ id, poiName, poiAddress, favoritedAt, poiType, note });

const ROWS = [
  row(1, '首里城', '沖縄県那覇市', '2026-10-02T00:00:00Z'),
  row(2, '一蘭', '東京都渋谷区', '2026-10-03 00:00:00', 'ramen_restaurant'),
  row(3, '美麗海水族館', '沖繩縣本部町', '2026-10-01T00:00:00Z', 'attraction', '下午去'),
  row(4, '飯店', null, '2026-10-02T12:00:00Z', 'hotel'),
];
const ids = (sort: FavoriteSort) => sortFavorites(ROWS, sort).map((r) => r.id);

describe('收藏的排序與篩選（#1921）', () => {
  it('最近與最早依加入時間；兩種日期格式都能比', () => {
    expect(ids('newest')).toEqual([2, 4, 1, 3]);
    expect(ids('oldest')).toEqual([3, 1, 4, 2]);
  });

  it('同一時間加入的維持原本順序', () => {
    const same = ROWS.map((r) => ({ ...r, favoritedAt: '2026-10-01T00:00:00Z' }));
    expect(sortFavorites(same, 'newest').map((r) => r.id)).toEqual([1, 2, 3, 4]);
    expect(sortFavorites(same, 'oldest').map((r) => r.id)).toEqual([1, 2, 3, 4]);
  });

  it('名稱照中文排序，不改動原陣列', () => {
    const names = sortFavorites(ROWS, 'name').map((r) => r.poiName);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'zh-TW')));
    expect(ROWS.map((r) => r.id)).toEqual([1, 2, 3, 4]);
  });

  it('地區把同一區排在一起，區內再依名稱', () => {
    const sorted = ids('region');
    expect(Math.abs(sorted.indexOf(1) - sorted.indexOf(3))).toBe(1);
    const okinawa = sorted.filter((id) => id === 1 || id === 3);
    expect(okinawa).toEqual('首里城'.localeCompare('美麗海水族館', 'zh-TW') < 0 ? [1, 3] : [3, 1]);
  });

  it('「東京都」是東京，不是京都', () => {
    expect(deriveRegion('東京都渋谷区')).toBe('東京');
    expect(deriveRegion('京都府京都市')).toBe('京都');
  });

  it('類型、地區與搜尋同時成立才留下；細分類歸到大類，搜尋也找備註', () => {
    const pick = (query: string, type: string, region: string) => filterFavorites(ROWS, { query, type, region }).map((r) => r.id);
    expect(pick('', 'restaurant', 'all')).toEqual([2]);
    expect(pick('', 'attraction', '沖繩')).toEqual([1, 3]);
    expect(pick('下午', 'attraction', '沖繩')).toEqual([3]);
    expect(pick('下午', 'hotel', 'all')).toEqual([]);
  });
});
