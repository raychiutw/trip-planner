/**
 * ExplorePage cover 依分類（v2.54.11，/qa 三色比例稽核 follow-up）。
 *
 * /qa 量測發現探索頁是唯一不符「木棕為主」的頁：cover 用舊的 8 色 hash 裝飾漸層
 * （5/8 冷色 綠/藍/粉紫/紫/teal），整頁 POI grid 像彩虹。改成依 POI 類型
 * （poiTypeToTone）—— cover 是卡的 `--tone-bg` 實色，中間放分類圖示（#1925）。
 *
 * source-grep contract（cover 是 CSS 顏色 + 移除 hash 計算；render 互動見 explore-page.test）。
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const SRC = fs.readFileSync(path.resolve(__dirname, '../../src/pages/ExplorePage.tsx'), 'utf8');

describe('ExplorePage cover 依 POI 類型（v2.54.11）', () => {
  it('cover 是卡的 --tone-bg 實色，不用漸層，並有分類圖示', () => {
    expect(SRC).toMatch(/\.explore-poi-cover\s*\{[^}]*background:\s*var\(--tone-bg\)/);
    expect(SRC).not.toMatch(/gradient\(/);
    expect(SRC).toMatch(/className="explore-poi-cover"[^>]*>\s*<Icon name=\{CATEGORY_ICON/);
  });

  it('移除舊的 8 色裝飾 cover 規則（.explore-poi-cover[data-tone="1..8"]）', () => {
    expect(SRC).not.toMatch(/\.explore-poi-cover\[data-tone="[1-8]"\]/);
  });

  it('移除 place_id char-sum hash（不再算 8 色 tone）', () => {
    expect(SRC).not.toMatch(/placeIdHash/);
    expect(SRC).not.toMatch(/%\s*8\)\s*\+\s*1/);
  });

  it('card data-tone 仍用 poiTypeToTone（分類來源不變）', () => {
    expect(SRC).toMatch(/data-tone=\{poiTypeToTone\(mapNominatimCategory\(poi\.category\)\)\}/);
  });

  it('neutral 用柔褐（不靠 var() fallback）', () => {
    const tokens = fs.readFileSync(path.resolve(__dirname, '../../css/tokens.css'), 'utf-8');
    const rule = tokens.match(/^\[data-tone\] \{([^}]*)\}/m)?.[1] ?? '';
    expect(rule).toMatch(/--tone:\s*var\(--color-accent\)/);
  });
});
