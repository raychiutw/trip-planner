/**
 * 行程內容欄 dark-mode elevation — 兩側仍深黑（owner 2026-07-21 第二輪回報，附截圖）。
 *
 * Context：v2.57.9（PR #1102）在 `.trip-content` 補了 `background: var(--color-secondary)`，
 * 但 `.trip-content` 只是 `.tp-page`（padding 40px + max-width 1440px 置中）內的一個
 * 子框，DayNav / offline banner 等其他兄弟元素、以及 `.tp-page` 自己的左右 padding 區，
 * 全都還是透出 `.app-shell-main` 底下 `.app-shell` 的 base 深色。截圖裡看到的「中間淺一階、
 * 兩側還是深黑」就是這個窄框造成的。
 *
 * 對照組：`/trips`（TripsListPage）用 `.tp-trips-shell` 在最外層（跟 `.tp-shell` 同級）
 * 整片上色，同一份設計沒有這個 band 問題 —— 這裡照抄同一個 pattern，而不是發明新規則：
 * 把 elevation 移到 TripPage 的最外層（`.tp-shell` 疊加一個頁面專屬 class），
 * 讓整欄（不只 .trip-content 那個窄框）都是 --color-secondary，並移除 .trip-content
 * 自己重複的 background（外層已經上色，內層再上同色是 no-op）。
 *
 * 底色分層（#1925）：
 *   .app-shell、內容欄、第三欄   --color-background（頁面底，整欄同色）
 *   卡片、展開明細               --color-secondary
 */
import { describe, it, expect } from 'vitest';
import { readTimelineRailSources } from './__helpers__/railSources';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const TRIP_PAGE = readFileSync(join(__dirname, '../../src/pages/TripPage.tsx'), 'utf8');
const TOKENS_CSS = readFileSync(join(__dirname, '../../css/tokens.css'), 'utf8');
const TIMELINE_RAIL = readTimelineRailSources();

describe('TripPage — 內容欄 elevation 移到最外層（不只 .trip-content 窄框）', () => {
  it('outer wrapper 有頁面專屬 class 疊在 .tp-shell 上', () => {
    expect(TRIP_PAGE).toMatch(/className="tp-shell tp-trip-page-shell"/);
  });

  it('.tp-shell.tp-trip-page-shell 整片是頁面底', () => {
    expect(TRIP_PAGE).toMatch(/\.tp-shell\.tp-trip-page-shell\s*\{[^}]*background: var\(--color-background\);?[^}]*\}/);
  });

  it('.trip-content 不再重複宣告 background（外層已整片上色，內層重複宣告是 no-op 且會誤導下一個人)', () => {
    const tripContentRule = TRIP_PAGE.match(/\.trip-content\s*\{[^}]*\}/)?.[0] ?? '';
    expect(tripContentRule).not.toMatch(/background:/);
  });
});

describe('TimelineRail — 停留點是卡片底', () => {
  it('.tp-rail-card 用 --color-secondary，不依分類換底、也不和頁面底同色；展開明細不另外上底色', () => {
    expect(TOKENS_CSS).toMatch(/\.tp-rail-card\s*\{[^}]*background: var\(--color-secondary\);/);
    expect(TIMELINE_RAIL.match(/\.tp-rail-detail\s*\{[^}]*\}/)![0]).not.toMatch(/background/);
  });
});
