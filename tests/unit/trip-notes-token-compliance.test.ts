/**
 * v2.34.29 PR29 — trip-notes feature 全 token 化 source-grep regression
 *
 * 確保筆記的頁面、清單與編輯視窗沒有 hardcoded font-size，字級一律用 DESIGN.md token。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..');
const FILES = [
  'src/pages/TripNotesPage.tsx',
  'src/components/trip-notes/NoteList.tsx',
  'src/components/trip-notes/NoteSheet.tsx',
];

describe('trip-notes feature — DESIGN.md token compliance (PR29)', () => {
  for (const rel of FILES) {
    it(`${rel} 零 hardcoded font-size`, () => {
      const src = readFileSync(join(ROOT, rel), 'utf8');
      const matches = src.match(/font-size:\s*[\d.]+(?:px|rem)/g) ?? [];
      expect(matches, `應為零，實際: ${matches.join(', ')}`).toEqual([]);
    });
  }
});
