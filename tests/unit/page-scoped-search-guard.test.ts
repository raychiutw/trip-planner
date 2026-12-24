/**
 * W7 搜尋 inline scoped（HIG spec §7）— source-lock guard。
 *
 * 規範：page-level 搜尋只出現在「清單/收藏內容頂」與「加 POI 的 scoped task」內；**地圖 /
 * Bot / 帳號 / Day** 不顯 page-level 搜尋。現況已合規（無違規），本 guard 鎖住現況，防未來
 * 有人在這些頁加上 page-level search UI 而破壞 scoped-search 語意。
 *
 * 判定：source 內是否含 `<SearchField>`、`type="search"` 或 aria-label 含「搜尋」的搜尋輸入標記。
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function src(rel: string): string {
  return readFileSync(join(__dirname, '../../src', rel), 'utf8');
}

// page-level 搜尋 UI 標記：<SearchField>、type="search" 或 aria-label 含「搜尋」。
const SEARCH_UI = /<SearchField\b|type=["']search["']|aria-label=["'][^"']*搜尋/;

describe('W7 — page-level 搜尋不該出現在地圖/Bot/帳號/Day', () => {
  const DISALLOWED: Array<[string, string]> = [
    ['地圖', 'pages/MapPage.tsx'],
    ['全域地圖', 'pages/GlobalMapPage.tsx'],
    ['Bot', 'pages/BotPage.tsx'],
    ['帳號', 'pages/AccountPage.tsx'],
    ['帳號 sheet', 'components/shell/AccountSheet.tsx'],
  ];

  it.each(DISALLOWED)('%s 頁不含 page-level 搜尋 UI', (_label, rel) => {
    expect(src(rel), `${rel} 不應有 page-level 搜尋（scoped search 只在清單/加 POI 流程）`).not.toMatch(SEARCH_UI);
  });
});

describe('W7 — scoped 搜尋允許範圍（清單頁 + 加 POI scoped task）', () => {
  // 允許有搜尋的頁（不斷言必有，只確保這些檔存在、記錄合法範圍；避免上面 disallowed 誤擴張到
  // scoped-task 頁）。
  const ALLOWED = [
    'pages/TripsListPage.tsx',
    'pages/PoiFavoritesPage.tsx',
    'pages/AddStopPage.tsx',
    'pages/ExplorePage.tsx',
    'pages/ChangePoiPage.tsx',
    'pages/AddEntryPage.tsx',
    'pages/EditEntryPage.tsx',
  ];

  it('允許清單的頁面皆存在（防清單漂移）', () => {
    for (const rel of ALLOWED) {
      expect(() => src(rel), `${rel} 應存在於允許清單`).not.toThrow();
    }
  });
});

describe('搜尋欄只有一份實作（#1914）', () => {
  it('src 裡只有 SearchField 自己寫 type="search"', () => {
    const files = readdirSync(join(__dirname, '../../src'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => /type=["']search["']/.test(src(f)))).toEqual([join('components', 'shared', 'SearchField.tsx')]);
  });
});
