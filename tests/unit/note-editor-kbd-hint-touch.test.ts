// @vitest-environment node
/**
 * 備註 inline 編輯器的鍵盤捷徑提示（⌘ + ↩ 完成 · esc 關閉）只在有實體鍵盤的裝置
 * 顯示。觸控裝置（手機 / 平板）沒有 ⌘ / esc 鍵 → 提示無意義且誤導使用者，須隱藏。
 *
 * 對象：TimelineRail inline note edit（.tp-rail-note-kbd）
 *
 * 判斷觸控用 `@media (hover: none) and (pointer: coarse)`（無 hover + 粗指標 = 觸控），
 * 比 max-width 斷點精準（觸控筆電仍可有鍵盤，但手機/平板兩條件同時成立）。
 */
import { describe, it, expect } from 'vitest';
import { readTimelineRailSources } from './__helpers__/railSources';

const TIMELINE_RAIL = readTimelineRailSources();

const touchHides = (cls: string) =>
  new RegExp(
    `@media \\(hover: none\\) and \\(pointer: coarse\\)\\s*\\{[\\s\\S]*?\\.${cls}\\s*\\{[^}]*display:\\s*none`,
  );

describe('inline note editor — 鍵盤捷徑提示在觸控裝置隱藏', () => {
  it('TimelineRail 在 touch 裝置隱藏 .tp-rail-note-kbd', () => {
    expect(TIMELINE_RAIL).toMatch(touchHides('tp-rail-note-kbd'));
  });
});
