/**
 * TripsListPage — V2 trip landing page (mockup-trip-v2.html parity)
 *
 * Route: /trips
 *
 * Layout:
 *   - Desktop ≥1024px: 3-pane via AppShell (sidebar | trip card grid | preview sheet)
 *   - Mobile <1024px: 2-pane (sidebar hidden, card grid stacked, no preview sheet)
 *
 * Interaction:
 *   - Card click (both viewports): setSearchParams('selected', tripId).
 *     Mobile renders embedded TripPage as full-screen main; desktop swaps the
 *     right sheet to that trip. No /trip/:id navigation.
 *   - Trailing card "+ 新增行程" / empty hero CTA / sidebar new-trip button:
 *     all open NewTripModal, which POSTs /api/trips and selects the new trip.
 *
 * Data:
 *   - GET /api/my-trips → 使用者有權限的行程（含 name / countries / totalDays /
 *     startDate / endDate / memberCount）。2026-07-21 前另外抓 /trips?all=1 拿
 *     metadata，但那支對一般使用者降級成 published-only，行程改為不公開後
 *     名稱全空 → 卡片顯示 tripId。單一來源即可。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MQ_WIDE } from '../lib/breakpoints';
import { readTripView } from '../lib/tripViewState';
import { useNewTrip } from '../contexts/NewTripContext';
import ImportTripButton from '../components/trips/ImportTripButton';
import NextTripHero from '../components/trips/NextTripHero';
import { pickNextTrip, tripStatus } from '../lib/nextTrip';
import { useTripLifecycleConfirm } from '../hooks/useTripLifecycleConfirm';
import AppShell from '../components/shell/AppShell';
import TripTitleSwitcher from '../components/shell/TripTitleSwitcher';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import AccountCircle from '../components/shell/AccountCircle';
import TripCardMenu from '../components/trip/TripCardMenu';
import ShareLinkModal from '../components/share/ShareLinkModal';
import TripActionsMenu from '../components/trip/TripActionsMenu';
// v2.18.0:CollabSheet → CollabPage(獨立路由),InfoSheet wrapper 移除
import Icon from '../components/shared/Icon';
import ToastContainer from '../components/shared/Toast';
import PageErrorState from '../components/shared/PageErrorState';
import { TripSelect } from '../components/TripSelect';
import TripPage, { type TripPageHandle } from './TripPage';
import { useTripPageHandle } from '../contexts/TripPageHandleContext';
import { useTripMainPortal } from '../contexts/TripMainPortalContext';
import { TRIP_MAIN_PORTAL_ID } from '../lib/tripStackRoutes';
import { shortcutAttrs, shortcutTitle } from '../lib/globalShortcuts';
import { useTripSelection, refreshMyTrips, isTripOwner, type MyTrip } from '../hooks/useMyTrips';

const SCOPED_STYLES = `
/* Terracotta preview v2 Section 16 parity: desktop 240px auto-fill cards,
 * compact 2-column cards, and embedded trip detail remains full-page. */
.tp-trips-shell {
  min-height: 100%;
  background: var(--color-secondary);
  height: 100%;
  overflow-y: auto;
  /* TitleBar sticky 從 viewport edge 開始;inner 自己 handle 水平 padding。 */
}
.tp-trips-inner {
  max-width: 1100px;
  margin: 0 auto;
  /* #1445：底部至少讓出浮動 tab bar 的高度（原固定 64px 比 tab bar 佔位少 8px，矮螢幕捲到底時
   * 最後一張「新增行程」卡被蓋住）。 */
  padding: 24px 16px max(64px, calc(var(--nav-overlay-h, 0px) + 16px));
}

/* heading 改用統一 <TitleBar>。.tp-trips-heading 已退役。 */

.tp-trips-grid {
  /* minmax(0, 1fr) 不是 1fr：1fr 的 min 是 auto，會被 card title 撐大讓第二
   * column 溢出 grid right edge。0 強制 min: 0 → column 等寬。 */
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 24px;
  padding: 0;
  list-style: none;
}
.tp-trips-grid-item { min-width: 0; }
.tp-trips-grid-item > .tp-trip-card-wrap { height: 100%; }
.tp-trips-next { margin-top: 16px; }
.tp-trips-next .tp-card-menu-trigger { top: 12px; right: 12px; }
.tp-trips-next .tp-brand-hero-title { padding-right: 32px; }
.tp-trips-next-open {
  margin: 0; padding: 0; border: 0; background: none;
  font: inherit; color: inherit; letter-spacing: inherit; text-align: left;
  cursor: pointer;
}
.tp-trips-next-open::after {
  content: "";
  position: absolute; inset: 0;
  border-radius: inherit;
}
.tp-trips-next .tp-brand-hero:has(.tp-trips-next-open:hover) { filter: brightness(0.98); }
.tp-trips-section-label {
  margin: 22px 4px 6px;
  font-size: var(--font-size-footnote);
  color: var(--color-muted);
}
.tp-trips-section-label + .tp-trips-grid { margin-top: 0; }

/* Block stacking — TitleBar (sticky) + TripPage 自然 stack。
 * 不能用 grid + height: 100% — 那會把 TitleBar 的 sticky containing block
 * 限制在 row 1 (64px) 內，捲動超過 viewport 高度 TitleBar 就被擠出。
 * 需要 containing block 跟 .tp-shell 一樣長,sticky 才能整段 viewport 黏住。 */
.tp-embedded-trip {
  position: relative;
  display: block;
  min-height: 100%;
}
/* .tp-embedded-menu* 樣式已抽到 TripActionsMenu.tsx（TRIP_ACTIONS_MENU_STYLES），
 * 該元件自己 render <style>，這裡不再重複定義。 */
@media (min-width: 1024px) {
  .tp-trips-grid {
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 16px;
  }
}
/* card wrapper 必須 position: relative — kebab menu trigger absolute positioned。
 * 兩個 sibling button 取代 button-in-button (a11y + nested click target 衝突)。 */
.tp-trip-card-wrap {
  position: relative;
}
.tp-trip-card {
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-grouped);
  padding: 0;
  text-decoration: none;
  color: inherit;
  transition: border-color 120ms, box-shadow 120ms, transform 120ms;
  display: flex; flex-direction: column;
  cursor: pointer;
  font-family: inherit;
  text-align: left;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
.tp-trip-card:hover {
  border-color: var(--color-accent);
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}
.tp-trip-card.is-active {
  border-color: var(--color-accent);
  box-shadow: var(--shadow-md);
}
/* #1717：選取圓點原本 absolute 落在封面上；v2.55.89 拿掉封面後會壓到眉標，改成眉標前的行內圓點。 */
.tp-trip-card.is-active .tp-trip-card-eyebrow::before {
  content: "";
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 8px;
  vertical-align: 1px;
  border-radius: var(--radius-full);
  background: var(--color-accent);
  box-shadow: 0 0 0 3px var(--color-accent-subtle);
}
.tp-trip-card-cover {
  height: 88px;
  background: var(--color-tertiary);
  flex-shrink: 0;
}
.tp-trip-card-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  padding: 12px 16px 14px;
  gap: 2px;
}
.tp-trip-card-band {
  position: relative; isolation: isolate; overflow: hidden;
  display: flex; align-items: center; gap: 6px;
  min-height: 58px;
  padding: 12px 48px 12px 16px;
  background: linear-gradient(135deg, var(--color-accent-bg), var(--color-accent-subtle));
  color: var(--color-accent-text);
  flex-shrink: 0;
}
.tp-trip-card-band .svg-icon { width: 16px; height: 16px; flex-shrink: 0; }
.tp-trip-card-band .tp-trip-card-eyebrow {
  min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: var(--font-size-footnote);
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
  color: inherit;
  padding-right: 0;
}
.tp-trip-card-band-art {
  position: absolute; right: -16px; top: -40px; z-index: -1;
  width: 110px; height: 110px; opacity: 0.45;
  fill: none; stroke: currentColor;
}
.tp-trip-card-band-art .is-filled { fill: currentColor; fill-opacity: 0.25; stroke: none; }
.tp-trip-card-status {
  margin-left: auto;
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: var(--radius-full);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: var(--font-size-caption2);
  font-weight: 600;
}
.tp-trip-card[data-ended] .tp-trip-card-band {
  background: var(--color-tertiary);
  color: var(--color-muted);
}
.tp-trip-card[data-ended] .tp-trip-card-band .tp-trip-card-eyebrow { color: var(--color-foreground); }
.tp-trip-card-chevron { display: inline-flex; flex-shrink: 0; margin-left: auto; color: var(--color-muted); }
.tp-trip-card-chevron .svg-icon { width: 15px; height: 15px; }
/* v2.54.8「依目的地三色切換」：行程卡依 destinationTone(countries) 整卡同色（mockup V3）。
   日本=accent 柔褐／台灣=sage／韓國=pink／其餘 hash 輪替。cover 用 tone 漸層、卡身 tone 淡底、
   hover/選取框與選取點都跟 tone。字一律 --color-foreground / --color-muted（不用 --t-deep
   當字 —— light mode sage/粉 -deep 對 -subtle 對比 <4.5:1；色由 cover 漸層 + 卡底承載）。 */
/* v2.55.89 V3 Phase 3：行程卡去封面 + neutral surface（design.md「行程頁不用封面」+ §2.3
   「所有卡同一 system surface」）。destination 三色退場 → 卡身中性 secondary；--t 保留柔褐
   供 hover/選取框/avatar 承載 accent。 */
.tp-trip-card[data-tone="accent"],
.tp-trip-card[data-tone="sage"],
.tp-trip-card[data-tone="pink"] { --t: var(--color-accent); --t-deep: var(--color-accent-deep); --t-subtle: var(--color-secondary); --t-bg: var(--color-tertiary); }
.tp-trip-card[data-tone] { background: var(--color-background); border-color: var(--color-border); }
.tp-trip-card[data-tone]:hover { border-color: var(--t); }
.tp-trip-card[data-tone].is-active { border-color: var(--t); }
.tp-trip-card[data-tone].is-active .tp-trip-card-eyebrow::before { background: var(--t); box-shadow: 0 0 0 3px var(--t-subtle); }
.tp-trip-card[data-tone] .tp-trip-card-avatar { background: var(--t-bg); color: var(--color-foreground); }

.tp-trip-card-eyebrow {
  font-size: var(--font-size-eyebrow);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-muted);
  font-variant-numeric: tabular-nums;
  /* owner 2026-07-19：卡頂右上 ⋯（absolute right:6 + 32px）會蓋到 eyebrow/標題文字（手機長
   * 標題尤明顯）。eyebrow + 標題加 padding-right 讓文字讓開 ⋯ 佔位。 */
  padding-right: 26px;
}
.tp-trip-card-title {
  font-size: var(--font-size-headline);
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.35;
  color: var(--color-foreground);
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.tp-trip-card-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-subheadline);
  color: var(--color-muted);
  font-variant-numeric: tabular-nums;
  margin-top: auto;
}
.tp-trip-card-meta:empty { display: none; }
.tp-trip-card-meta-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Section 4.7：trips toolbar — filter subtabs + sort + search expanding */
.tp-trips-toolbar {
  display: flex; align-items: center; gap: 12px;
  margin-top: 12px;
  flex-wrap: wrap;
}
/* v2.18.0:tabs 在窄螢幕(375px)會把「全部 N」 文字壓到換行(每 tab ~85px)。
 * 改 horizontal scroll 對齊 mockup .tp-add-subtab pattern — tab 不換行,
 * user 滑動切換。Inner-flex 不必 flex:1 等寬,讓內容自然寬度。 */
.tp-trips-tabs {
  display: inline-flex; align-items: center;
  /* §2（owner「功能 tab 一片白色」）：原 --color-secondary 容器與 --color-background
   * active thumb 幾乎同色（#FAF4EA vs #FFFBF5），只靠弱 shadow-sm 分隔 → thumb 讀不出、
   * 整條像一片白色塊。改用略深暖底 track + inset 邊界界定，讓白 thumb 明確浮起。 */
  background: var(--color-hover);
  box-shadow: inset 0 0 0 1px var(--color-border);
  border-radius: var(--radius-full);
  padding: 4px;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none; /* Firefox */
}
.tp-trips-tabs::-webkit-scrollbar { display: none; }
.tp-trips-tab {
  border: 0; background: transparent; cursor: pointer;
  padding: 6px 14px; border-radius: var(--radius-full);
  font: inherit; font-size: var(--font-size-footnote); font-weight: 600;
  color: var(--color-muted);
  display: inline-flex; align-items: center; gap: 6px;
  min-height: var(--spacing-tap-min);
  white-space: nowrap;
  flex-shrink: 0;
}
.tp-trips-tab:hover { color: var(--color-foreground); }
/* Dark track is --color-hover (#48484A); --color-muted is only 3.54:1 on it. */
body.dark .tp-trips-tab:not(.is-active) { color: var(--color-foreground); }
.tp-trips-tab.is-active {
  background: var(--color-background);
  /* W15 a11y：原 --color-accent（舊淺棕） 在 #FFFBF5 上僅 3.65:1（<4.5，axe serious）。
   * 改用較深的 --color-accent-text（#8A6038 ≈ 5.5:1），仍是品牌 terracotta、對比達標。 */
  color: var(--color-accent-text);
  /* 明顯浮起的 thumb 陰影（取代弱 shadow-sm）— 在暖 track 上清楚可辨。 */
  box-shadow: 0 1px 3px rgba(42, 31, 24, 0.16), 0 1px 1px rgba(42, 31, 24, 0.06);
}
.tp-trips-tab-count {
  font-size: var(--font-size-caption2);
  font-weight: 700;
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--color-secondary);
  color: var(--color-muted);
}
.tp-trips-tab.is-active .tp-trips-tab-count {
  background: var(--color-accent-subtle);
  /* #1156：底是 tonal → --color-accent-text-on-tonal。規則見 DESIGN.md §Color Approach。
   * ⚠ 計數是個位數時 axe 掃不到這一處：axe 的 color-contrast 對「內容恰好 1 個字元」的
   *   元素降級成 incomplete（visibleText.length === 1 → messageKey: shortTextContent），
   *   不會進 violations。行程滿 10 筆變兩位數才掃得到。守衛見
   *   tests/unit/trips-list-accent-text.test.ts。 */
  color: var(--color-accent-text-on-tonal);
}
.tp-trips-sort {
  border: 1px solid var(--color-border);
  background: var(--color-background);
  border-radius: var(--radius-full);
  padding: 6px 12px;
  font: inherit; font-size: var(--font-size-footnote); font-weight: 600;
  color: var(--color-foreground); cursor: pointer;
  min-height: var(--spacing-tap-min);
  /* v2.31.81 #3：pill 風格 select — 拔 native chrome + 自訂 chevron right-padding */
  appearance: none; -webkit-appearance: none; -moz-appearance: none;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23B85F2A' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'/></svg>");
  background-repeat: no-repeat;
  background-position: right 10px center;
  background-size: 14px 14px;
  padding-right: 28px;
}
body.dark .tp-trips-sort {
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23FFFBF5' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'/></svg>");
}
.tp-trips-search {
  display: inline-flex; align-items: center; gap: 6px;
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  min-height: var(--spacing-tap-min);
  transition: width 160ms ease;
  overflow: hidden;
  /* rev2 D-review #2：collapsed = 44×44 圓、icon 置中。原 36px 寬 + padding 10+8=18px
     內容區塞不下 24px toggle → overflow:hidden 把 icon 裁掉、偏左上（破版）。 */
  width: var(--spacing-tap-min);
  justify-content: center;
  padding: 0;
}
.tp-trips-search.is-open {
  width: 220px;
  justify-content: flex-start;
  padding: 4px 8px 4px 10px;
}
.tp-trips-search.is-persistent {
  flex: 1 1 220px; min-width: 220px; max-width: 360px;
  width: auto; justify-content: flex-start;
  padding: 4px 12px; color: var(--color-muted);
}
/* 快捷鍵提示只給有實體鍵盤／指標裝置的人；觸控裝置隱藏 */
.tp-trips-toolbar:has(.is-persistent) .tp-trips-tabs { margin-left: auto; }
.tp-trips-search-hint {
  font: inherit; font-size: var(--font-size-caption2); color: var(--color-muted);
  white-space: nowrap;
}
@media (hover: none), (pointer: coarse) { .tp-trips-search-hint { display: none; } }
.tp-trips-search input {
  flex: 1; min-width: 0;
  border: 0; background: transparent;
  /* 16px：iOS Safari 對 <16px 的 input 聚焦會自動放大頁面 */
  font: inherit; font-size: var(--font-size-body); outline: none;
  color: var(--color-foreground);
}
/* input 自己沒有框，焦點畫在外層膠囊；用 :has 限定 input 聚焦，免得 toggle 鈕聚焦時與它自己的 focus ring 疊成兩圈 */
.tp-trips-search:has(input:focus-visible) {
  outline: 2px solid var(--color-focus-ring); outline-offset: 2px;
}
.tp-trips-search-toggle {
  border: 0; background: transparent; cursor: pointer;
  display: grid; place-items: center;
  width: 24px; height: 24px;
  color: var(--color-muted); flex-shrink: 0;
}
.tp-trips-search-toggle:hover { color: var(--color-foreground); }
.tp-trips-search-toggle .svg-icon { width: 16px; height: 16px; }
.tp-trips-search-count {
  font-size: var(--font-size-caption2); color: var(--color-muted);
}

/* Section 4.7：owner avatar — 32x32 circle with first letter fallback。 */
.tp-trip-card-avatar {
  width: 22px; height: 22px;
  border-radius: 50%;
  background: var(--color-accent-subtle);
  color: var(--color-accent-deep);
  display: grid; place-items: center;
  font: inherit; font-weight: 700; font-size: var(--font-size-caption2);
  flex-shrink: 0;
}

/* Trailing "新增行程" card — dashed outline, accent color */
.tp-trip-card-new {
  background: transparent;
  border: 2px dashed var(--color-border);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px;
  min-height: 200px;
  color: var(--color-muted);
  font-weight: 600;
  font-size: var(--font-size-callout);
  transition: border-color 120ms, color 120ms, background 120ms;
}
.tp-trip-card-new:hover {
  /* border 是非文字 UI，門檻 3:1，維持柔褐（DESIGN.md §Color Approach）。 */
  border-color: var(--color-accent);
  /* #1156：hover 後底色換成 --color-accent-subtle（tonal）→ 文字改 -text-on-tonal。
   * 這一處 e2e 掃得到，見 tests/e2e/a11y-axe.spec.js 的 hover 場景。 */
  color: var(--color-accent-text-on-tonal);
  background: var(--color-accent-subtle);
  transform: none;
  box-shadow: none;
}
.tp-trip-card-new .tp-new-icon {
  width: 40px; height: 40px;
  border-radius: 50%;
  background: var(--color-accent-subtle);
  /* #1156 刻意不改：aria-hidden 裝飾圖示，走 3:1 門檻的例外（DESIGN.md §Color Approach）。
   * hover 態另有 --color-accent-fill 覆寫（見下），本來就沒有對比問題。 */
  color: var(--color-accent);
  display: grid; place-items: center;
  font-size: var(--font-size-title3);
  font-weight: 700;
  transition: background 120ms;
}
.tp-trip-card-new:hover .tp-new-icon {
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground);
}
@media (max-width: 760px) {
  .tp-trips-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .tp-trip-card-cover {
    height: 64px;
  }
  .tp-trip-card-new {
    min-height: var(--list-row-min-h);
    flex-direction: row;
    padding: 12px 16px;
  }
  .tp-trip-card-new .tp-new-icon {
    width: 36px;
    height: 36px;
    font-size: var(--font-size-body);
  }
}

/* Empty state hero — when user has 0 trips */
.tp-trips-empty-hero {
  background: linear-gradient(160deg, var(--color-accent-bg), var(--color-accent-subtle));
  border-radius: 28px;
  padding: 40px 24px 32px;
  text-align: center;
  margin-top: 24px;
}
.tp-trips-empty-hero .tp-hero-icon {
  position: relative;
  width: 120px; height: 120px;
  margin: 0 auto 20px;
  border-radius: 50%;
  background: transparent;
  /* #1156 刻意不改：aria-hidden 裝飾 svg，同 .tp-new-icon 的 3:1 例外。 */
  color: var(--color-accent);
  display: grid; place-items: center;
}
.tp-trips-empty-hero .tp-hero-icon-art {
  position: absolute; inset: 0;
  width: 100%; height: 100%;
  fill: none; stroke: currentColor; opacity: 0.6;
}
.tp-trips-empty-hero .tp-hero-icon-art .is-filled { fill: currentColor; fill-opacity: 0.25; stroke: none; }
.tp-trips-empty-hero .tp-hero-icon-glyph { position: relative; }
.tp-trips-empty-hero h2 {
  font-size: var(--font-size-title2);
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--color-foreground);
  margin: 0 0 8px;
}
.tp-trips-empty-hero p {
  color: var(--color-muted);
  font-size: var(--font-size-callout);
  max-width: 420px;
  margin: 0 auto 24px;
  line-height: 1.5;
}
.tp-trips-empty-hero .tp-hero-cta {
  display: inline-flex; align-items: center; gap: 8px;
  min-height: var(--spacing-tap-min);
  padding: 12px 28px;
  border: 0;
  border-radius: var(--radius-full);
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground);
  font-weight: 700;
  font-size: var(--font-size-callout);
  text-decoration: none;
  cursor: pointer;
}
.tp-trips-empty-hero .tp-hero-cta:hover { filter: brightness(0.92); }
.tp-trips-empty-hero .tp-hero-cta .svg-icon { width: 18px; height: 18px; }
.tp-trips-empty-hero .tp-hero-cta:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }

.tp-trips-loading {
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 48px 24px;
  text-align: center;
  color: var(--color-muted);
  margin-top: 24px;
}
.tp-trips-load-error {
  display: flex; flex-direction: column; align-items: center; gap: 12px;
  margin-top: 24px; padding: 32px 24px; text-align: center;
  background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg);
}
.tp-trips-load-error-title { margin: 0; font-weight: 700; color: var(--color-destructive); }
.tp-trips-load-error-desc { margin: 0; font-size: var(--font-size-footnote); color: var(--color-muted); }
.tp-trips-load-error-btn {
  min-height: var(--spacing-tap-min); padding: 8px 16px;
  border: 1px solid var(--color-border-control); border-radius: var(--radius-full);
  background: var(--color-secondary); color: var(--color-foreground);
  font: inherit; font-weight: 600; cursor: pointer;
}
.tp-trips-load-error-btn:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
`;

type TripInfo = MyTrip;

/**
 * destinationTone — 行程卡「依目的地三色切換」(v2.54.8)。
 *
 * 三色當分類/wayfinding 用：每個目的地穩定對應一個 tone，行程一覽照去的地方分色。
 * 常見國家**錨定**（日本=accent 柔褐、台灣=sage、韓國=pink，沿用 coverClass 的
 * .includes + JP>KR>TW 優先序，讓最常見的目的地穩定好看）；其餘國家用 deterministic
 * hash **輪替**這三色（不固定哪國哪色，但每國穩定一色、可擴到任何國家、不退化成全 neutral）。
 * 空/未知 → accent（柔褐，主色預設）。
 *
 * 注意這是「分類用色」（粉在此 = 某目的地，非 POI 語意的吃/收藏）—— DESIGN.md 已記此例外。
 */
export type DestinationTone = 'accent' | 'sage' | 'pink';
const DEST_TONE_CYCLE: readonly DestinationTone[] = ['accent', 'sage', 'pink'];
export function destinationTone(countries: string | null | undefined): DestinationTone {
  const c = (countries ?? '').toUpperCase().trim();
  if (c.includes('JP')) return 'accent';
  if (c.includes('KR')) return 'pink';
  if (c.includes('TW')) return 'sage';
  if (!c) return 'accent';
  // 未錨定國家：FNV-ish 32-bit hash → 三色之一，穩定且分布均勻。
  let h = 0;
  for (let i = 0; i < c.length; i++) h = (Math.imul(h, 31) + c.charCodeAt(i)) >>> 0;
  // h % 3 ∈ {0,1,2} 永遠命中；?? 只為滿足 noUncheckedIndexedAccess，不會觸發。
  return DEST_TONE_CYCLE[h % DEST_TONE_CYCLE.length] ?? 'accent';
}

/** 行程卡外框：持有自己的 ref 給右鍵 / Shift+F10 / Delete（#1695）。 */
function TripCardWrap({ children, renderMenu, className }: {
  children: React.ReactNode;
  renderMenu: (ref: React.RefObject<HTMLDivElement | null>) => React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  return <div ref={ref} className={className ? `tp-trip-card-wrap ${className}` : 'tp-trip-card-wrap'}>{children}{renderMenu(ref)}</div>;
}

function eyebrow(countries: string | null | undefined, dayCount: number | undefined): string {
  // Section 4.7 (terracotta-ui-parity-polish): mockup eyebrow 用中文 (line 6904)
  // 取代既有 「JAPAN · 12 DAYS」全英文。
  const c = (countries ?? '').toUpperCase().trim();
  const country =
    c.includes('JP') ? '日本' :
    c.includes('KR') ? '韓國' :
    c.includes('TW') ? '台灣' :
    c || '行程';
  if (typeof dayCount === 'number' && dayCount > 0) {
    return `${country} · ${dayCount} 天`;
  }
  return country;
}

function dateRange(start: string | null | undefined, end: string | null | undefined): string | null {
  function fmt(iso: string): string {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(iso);
    if (!m) return iso;
    return `${parseInt(m[2]!, 10)}/${parseInt(m[3]!, 10)}`;
  }
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  if (start) return fmt(start);
  if (end) return fmt(end);
  return null;
}

function startDateMD(start: string | null | undefined): string | null {
  // mockup-parity-qa-fixes: 出發日「7/2 出發」格式 (mockup section 16:6908)
  if (!start) return null;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(start);
  if (!m) return null;
  return `${parseInt(m[2]!, 10)}/${parseInt(m[3]!, 10)} 出發`;
}

function cardMeta(trip: TripInfo): string {
  // v2.31.31: 對齊 mockup「{owner} · 7/29 出發」spec（line 5920/6213）— 拔掉
  // memberCount，desktop / mobile 都 fit。v2.31.30 加 memberCount 導致 mobile
  // 2-col grid（117px card）overflow 19px。range 已含起始日，無 endDate fallback
  // 到 startDateMD「7/29 出發」。
  const range = dateRange(trip.startDate, trip.endDate);
  const startMD = startDateMD(trip.startDate);
  if (range) return range;
  if (startMD) return startMD;
  return '';
}

// EmbeddedActionMenu（行程動作「⋯」選單）v2.57.x 抽到 ../components/trip/TripActionsMenu
// 供 TripStackLayout 共用（owner「第三欄開啟後第二欄 header actions 消失」）。

export default function TripsListPage() {
  useRequireAuth();
  const { user } = useCurrentUser();
  // #1713：≥720 就是「清單＋內容欄」版面（720–1023 無右欄），行程詳情走 TripPageHost 的中欄。
  const isWide = useMediaQuery(MQ_WIDE);
  const [searchParams, setSearchParams] = useSearchParams();
  // v2.39.0: 分享連結 modal — 由 card ⋯ / 行程頁 ⋯ 的「分享連結」開啟。
  const [shareTripId, setShareTripId] = useState<string | null>(null);
  const navigate = useNavigate();
  const selectedFromUrl = searchParams.get('selected');
  const { openModal: openNewTrip } = useNewTrip();

  const { trips: sharedTrips, status: tripsStatus, activeTripId, setActiveTrip } =
    useTripSelection(user?.id, { explicitTripId: selectedFromUrl });
  const myTrips = useMemo<TripInfo[]>(
    () => sharedTrips?.map((trip) => ({ ...trip, dayCount: trip.dayCount ?? trip.totalDays })) ?? [],
    [sharedTrips],
  );
  const error = tripsStatus === 'error' && !sharedTrips;


  // Section 4.7：filter subtab + sort + search expanding bar — pure client-side
  // 操作 myTrips 已知子集合，避免重新打 /api。
  // mockup-parity-qa-fixes: 加「已歸檔」第 4 顆 filter tab
  const [filterTab, setFilterTab] = useState<'all' | 'mine' | 'collab' | 'archived'>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'start' | 'name'>('updated');
  // #1712：≥720px 搜尋欄常駐在工具列最左（原型 #1705 變體 A）；窄螢幕維持點開才展開。
  const searchPersistent = useMediaQuery(MQ_WIDE);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const userEmail = (user?.email ?? '').toLowerCase();

  // userEmail 空（未登入）時一律不算「我的」。少了 !!userEmail 這道，未登入時
  // '' === '' 會讓每個 trip 都判成自己的 —— /api/trips 對匿名不回 owner
  // （第三方個資），所以兩邊都是空字串。
  // useCallback 讓 identity 只隨 userEmail 變 —— 下面兩個 useMemo 依賴它，
  // 每 render 重造一個新 function 會讓 memo 每 render 都重算。
  const isOwnedByUser = useCallback(
    (t: TripInfo) => !!userEmail && (t.owner ?? '').toLowerCase() === userEmail,
    [userEmail],
  );

  const visibleTrips = useMemo<TripInfo[]>(() => {
    let list = [...myTrips];
    // 'archived' filter 取 archivedAt !== null；其他 filter 預設排除 archived（避免雜訊）
    if (filterTab === 'archived') {
      list = list.filter((t) => t.archivedAt != null);
    } else {
      list = list.filter((t) => t.archivedAt == null);
      if (filterTab === 'mine') {
        list = list.filter(isOwnedByUser);
      } else if (filterTab === 'collab') {
        list = list.filter((t) => !isOwnedByUser(t));
      }
    }
    const term = searchTerm.trim().toLowerCase();
    if (term) {
      list = list.filter((t) => {
        const haystack = `${t.title ?? ''} ${t.name ?? ''} ${t.countries ?? ''}`.toLowerCase();
        return haystack.includes(term);
      });
    }
    if (sortBy === 'name') {
      list.sort((a, b) => (a.title || a.name || '').localeCompare(b.title || b.name || ''));
    } else if (sortBy === 'start') {
      list.sort((a, b) => {
        const av = a.startDate ?? '9999';
        const bv = b.startDate ?? '9999';
        return av < bv ? -1 : av > bv ? 1 : 0;
      });
    }
    // 'updated' 預設保留 /my-trips 順序（API 已 most-recent-first）
    return list;
  }, [myTrips, filterTab, sortBy, searchTerm, isOwnedByUser]);

  const [now] = useState(() => new Date());
  const nextTrip = useMemo(
    () => (filterTab === 'archived' ? null : pickNextTrip(visibleTrips, now)),
    [visibleTrips, filterTab, now],
  );
  const otherTrips = useMemo(
    () => (nextTrip ? visibleTrips.filter((t) => t !== nextTrip.trip) : visibleTrips),
    [visibleTrips, nextTrip],
  );

  const searchField = (
    <div className={`tp-trips-search ${searchPersistent ? 'is-persistent' : searchOpen ? 'is-open' : ''}`}>
      {searchPersistent ? (
        <Icon name="search" />
      ) : (
      <button
        type="button"
        className="tp-trips-search-toggle"
        onClick={() => {
          setSearchOpen((o) => {
            if (o) setSearchTerm('');
            return !o;
          });
        }}
        aria-label={searchOpen ? '關閉搜尋' : '開啟搜尋'}
        title={searchOpen ? undefined : shortcutTitle('搜尋', 'search')}
        data-testid="trips-list-search-toggle"
        {...(searchOpen ? {} : shortcutAttrs('search'))}
      >
        <Icon name={searchOpen ? 'x-mark' : 'search'} />
      </button>
      )}
      {(searchPersistent || searchOpen) && (
        <>
          <input
            type="text"
            placeholder="搜尋行程名稱或地區"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            autoFocus={!searchPersistent}
            data-testid="trips-list-search-input"
            title={searchPersistent ? shortcutTitle('搜尋', 'search') : undefined}
            {...shortcutAttrs('search')}
            aria-label="搜尋行程"
          />
          {searchTerm ? (
            <span className="tp-trips-search-count" data-testid="trips-list-search-count">
              {visibleTrips.length} 筆
            </span>
          ) : searchPersistent && (
            <kbd className="tp-trips-search-hint" aria-hidden="true" data-testid="trips-list-search-hint">⌥⌘F</kbd>
          )}
        </>
      )}
    </div>
  );

  // For badge counts shown on filter subtabs — counts on the unfiltered set.
  const tabCounts = useMemo(() => {
    const active = myTrips.filter((t) => t.archivedAt == null);
    const archived = myTrips.length - active.length;
    const mine = active.filter(isOwnedByUser).length;
    return { all: active.length, mine, collab: active.length - mine, archived };
  }, [myTrips, isOwnedByUser]);

  // 明確 URL 優先；無 URL 的偏好及 fallback 由共用 selection hook 決定。
  const effectiveSelectedId = selectedFromUrl ?? activeTripId;

  // v2.55.x：進 /trips 沒帶 ?selected 時，還原「上次檢視」的行程 + 天（Q1「記住上次行程+位置」）。
  // 來源用 tripViewState（TripPage 實際檢視時才寫）而非 activeTripId —— 兩者語意不同：tripView
  // 是「上次看的行程」、activeTripId 是「目前選定行程」(chat 目標，選卡片即設)，可各自不同；還原
  // 要回到上次「看」的地方，且只在真的看過某行程後才自動開（不因曾點過卡片就每次彈進行程）。
  // 等 trips 載入後只跑一次（ref guard）；已帶 ?selected 則不覆蓋；關掉行程後同一 mount 不再彈回。
  // 只在桌機還原：bug 1 是「點選左側行程」語意，桌機 /trips 是清單+右側嵌入行程，還原只是填右側、
  // 左側清單仍在；手機 /trips 是「清單 XOR 全螢幕行程」，還原會把 Trips 分頁整個吞進上次行程 →
  // 清單難以觸及，故手機不自動還原。用可存取清單驗證；搜尋與分類只控制卡片呈現，
  // 不改變 active trip 和上次閱讀位置。
  const didRestoreViewRef = useRef(false);
  useEffect(() => {
    if (didRestoreViewRef.current) return;
    if (!isWide) return; // 手機不自動還原（見上）；resize 到桌機再跑
    if (selectedFromUrl) { didRestoreViewRef.current = true; return; }
    if (tripsStatus !== 'ready' || myTrips.length === 0) return;
    didRestoreViewRef.current = true;
    const last = readTripView();
    // #1140 item 7：優先還原 active trip（與聊天/地圖同源、三 tab 一致）；tripViewState 只在
    // 它指向同一條 active trip 時用來沿用「上次看的那天」（day-hash），否則不帶 day。active trip
    // 不在可存取清單才退回 tripViewState 的上次行程。
    const activeAccessible = !!activeTripId && myTrips.some((t) => t.tripId === activeTripId);
    const lastAccessible = !!last && myTrips.some((t) => t.tripId === last.tripId);
    const restoreId = activeAccessible ? activeTripId : (lastAccessible ? last!.tripId : null);
    if (!restoreId) return;
    const hash = last && last.tripId === restoreId && last.dayNum > 0 ? `#day${last.dayNum}` : '';
    navigate(`/trips?selected=${encodeURIComponent(restoreId)}${hash}`, { replace: true });
  }, [myTrips, selectedFromUrl, navigate, isWide, activeTripId, tripsStatus]);

  // Card click 同步寫 ActiveTripContext — 不能等 embedded TripPage mount 才設，
  // 否則 user 點完立刻切 bottom-nav 到 /map，會拿到舊 activeTripId。
  // （activeTripId/setActiveTrip 已在上面 effectiveSelectedId 前取得。）
  function handleCardClick(tripId: string, e: React.MouseEvent | React.KeyboardEvent) {
    e.preventDefault();
    setActiveTrip(tripId);
    const next = new URLSearchParams(searchParams);
    next.set('selected', tripId);
    setSearchParams(next, { replace: false });
  }

  // owner 2026-07-21 回報 #2「開關第三欄面板會刷新第二欄」修復：桌機不再 inline
  // render <TripPage>（見下方 embedded main JSX）—— main.tsx 的 TripPageHost 是
  // 唯一持續存在的實例，其 ref 透過 TripPageHandleContext 往下發，這裡 desktop
  // 用該 ref；手機仍 inline render 自己的 <TripPage>，繼續用 localTripPageRef。
  const localTripPageRef = useRef<TripPageHandle>(null);
  const sharedTripPageRef = useTripPageHandle();
  const tripPageRef = isWide ? sharedTripPageRef : localTripPageRef;
  // portal placeholder 的 callback ref —— TripPageHost 持有的 <TripPage> 靠這個
  // 知道「現在該把內容 portal 去哪」（push-based，見 TripMainPortalContext 註解）。
  const { setPortalNode } = useTripMainPortal();
  const handleMenuCollab = useCallback(
    (tripId: string) => { navigate(`/trip/${encodeURIComponent(tripId)}/collab`); },
    [navigate],
  );

  const handleMenuEdit = useCallback(
    (tripId: string) => { navigate(`/trip/${encodeURIComponent(tripId)}/edit`); },
    [navigate],
  );

  const handleMenuHealthCheck = useCallback(
    (tripId: string) => { navigate(`/trip/${encodeURIComponent(tripId)}/health`); },
    [navigate],
  );

  const { requestDelete, requestArchive, dialog: lifecycleDialog } = useTripLifecycleConfirm((kind, tripId) => {
    if (kind === 'delete') {
      // Clear ?selected= if user just deleted the open trip
      if (selectedFromUrl === tripId) {
        const next = new URLSearchParams(searchParams);
        next.delete('selected');
        setSearchParams(next, { replace: true });
      }
      return;
    }
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(
        selectedFromUrl ? '[data-testid="trips-embedded-menu-trigger"]' : '[data-testid="trips-list-tab-archived"]',
      );
      target?.focus();
    });
  }, '你正在閱讀的詳情會保持開啟。');

  const handleMenuArchive = useCallback((tripId: string) => {
    const trip = myTrips.find((candidate) => candidate.tripId === tripId);
    if (!trip || !isTripOwner(trip, user?.id)) return;
    requestArchive(tripId, trip.title || trip.name || tripId, trip.archivedAt != null);
  }, [myTrips, user?.id, requestArchive]);

  const handleMenuDelete = useCallback(
    (tripId: string) => {
      const trip = visibleTrips.find((t) => t.tripId === tripId);
      requestDelete(tripId, trip?.title || trip?.name || tripId);
    },
    [visibleTrips, requestDelete],
  );

  const renderTripMenu = (t: TripInfo) => (contextTargetRef: React.RefObject<HTMLDivElement | null>) => (
    <TripCardMenu
      tripId={t.tripId}
      contextTargetRef={contextTargetRef}
      onArchive={isTripOwner(t, user?.id) ? handleMenuArchive : undefined}
      archived={t.archivedAt != null}
      onCollab={handleMenuCollab}
      onEdit={handleMenuEdit}
      onHealthCheck={handleMenuHealthCheck}
      onNotes={(id) => navigate(`/trip/${encodeURIComponent(id)}/notes`)}
      onShare={(id) => setShareTripId(id)}
      onDelete={isTripOwner(t, user?.id) ? handleMenuDelete : undefined}
      onDeleteKey={isTripOwner(t, user?.id) ? () => handleMenuDelete(t.tripId) : undefined}
    />
  );

  const loading = tripsStatus === 'loading' && !sharedTrips;

  // Heading meta 已棄用 — mockup 規定 TitleBar 單行 chrome 不放 meta。
  // 行程數隱性，user 看 cards 自然知道；toolbar 子 tabs / search / 排序 留 future PR。

  // Mobile + desktop 共用 entry: ?selected=X 切換 main 為 embedded TripPage
  // (滿版)。Cards 隱藏。/trip/:id 路由不再使用。
  const showEmbeddedTrip = !!effectiveSelectedId && !!selectedFromUrl;

  const cardGridMain = (
    <>
      <div className="tp-trips-shell" data-testid="trips-list-page">
        <TitleBar
          title="我的行程"
          largeTitle
          account={<AccountCircle />}
          actions={
            <>
              <ImportTripButton />
              <button
                type="button"
                className="tp-titlebar-action"
                onClick={openNewTrip}
                aria-label="新增行程"
                title={shortcutTitle('新增行程', 'new')}
                data-testid="trips-list-new-trip-titlebar"
                {...(showEmbeddedTrip ? {} : shortcutAttrs('new'))}
              >
                <Icon name="plus" />
                <span className="tp-titlebar-action-label">新增行程</span>
              </button>
            </>
          }
        />
        <div className="tp-trips-inner">

          {loading && (
            <div className="tp-trips-loading" data-testid="trips-list-loading">載入中…</div>
          )}

          {error && (
            <PageErrorState
              className="tp-trips-load-error"
              title="無法載入你的行程清單。"
              message="資料暫時無法取得。你的內容仍在伺服器上。"
              onRetry={refreshMyTrips}
              testId="trips-list-error"
              retryTestId="trips-list-error-retry"
            />
          )}

          {!loading && !error && myTrips.length > 0 && (
            <div className="tp-trips-toolbar" data-testid="trips-list-toolbar">
              {searchPersistent && searchField}
              <div className="tp-trips-tabs" role="group" aria-label="行程分類">
                {([
                  { key: 'all', label: '全部', count: tabCounts.all },
                  { key: 'mine', label: '我的', count: tabCounts.mine },
                  { key: 'collab', label: '共編', count: tabCounts.collab },
                  { key: 'archived', label: '已歸檔', count: tabCounts.archived },
                ] as const).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={filterTab === tab.key}
                    className={`tp-trips-tab ${filterTab === tab.key ? 'is-active' : ''}`}
                    onClick={() => setFilterTab(tab.key)}
                    data-testid={`trips-list-tab-${tab.key}`}
                  >
                    {tab.label}
                    <span className="tp-trips-tab-count">{tab.count}</span>
                  </button>
                ))}
              </div>
              <div data-testid="trips-list-sort">
                <TripSelect<'updated' | 'start' | 'name'>
                  value={sortBy}
                  onChange={setSortBy}
                  variant="pill"
                  ariaLabel="排序方式"
                  options={[
                    { value: 'updated', label: '最新編輯' },
                    { value: 'start', label: '出發日近' },
                    { value: 'name', label: '名稱 A→Z' },
                  ]}
                />
              </div>
              {!searchPersistent && searchField}
            </div>
          )}

          {!loading && !error && myTrips.length === 0 && (
            <section className="tp-trips-empty-hero" data-testid="trips-list-empty" aria-labelledby="trips-list-empty-title">
              <div className="tp-hero-icon" aria-hidden="true">
                <svg className="tp-hero-icon-art" viewBox="0 0 160 160" focusable="false">
                  <circle cx="80" cy="80" r="70" />
                  <circle cx="80" cy="80" r="46" />
                  <circle cx="80" cy="80" r="22" className="is-filled" />
                </svg>
                <svg className="tp-hero-icon-glyph" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <rect x="3" y="6" width="18" height="14" rx="2" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                  <line x1="8" y1="3" x2="8" y2="7" />
                  <line x1="16" y1="3" x2="16" y2="7" />
                </svg>
              </div>
              {/* Section 4.7 (terracotta-ui-parity-polish): mockup line 7101-7102 文案 */}
              <h2 id="trips-list-empty-title">還沒有行程</h2>
              <p>建立第一個行程，開始規劃你的下一趟旅程。也可以從探索頁尋找靈感。</p>
              <button
                type="button"
                onClick={openNewTrip}
                className="tp-hero-cta"
                data-testid="trips-list-new-trip-hero"
              >
                <Icon name="plus" />
                <span>建立行程</span>
              </button>
            </section>
          )}

          {!loading && !error && myTrips.length > 0 && visibleTrips.length === 0 && (
            <div className="tp-trips-loading" data-testid="trips-list-empty-filtered">
              {filterTab === 'archived'
                ? '目前沒有已歸檔行程。歸檔行程會在這裡顯示。'
                : '沒有符合條件的行程。試著切換分類或調整搜尋字。'}
              {filterTab === 'archived' && (
                <button
                  type="button"
                  onClick={() => setFilterTab('all')}
                  data-testid="trips-list-archived-reset"
                  style={{
                    marginLeft: 8,
                    background: 'transparent',
                    border: 0,
                    // #1156：底是頁面色（.tp-trips-loading 用 --color-background）而非
                    // tonal，所以是 --color-accent-text。規則見 DESIGN.md §Color Approach。
                    color: 'var(--color-accent-text)',
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  回到全部
                </button>
              )}
            </div>
          )}

          {nextTrip && (
            <TripCardWrap className="tp-trips-next" renderMenu={renderTripMenu(nextTrip.trip)}>
              <NextTripHero
                title={
                  <button
                    type="button"
                    className="tp-trips-next-open"
                    onClick={(e) => handleCardClick(nextTrip.trip.tripId, e)}
                    data-testid={`trips-list-card-${nextTrip.trip.tripId}`}
                    aria-current={isWide && nextTrip.trip.tripId === effectiveSelectedId ? 'true' : undefined}
                  >
                    {nextTrip.trip.title || nextTrip.trip.name}
                  </button>
                }
                countries={nextTrip.trip.countries}
                startDate={nextTrip.trip.startDate}
                endDate={nextTrip.trip.endDate}
                dayCount={nextTrip.trip.dayCount}
                memberCount={nextTrip.trip.memberCount}
                countdown={nextTrip.countdown}
              />
            </TripCardWrap>
          )}

          {nextTrip && otherTrips.length > 0 && (
            <div className="tp-trips-section-label" id="trips-list-others-label">其他行程</div>
          )}

          {visibleTrips.length > 0 && (
            <ul
              className="tp-trips-grid"
              {...(nextTrip ? { 'aria-labelledby': 'trips-list-others-label' } : { 'aria-label': '行程' })}
            >
              {otherTrips.map((t) => {
                const isActive = isWide && t.tripId === effectiveSelectedId;
                const ownerEmail = (t.owner ?? '').trim();
                const isOwnTrip = isOwnedByUser(t);
                // 2026-05-07：avatar initial 一律用「帳號名稱」第一字母（不是 email）。
                // 自己的 trip 用 current user displayName（API 也帶 ownerDisplayName，
                // 但 client-side 已知 displayName 較即時）；他人 trip 用後端 LEFT JOIN
                // 帶來的 ownerDisplayName，fallback email[0]（users 表查無對應）。
                const ownerName = isOwnTrip
                  ? (user?.displayName ?? t.ownerDisplayName ?? ownerEmail)
                  : (t.ownerDisplayName ?? ownerEmail);
                const ownerInitial = ownerEmail
                  ? (ownerName.charAt(0) || ownerEmail.charAt(0)).toUpperCase()
                  : '·';
                const ownerLabel = ownerEmail
                  ? (isOwnTrip ? '由你建立' : (t.ownerDisplayName ?? ownerEmail.split('@')[0]))
                  : '';
                const ended = tripStatus(t, now)?.kind === 'ended';
                return (
                  <li key={t.tripId} className="tp-trips-grid-item" data-testid={`trips-list-band-${t.tripId}`}>
                  <TripCardWrap renderMenu={renderTripMenu(t)}>
                    <button
                      type="button"
                      onClick={(e) => handleCardClick(t.tripId, e)}
                      className={`tp-trip-card ${isActive ? 'is-active' : ''}`}
                      data-tone={destinationTone(t.countries)}
                      data-ended={ended ? '' : undefined}
                      data-testid={`trips-list-card-${t.tripId}`}
                      aria-current={isActive ? 'true' : undefined}
                    >
                      <div className="tp-trip-card-band">
                        <Icon name="location-pin" />
                        <span className="tp-trip-card-eyebrow">{eyebrow(t.countries, t.dayCount)}</span>
                        {ended && <span className="tp-trip-card-status">已結束</span>}
                        <svg className="tp-trip-card-band-art" viewBox="0 0 160 160" aria-hidden="true" focusable="false">
                          <circle cx="80" cy="80" r="70" />
                          <circle cx="80" cy="80" r="46" />
                          <circle cx="80" cy="80" r="22" className="is-filled" />
                        </svg>
                      </div>
                      <div className="tp-trip-card-body">
                        <h2 className="tp-trip-card-title">{t.title || t.name}</h2>
                        <div className="tp-trip-card-meta">
                          {ownerLabel && <span className="tp-trip-card-avatar" aria-hidden="true">{ownerInitial}</span>}
                          <span
                            className="tp-trip-card-meta-text"
                            data-testid={ownerLabel ? `trips-list-card-owner-${t.tripId}` : undefined}
                          >
                            {[ownerLabel, cardMeta(t)].filter(Boolean).join(' · ')}
                          </span>
                          <span className="tp-trip-card-chevron"><Icon name="chevron-right" /></span>
                        </div>
                      </div>
                    </button>
                  </TripCardWrap>
                  </li>
                );
              })}
              <li className="tp-trips-grid-item">
              <button
                type="button"
                onClick={openNewTrip}
                className="tp-trip-card tp-trip-card-new"
                data-testid="trips-list-new-trip-card"
              >
                <span className="tp-new-icon" aria-hidden="true">+</span>
                <span>新增行程</span>
              </button>
              </li>
            </ul>
          )}
        </div>
      </div>
    </>
  );

  function clearSelected() {
    /* Capture the trip id user was viewing BEFORE we drop ?selected — used
     * to restore keyboard focus to the originating card after re-render
     * (back-btn unmounts → focus would otherwise fall to <body>). */
    const targetId = effectiveSelectedId;
    const next = new URLSearchParams(searchParams);
    next.delete('selected');
    setSearchParams(next, { replace: false });
    if (targetId && typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        const card = document.querySelector(`[data-testid="trips-list-card-${targetId}"]`);
        if (card instanceof HTMLElement) card.focus();
      });
    }
  }

  const embeddedTrip = showEmbeddedTrip
    ? myTrips.find((t) => t.tripId === effectiveSelectedId)
    : null;

  // Mobile route: when ?selected, render TripPage as main (replaces cards).
  // When no ?selected, render the card grid.
  const main = showEmbeddedTrip ? (
    <div className="tp-embedded-trip">
      <TitleBar
        title={
          <TripTitleSwitcher
            label={embeddedTrip?.title || embeddedTrip?.name || (tripsStatus === 'ready' ? effectiveSelectedId : '載入中…')}
            trips={myTrips}
            activeTripId={effectiveSelectedId ?? null}
            onPick={(id) => {
              setActiveTrip(id);
              const next = new URLSearchParams(searchParams);
              next.set('selected', id);
              setSearchParams(next, { replace: false });
            }}
            testIdPrefix="trips"
          />
        }
        back={clearSelected}
        backLabel="返回行程列表"
        largeTitle="external"
        // #1140 item 1（owner 2026-07-24「手機版右上要常駐帳號」）：行程明細 header（行程 tab 檢視
        // 某行程）先前只有 ＋/⋯、缺帳號圓圈。補上 —— 與聊天/地圖/行程列表 header 一致（HIG trailing
        // 順序：主要動作 · ⋯ · 帳號，TitleBar 把 account 排在 actions 之後即最右）。桌機由 CSS 隱藏。
        account={<AccountCircle />}
        actions={effectiveSelectedId && (
          <>
            {/* v2.32.0：「新增景點」入口改 navigate /add-entry（EditEntryPage 形狀 +
                day 下拉），取代 v2.31.99 直接進 /add-stop。/add-stop 仍是 backward-
                compat 直連 URL（bulk add 用），但新 entry-creation 主流程走 /add-entry。 */}
            {/* §9.5：trip detail 在窄中欄，「新增景點」+ 切換 + ⋯ 三控會擠壓長標題。
                改 icon-only（aria-label/title 保留語意），讓標題有空間可讀。 */}
            <button
              type="button"
              className="tp-titlebar-action tp-titlebar-action--icon-only"
              onClick={() => navigate(`/trip/${encodeURIComponent(effectiveSelectedId)}/add-entry`)}
              aria-label="新增景點"
              title={shortcutTitle('新增景點', 'new')}
              data-testid="trip-add-stop-trigger"
              {...shortcutAttrs('new')}
            >
              <Icon name="plus" />
            </button>
            <TripActionsMenu
              tripId={effectiveSelectedId}
              onArchive={isTripOwner(embeddedTrip ?? undefined, user?.id) ? () => handleMenuArchive(effectiveSelectedId) : undefined}
              archived={embeddedTrip?.archivedAt != null}
              tripPageRef={tripPageRef}
              onEdit={() => navigate(`/trip/${encodeURIComponent(effectiveSelectedId)}/edit`)}
              onCollab={() => navigate(`/trip/${encodeURIComponent(effectiveSelectedId)}/collab`)}
              onHealthCheck={() => navigate(`/trip/${encodeURIComponent(effectiveSelectedId)}/health`)}
              onNotes={() => navigate(`/trip/${encodeURIComponent(effectiveSelectedId)}/notes`)}
              onPrint={() => navigate(`/trip/${encodeURIComponent(effectiveSelectedId)}/print`)}
              onShare={() => setShareTripId(effectiveSelectedId)}
            />
          </>
        )}
      />
      {/* owner 2026-07-21 回報 #2：桌機只留 portal placeholder，main.tsx 的
          TripPageHost（唯一持續存在的 <TripPage>）會把內容 portal 進來 ——
          路由切換到 /trip/:id/edit 等操作面板時，這個 placeholder 會跟著
          TripsListPage 一起 unmount，但 TripPage 本身（掛在 TripPageHost，
          <Routes> 之上）不受影響，不會重新抓資料。手機沒有這個機制，維持
          原本 inline render（tripPageRef 此時是 localTripPageRef）。 */}
      {isWide ? (
        <div ref={setPortalNode} data-testid={TRIP_MAIN_PORTAL_ID} />
      ) : (
        <TripPage ref={localTripPageRef} tripId={effectiveSelectedId!} noShell />
      )}
    </div>
  ) : cardGridMain;


  return (
    <>
      <ToastContainer />
      {lifecycleDialog}
      {/* SCOPED_STYLES 必須 hoist 到頂層 — embedded mode 不渲染 cardGridMain，
        * 注入在 cardGridMain 內就失效。 */}
      <style>{SCOPED_STYLES}</style>
      <AppShell
        sidebar={<DesktopSidebarConnected />}
        main={main}
        sheetPortalId={showEmbeddedTrip ? 'trip-sheet-portal' : undefined}
        bottomNav={<GlobalBottomNav authed={user !== null} />}
      />
      {shareTripId && (
        <ShareLinkModal tripId={shareTripId} open onClose={() => setShareTripId(null)} />
      )}
    </>
  );
}
