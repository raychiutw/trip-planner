import { mapNominatimCategory } from './poiCategory';

export type FavoriteSort = 'newest' | 'oldest' | 'name' | 'region';

export const FAVORITE_SORTS: ReadonlyArray<{ value: FavoriteSort; label: string }> = [
  { value: 'newest', label: '最近加入' },
  { value: 'oldest', label: '最早加入' },
  { value: 'name', label: '名稱' },
  { value: 'region', label: '地區' },
];

export const FAVORITE_TYPES = [
  { key: 'all', label: '全部' },
  { key: 'restaurant', label: '餐廳' },
  { key: 'attraction', label: '景點' },
  { key: 'shopping', label: '購物' },
  { key: 'hotel', label: '住宿' },
] as const;

export interface FavoriteFilters {
  /** FAVORITE_TYPES 的 key。 */
  type: string;
  /** 'all' 或 deriveRegion 的結果。 */
  region: string;
}

interface FavoriteLike {
  poiName: string;
  poiAddress: string | null;
  poiType: string;
  favoritedAt: string;
  note: string | null;
}

const REGIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/沖縄|沖繩/i, '沖繩'],
  [/東京/, '東京'],
  [/京都/, '京都'],
  [/大阪/, '大阪'],
  [/釜山|부산/i, '釜山'],
  [/首爾|서울/i, '首爾'],
  [/台北/i, '台北'],
];

export function deriveRegion(addr: string | null | undefined): string {
  if (!addr) return '其他';
  for (const [re, name] of REGIONS) {
    if (re.test(addr)) return name;
  }
  return '其他';
}

/** 沒有時區的「YYYY-MM-DD HH:MM:SS」是 UTC。 */
function addedAt(value: string): number {
  return Date.parse(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`) || 0;
}

const byText = (a: string, b: string) => a.localeCompare(b, 'zh-TW');

export function sortFavorites<T extends FavoriteLike>(rows: readonly T[], sort: FavoriteSort): T[] {
  const byName = (a: T, b: T) => byText(a.poiName, b.poiName);
  const compare: Record<FavoriteSort, (a: T, b: T) => number> = {
    newest: (a, b) => addedAt(b.favoritedAt) - addedAt(a.favoritedAt),
    oldest: (a, b) => addedAt(a.favoritedAt) - addedAt(b.favoritedAt),
    name: byName,
    region: (a, b) => byText(deriveRegion(a.poiAddress), deriveRegion(b.poiAddress)) || byName(a, b),
  };
  return [...rows].sort(compare[sort]);
}

export function filterFavorites<T extends FavoriteLike>(rows: readonly T[], { query, type, region }: FavoriteFilters & { query: string }): T[] {
  const q = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (type !== 'all' && mapNominatimCategory(row.poiType) !== type) return false;
    if (region !== 'all' && deriveRegion(row.poiAddress) !== region) return false;
    return !q || `${row.poiName} ${row.poiAddress ?? ''} ${row.note ?? ''}`.toLowerCase().includes(q);
  });
}
