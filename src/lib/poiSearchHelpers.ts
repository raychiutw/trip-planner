/** 選地點的搜尋條件與結果整理：新增停留點、換景點與加入備選共用（PlacePicker）。 */
import type { PoiSearchResult } from '../types/poi';

/** Add-stop / change-poi page tabs（search 預設、收藏池、自訂 POI）。 */
export type PoiSearchTab = 'search' | 'favorites' | 'custom';

/** 分類篩選。 */
export type PoiSearchCategory = 'all' | 'attraction' | 'food' | 'hotel' | 'shopping';

export const REGION_OPTIONS = ['全部地區', '沖繩', '東京', '京都', '首爾', '台北'] as const;
export type RegionOption = typeof REGION_OPTIONS[number];

export function matchCategory(category: string | null | undefined, target: PoiSearchCategory): boolean {
  if (target === 'all') return true;
  const cat = (category ?? '').toLowerCase();
  if (target === 'food') return /restaurant|cafe|food|bar|bakery|餐|食/.test(cat);
  if (target === 'hotel') return /hotel|hostel|guest|inn|住宿|飯店/.test(cat);
  if (target === 'shopping') return /shop|mall|market|購物/.test(cat);
  if (target === 'attraction') return /attract|museum|park|temple|景點|公園/.test(cat);
  return false;
}

/**
 * Strict normalize: data 可能是 array 或 { results: [...] }；row 必須有 place_id +
 * name 才保留。
 */
export function normalizeSearchResults(data: unknown): PoiSearchResult[] {
  const rows = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { results?: unknown }).results)
      ? (data as { results: unknown[] }).results
      : [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== 'object') return [];
    const item = row as Record<string, unknown>;
    const id = typeof item.place_id === 'string' ? item.place_id : '';
    const name = typeof item.name === 'string' ? item.name : '';
    if (!id || !name.trim()) return [];
    const rating = typeof item.rating === 'number' ? item.rating : undefined;
    return [{
      place_id: id,
      name,
      address: typeof item.address === 'string' ? item.address : '',
      lat: Number(item.lat) || 0,
      lng: Number(item.lng) || 0,
      category: typeof item.category === 'string' ? item.category : 'poi',
      rating,
    }];
  });
}
