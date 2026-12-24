/**
 * 三欄底色（#1925）：中欄與第三欄都是頁面底 --color-background，內容用卡片 --color-secondary 浮起。
 * 第三欄的面板若自己上底色，也要是同一個頁面底，否則會出現一塊不同色的欄。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cssRule, stripCssComments } from './__helpers__/wcag';

const read = (p: string) => stripCssComments(readFileSync(join(__dirname, '../../src', p), 'utf8'));
const PAGE_BG = /background:\s*var\(--color-background\)/;

describe('第三欄底色', () => {
  it('.app-shell-sheet 是頁面底', () => {
    expect(read('components/shell/AppShell.tsx')).toMatch(/\.app-shell-sheet\s*\{\s*background: var\(--color-background\);\s*\}/);
  });

  it.each([
    ['pages/CollabPage.tsx', '.tp-collab-shell'],
    ['pages/TripHealthCheckPage.tsx', '.tp-ai-health-shell'],
    ['pages/TripNotesPage.tsx', '.tp-notes-shell'],
    ['pages/EditTripPage.tsx', '.tp-edit-page-shell'],
    ['pages/AddStopPage.tsx', '.tp-add-stop-page-shell'],
    ['pages/AddEntryPage.tsx', '.tp-add-entry-shell'],
    ['pages/EntryActionPage.tsx', '.tp-entry-action-shell'],
    ['pages/ChangePoiPage.tsx', '.tp-change-poi-page-shell'],
  ])('%s 的 %s 是頁面底，且在第三欄沒有另一套底色', (file, selector) => {
    const src = read(file);
    expect(cssRule(src, selector)).toMatch(PAGE_BG);
    expect(src).not.toContain(`.app-shell-sheet ${selector}`);
  });
});
