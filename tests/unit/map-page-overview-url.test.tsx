/**
 * map-page-overview-url.test.tsx — map-page-multiday-overview TDD red test
 *
 * 驗證 MapPage 切到 overview 時網址寫 `?day=all`；解析網址的行為在 map-page-overview-runtime.test.tsx。
 * 採 source-level regex 檢查，低 context 成本、穩定。
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const mapPagePath = join(process.cwd(), 'src', 'pages', 'MapPage.tsx');
const src = readFileSync(mapPagePath, 'utf-8');

describe('MapPage 切換分頁時寫回網址 (map-page-multiday-overview)', () => {
  it('URL 切 overview 設為 ?day=all', () => {
    // 期望某處有 `set('day', 'all')` 或 `?day=all` 連結字串
    const match = src.match(/set\(['"]day['"]\s*,\s*['"]all['"]\)/) || src.match(/day=all/);
    expect(match, 'MapPage 切 overview 時 URL 應更新為 ?day=all').not.toBeNull();
  });
});
