// @vitest-environment node
/**
 * v2.31.20 fix #121: ExplorePage 搜尋結果 card 的 poi-category 應顯中文 label，
 * 不應 dump Google Places raw enum (e.g. RAMEN_RESTAURANT)。
 *
 * Bug 取證（prod QA）：搜尋「拉麵」3 張結果卡分別顯：
 *   - RAMEN_RESTAURANT
 *   - RESTAURANT
 *   - RAMEN_RESTAURANT
 * 對中文使用者無意義，且不一致（同類別出 2 種 enum）。
 *
 * Fix：走 src/lib/poiCategory.ts 的 `poiCategoryLabel`，把 Google Places 細分 type
 * 轉成中文細類（v2.55.73 起；之前壓成粗類 POI_TYPE_LABELS）。
 *
 * Pure-text grep on source。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = readFileSync(
  path.resolve(__dirname, '../../src/pages/ExplorePage.tsx'),
  'utf8',
);

describe('v2.31.20 → v2.55.73 ExplorePage poi-category 中文化 / 細類化', () => {
  it('v2.55.73 poi-category 走 poiCategoryLabel（細類；未收錄英文 fallback 於 helper 內）', () => {
    const cardMatch = SRC.match(
      /className="poi-category">\{poiCategoryLabel\(poi\.category\)\s*\?\?\s*'POI'\}/,
    );
    expect(cardMatch).not.toBeNull();
  });
});
