/**
 * map-page-polyline-color.test.tsx — TDD red test
 *
 * 驗證 MapPage 的顏色取自 dayPalette；傳給 TpMap 的 props 在 map-page-overview-runtime.test.tsx。
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const mapPagePath = join(process.cwd(), 'src', 'pages', 'MapPage.tsx');
const src = readFileSync(mapPagePath, 'utf-8');

describe('MapPage polyline 顏色 (map-page-multiday-overview)', () => {
  it('MapPage 從 dayPalette import dayColor 或 dayPolylineStyle', () => {
    const match = src.match(/from\s+['"]\.\.\/lib\/dayPalette['"]/);
    expect(match, 'MapPage 應 import dayPalette 以獲取 dayColor(N)').not.toBeNull();
  });
});
