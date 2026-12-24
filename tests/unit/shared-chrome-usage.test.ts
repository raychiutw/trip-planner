// @vitest-environment node
/**
 * Value: protects=標題列、搜尋欄與對話框只從共用元件建立，退役的樣式與元件不會再出現（#1923）; fails_when=頁面自己寫標題列、搜尋欄或對話框，或又用到退役的 class／元件; why_new=HIG 場景只量得到開得出來的畫面; seam=原始碼; no_claim=畫面外觀（由 HIG 場景負責）
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function walk(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    return e.isDirectory() ? walk(rel) : /\.(tsx?|css)$/.test(e.name) ? [rel] : [];
  });
}

const FILES = [...walk('src'), ...walk('css')].map((file) => ({
  file,
  source: readFileSync(path.join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
}));

const OWNERS: Array<[name: string, pattern: RegExp, files: string[]]> = [
  ['主要頁標題列', /className=\{?["'`]tp-titlebar["'` ]|'tp-titlebar'/, ['src/components/shell/TitleBar.tsx']],
  ['操作面板標題列', /className="tp-stack-head"/, ['src/components/shell/StackPanelHeader.tsx']],
  ['表單標題列', /className=\{?["'`]tp-form-bar["'`$ ]/, ['src/components/form/FormTitleBar.tsx', 'src/components/auth/AuthTitleBar.tsx']],
  ['搜尋欄', /type="search"|role="search(box)?"|className="tp-search-pill"/, ['src/components/shared/SearchField.tsx']],
  ['確認框', /role="alertdialog"/, ['src/components/shared/ConfirmModal.tsx', 'src/components/shared/ConflictModal.tsx']],
];

const RETIRED_CLASSES = [
  'nav-inline-title', 'day-header', 'trip-btn',
  'tp-titlebar-icon-btn', 'tp-titlebar-trip-menu', 'tp-titlebar-trip-picker',
  'tp-page-bottom-bar', 'tp-bottom-nav', 'tp-overflow-menu', 'tp-input-short', 'tp-btn-menu',
  'explore-toolbar',
];

describe('共用外觀只有一個來源（#1923）', () => {
  it.each(OWNERS)('%s只從共用元件建立', (_name, pattern, files) => {
    expect(FILES.filter(({ source }) => pattern.test(source)).map(({ file }) => file).sort()).toEqual([...files].sort());
  });

  it.each(RETIRED_CLASSES)('退役的 .%s 沒有再被使用', (name) => {
    const used = new RegExp(`(?<![\\w-])${name}(?![\\w-]|-)`);
    expect(FILES.filter(({ source }) => used.test(source)).map(({ file }) => file)).toEqual([]);
  });

  it.each(['src/components/TripDatePicker.tsx', 'src/components/shell/TitleBarPrimaryAction.tsx'])('退役的 %s 沒有回來', (file) => {
    expect(existsSync(path.join(ROOT, file))).toBe(false);
  });
});
