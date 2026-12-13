/**
 * ExplorePage — V2 探索 POI（v2.21.0 secondary entry）.
 *
 * 從 v2.21.0 起，「我的收藏」升 primary nav (`/favorites` PoiFavoritesPage)，本頁變成純探索：
 *   - Nominatim search with single-click 加入收藏 per result
 *   - region pill / category subtab filter
 *   - heart toggle 加入「我的收藏」(loadSaved mini-fetch 維 favoriteKeySet 正確 disable)
 *
 * Auth: useRequireAuth — page is for logged-in users.
 * TitleBar 右上 action 拔除 (v2.33.140) — back ← 已回 /favorites，重複入口。
 */
import { shortcutAttrs } from '../lib/globalShortcuts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { typedApi, unwrap } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import { mapsUnavailableMessage } from '../lib/mapsUnavailable';
import { mapNominatimCategory, poiCategoryLabel } from '../lib/poiCategory';
import { poiTypeToTone } from '../lib/timelineUtils';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCurrentUser } from '../hooks/useCurrentUser';
import Icon from '../components/shared/Icon';
import ToastContainer, { showToast } from '../components/shared/Toast';
import InlineError from '../components/shared/InlineError';
import InputModal from '../components/shared/InputModal';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';

/** Region 候選 (常用 destinations + 全部地區)。Active trip's region 自動加進來不重複。 */
const POPULAR_REGIONS = ['全部地區', '沖繩', '東京', '京都', '首爾', '台北'] as const;
/** 搜尋結果最多載幾頁（每頁 20 筆 → 60 筆封頂）。
 *  每一頁都是一次 Google Text Search 計費請求，而 Text Search 是 Enterprise tier、
 *  每月免費額度僅 1K —— 所以上限寫死，且只在使用者真的捲到底時才拓。 */
const MAX_SEARCH_PAGES = 3;

import type { PoiSearchResult } from '../types/poi';
import { regionToApiParam } from '../lib/maps/region';
import { useNavigateBack } from '../hooks/useNavigateBack';

/**
 * Mini-fetch shape — favoriteKeyMap 用 (poiType, poiName) → favorite row id。
 * v2.31.43：原本只取 poiType + poiName 算 favoriteKeySet（heart-disable）；
 * 改為 toggle 後要拿 id 走 DELETE /poi-favorites/:id，故補 id 欄位。
 */
interface SavedKeyRow {
  id: number;
  poiName: string;
  poiType: string;
}

const EXPLORE_CONTEXT_KEY = 'tripline-explore-context';
interface ExploreContext {
  query: string;
  region: string;
  category: string;
  results: PoiSearchResult[];
  nextPageToken: string | null;
  pagesLoaded: number;
  searchScope: { query: string; region: string } | null;
}

function readExploreContext(): ExploreContext | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(EXPLORE_CONTEXT_KEY) ?? 'null') as ExploreContext | null;
    return saved && typeof saved.query === 'string' && typeof saved.region === 'string'
      && typeof saved.category === 'string'
      && Array.isArray(saved.results) && Number.isInteger(saved.pagesLoaded)
      && saved.pagesLoaded >= 1 && saved.pagesLoaded <= MAX_SEARCH_PAGES
      && (saved.nextPageToken === null || typeof saved.nextPageToken === 'string')
      && (saved.searchScope === null || (typeof saved.searchScope?.query === 'string' && typeof saved.searchScope?.region === 'string'))
      ? saved : null;
  } catch { return null; }
}

const SCOPED_STYLES = `
/* 捲到底載更多的哨兵 / 結尾提示。哨兵本身要有高度，否則 IntersectionObserver
   永遠不會觸發（零高度元素在多數瀏覽器不算 intersecting）。 */
.explore-load-more {
  min-block-size: 44px;
  width: 100%; border: 0; background: transparent;
  display: grid;
  place-items: center;
  color: var(--color-muted);
  font-size: 13px;
  padding-block: 12px;
}
/* #1423：.is-end 原本被下一條 :not(:disabled) 蓋成 accent 色再疊 opacity .75（2.41／深色 3.95）。
 * 結尾提示是 muted 文字、不是可點的 CTA：排除 .is-end，且不用 opacity 稀釋。 */
.explore-load-more.is-end { color: var(--color-muted); }
.explore-load-more:not(:disabled):not(.is-end) { cursor: pointer; color: var(--color-accent-text); }

.explore-shell {
  background: var(--color-secondary);
  height: 100%;
  overflow-y: auto;
}
.explore-wrap {
  padding: 24px 24px 64px;
  max-width: 960px; margin: 0 auto;
  display: flex; flex-direction: column; gap: 20px;
  color: var(--color-foreground);
}
@media (max-width: 760px) { .explore-wrap { padding: 16px 16px 32px; gap: 16px; } }

/* explore-header 改用統一 <TitleBar>。.explore-header CSS 已退役。 */

/* Section 4.9 (terracotta-mockup-parity-v2)：對齊 mockup section 18 拿掉
 * 「搜尋 / 我的收藏」 tab pair。改用 TitleBar action button 切兩 view，
 * 既有 .explore-tabs / .explore-tab CSS 已退役一併刪除避免 dead rules。 */

.explore-search {
  display: flex; align-items: center; gap: 8px;
  background: var(--color-background);
  border: 1px solid var(--color-border); border-radius: var(--radius-full);
  padding: 8px 16px; min-height: 48px;
}
.explore-field-error { padding: 0 16px; } /* 與膠囊搜尋欄的內縮對齊 */
/* input 自己沒有框（outline:none），外框畫在膠囊容器；用 :has 限定 input 聚焦，免得內部按鈕聚焦時與它自己的 focus ring 疊兩圈（比照 #1595） */
.explore-search:focus-within { border-color: var(--color-accent); }
.explore-search:has(input:focus-visible) { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.explore-search .search-icon { width: 18px; height: 18px; color: var(--color-muted); flex-shrink: 0; }
.explore-search input {
  flex: 1; min-width: 0; border: none; background: transparent;
  font: inherit; font-size: var(--font-size-subheadline); color: var(--color-foreground);
  outline: none;
}
.explore-search input::placeholder { color: var(--color-muted); }
/* iOS Safari 對 input font-size < 16px 自動 zoom 破版；mobile 用 16px 防 zoom，desktop 維持 15px */
@media (max-width: 760px) {
  .explore-search input { font-size: var(--font-size-body); }
}
.explore-search button {
  padding: 8px 16px; border-radius: var(--radius-full);
  background: var(--color-accent-fill); color: var(--color-accent-foreground);
  border: none; cursor: pointer;
  font: inherit; font-size: var(--font-size-footnote); font-weight: 600;
  min-height: var(--spacing-tap-min);
  /* 非 Apple 字型下輸入框預設寬度會把按鈕擠到文字直排換行；按鈕不縮、輸入框可縮 */
  white-space: nowrap; flex-shrink: 0;
}
.explore-search button:disabled { opacity: 0.5; cursor: not-allowed; }
.explore-search button:hover:not(:disabled) { filter: brightness(var(--hover-brightness)); }

/* Selection toolbar — appears when ≥1 saved item is checked.
 * PR-X 2026-04-26：margin-bottom 16 給跟下方 POI grid 留間隔（user 指示）。 */
.explore-toolbar {
  position: sticky; top: 0; z-index: 5;
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  margin-bottom: 16px;
  background: var(--color-accent-subtle);
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-md);
  font-size: var(--font-size-callout); color: var(--color-accent);
}
/* .explore-toolbar-btn* 在 JSX 從未引用（dead CSS），統一由 .tp-action-btn
 * family (css/tokens.css) 提供 — 未來 toolbar UI 需要按鈕直接用新 class */

.explore-section h2 {
  font-size: var(--font-size-title3); font-weight: 700;
  letter-spacing: -0.01em; margin-bottom: 8px;
}
.explore-section .section-meta {
  font-size: var(--font-size-footnote); color: var(--color-muted); margin-bottom: 12px;
}

/* Section 4.9 (terracotta-mockup-parity-v2)：對齊 mockup section 18 grid
 * 規格 (mockup line 7290 desktop / 7366 compact)：
 * desktop ≥1024px = 3-col；compact ≤1024px = 2-col。 */
.explore-poi-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}
@media (min-width: 1024px) {
  .explore-poi-grid { grid-template-columns: repeat(3, 1fr); }
}
.explore-poi-card {
  position: relative;
  background: var(--color-background); border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  display: flex; flex-direction: column;
  overflow: hidden;
  transition: border-color 120ms, box-shadow 120ms, transform 120ms;
}
.explore-poi-card:hover {
  border-color: var(--color-accent);
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}
.explore-poi-card.is-selected { border-color: var(--color-accent); box-shadow: 0 0 0 1px var(--color-accent); }
/* Section 4.9：cover placeholder — 16:9 漸層（v2.54.11 起依 POI 類型三色，見上方 .explore-poi-card[data-tone] .explore-poi-cover）*/
.explore-poi-cover {
  position: relative;
  aspect-ratio: 16/9;
  width: 100%;
  background: var(--color-tertiary);
}
/* 三色：探索卡依 POI 類型上同色系淡底 + 類型標籤色 + cover 漸層（v2.54.11：cover 從舊的
   8 色 hash 裝飾改成依 POI 類型三色，與行程一覽 cover 一致、整頁回歸木棕為主）。neutral 顯式
   回 accent 柔褐。 */
/* v2.55.89 V3 Phase 2：探索卡改 neutral system surface（design.md §8 收藏/探索不以色卡分類）。
   卡底/border 走中性 secondary/tertiary；--tone/-deep 保留柔褐給 cover 漸層與 accent。 */
.explore-poi-card[data-tone="accent"],
.explore-poi-card[data-tone="sage"],
.explore-poi-card[data-tone="pink"],
.explore-poi-card[data-tone="neutral"] { --tone: var(--color-accent); --tone-deep: var(--color-accent-deep); --tone-subtle: var(--color-secondary); --tone-bg: var(--color-tertiary); }
.explore-poi-card[data-tone] { background: var(--tone-subtle); border-color: var(--tone-bg); }
.explore-poi-card[data-tone] .explore-poi-cover { background-image: linear-gradient(135deg, var(--tone) 0%, var(--tone-deep) 100%); }
.explore-poi-card .explore-poi-heart {
  position: absolute;
  top: 8px; right: 8px;
  /* §9.2：44pt HIG 觸控區（原 36px 低於最小觸控目標，手機難點）。 */
  width: var(--spacing-tap-min); height: var(--spacing-tap-min);
  border: 0; border-radius: 50%;
  /* H6 exception: heart icon on permanent rgba(0,0,0) overlay — text must
     stay light in both light/dark mode for contrast against dark backdrop. */
  background: var(--glass-reduce-scrim, rgba(0, 0, 0, 0.45));
  color: #ffffff;
  display: grid; place-items: center;
  cursor: pointer;
  transition: background 120ms, color 120ms, transform 120ms;
  backdrop-filter: var(--glass-reduce-filter, blur(8px));
  /* v2.54.11: cover 改三色後，已收藏的粉底愛心會疊在 food（粉）cover 上同色相溶、
     邊界消失。加 neutral 陰影讓圓鈕在任何同色系 cover 上都浮起、邊界恆可辨（不靠淺 tone 當前景）。*/
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
}
.explore-poi-card .explore-poi-heart:hover:not(:disabled) { background: var(--glass-reduce-scrim-hover, rgba(0, 0, 0, 0.65)); transform: scale(1.05); }
.explore-poi-card .explore-poi-heart.is-saved {
  /* 三色：已收藏愛心 = 第三色粉（收藏/愛心 = 粉）*/
  background: var(--color-accent-3); color: var(--color-accent-foreground);
}
/* v2.31.43 saved 狀態 hover 顯「取消收藏」affordance — 紅化 + 維持 scale 提示可 click。 */
.explore-poi-card .explore-poi-heart.is-saved:hover:not(:disabled) {
  background: var(--color-priority-high-bg, #fee2e2);
  color: var(--color-priority-high-dot, #b91c1c);
  transform: scale(1.05);
}
.explore-poi-card .explore-poi-heart .svg-icon { width: 18px; height: 18px; }
/* v2.23.8: ➕ 加入行程 button — accent 實心並排 ❤ 右側偏左 */
.explore-poi-card .explore-poi-add-to-trip {
  position: absolute;
  /* §9.2：44pt HIG 觸控區；並排 ❤ 左側（8 + 44 + 8 = 60）。 */
  top: 8px; right: 60px;
  width: var(--spacing-tap-min); height: var(--spacing-tap-min);
  border: 0; border-radius: 50%;
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground);
  display: grid; place-items: center;
  cursor: pointer;
  transition: background 120ms, transform 120ms;
  backdrop-filter: var(--glass-reduce-filter, blur(8px));
  /* v2.54.11: 同上 — 柔褐底加入鈕疊在 attraction（柔褐）cover 上同色相溶，加陰影浮起。*/
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
}
.explore-poi-card .explore-poi-add-to-trip:hover {
  filter: brightness(0.95);
  transform: scale(1.05);
}
.explore-poi-card .explore-poi-add-to-trip .svg-icon { width: 18px; height: 18px; }
.explore-poi-body {
  padding: 14px 16px;
  display: flex; flex-direction: column; gap: 6px;
}
.explore-poi-card .explore-poi-rating {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: var(--font-size-footnote);
  color: var(--color-muted);
  margin-top: 4px;
}
.explore-poi-card .explore-poi-rating-star { color: var(--color-priority-medium-dot, #f5a62c); }
.explore-poi-card .poi-category {
  font-size: var(--font-size-eyebrow); font-weight: 700; letter-spacing: 0.18em;
  text-transform: uppercase; color: var(--tone-deep, var(--color-muted));
}

/* Section 4.9：region selector pill + subtabs (5 個 category chip) */
.explore-region-bar {
  display: flex; align-items: center; gap: 12px;
  margin: 12px 0;
  flex-wrap: wrap;
}
.explore-region-pill {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-background);
  font: inherit; font-size: var(--font-size-footnote); font-weight: 600;
  color: var(--color-foreground); cursor: pointer;
  min-height: var(--spacing-tap-min);
}
.explore-region-pill:hover { border-color: var(--color-accent); color: var(--color-accent); }
.explore-region-pill[aria-expanded="true"] { border-color: var(--color-accent); color: var(--color-accent); }

/* Section 4.9：region picker popover (取代 window.prompt) */
.explore-region-picker-anchor { position: relative; display: inline-block; }
.explore-region-popover {
  position: absolute; top: calc(100% + 6px); left: 0;
  z-index: 50;
  min-width: 180px;
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  padding: 6px;
  animation: tp-region-pop-in 140ms var(--transition-timing-function-apple);
}
@keyframes tp-region-pop-in {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
}
.explore-region-option {
  display: flex; align-items: center; gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border: none; background: transparent;
  border-radius: var(--radius-sm);
  font: inherit; font-size: var(--font-size-footnote); font-weight: 500;
  color: var(--color-foreground);
  cursor: pointer;
  text-align: left;
  min-height: 36px;
}
.explore-region-option:hover { background: var(--color-hover); }
.explore-region-option.is-active {
  background: var(--color-accent-subtle);
  color: var(--color-accent-deep);
  font-weight: 700;
}
.explore-region-option-divider {
  height: 1px;
  background: var(--color-border);
  margin: 4px 0;
}
.explore-region-option-custom {
  color: var(--color-accent);
  font-weight: 600;
}
.explore-subtabs {
  display: inline-flex; align-items: center; gap: 6px;
  flex-wrap: wrap;
}
.explore-subtab {
  border: 1px solid transparent; background: var(--color-secondary);
  padding: 6px 12px; border-radius: var(--radius-full);
  font: inherit; font-size: var(--font-size-footnote); font-weight: 600;
  color: var(--color-muted); cursor: pointer;
  min-height: var(--spacing-tap-min);
}
.explore-subtab:hover { color: var(--color-foreground); }
.explore-subtab.is-active {
  background: var(--color-accent-subtle);
  color: var(--color-accent-deep);
  border-color: var(--color-accent-bg);
}
/* v2.55.73 動態細類 chip — 數量 badge + 三色 tone（吃=粉／看買=柔褐／住移動=sage）。 */
.explore-subtab-count {
  margin-left: 5px; font-size: var(--font-size-caption2); font-weight: 700;
  font-variant-numeric: tabular-nums; /* #1423：不用 opacity（會把對比稀釋到 2.75） */
}
.explore-subtab[data-tone] { --tone-subtle: var(--color-accent-subtle); --tone-deep: var(--color-accent-deep); --tone-bg: var(--color-accent-bg); }
.explore-subtab[data-tone="sage"] { --tone-subtle: var(--color-accent-2-subtle); --tone-deep: var(--color-accent-2-deep); --tone-bg: var(--color-accent-2-bg); }
.explore-subtab[data-tone="pink"] { --tone-subtle: var(--color-accent-3-subtle); --tone-deep: var(--color-accent-3-deep); --tone-bg: var(--color-accent-3-bg); }
/* resting：tone-deep 文字（三色 legend），bg 維持中性；active：tone 淡底 pill（對齊 DESIGN.md 淡底 active）。 */
.explore-subtab[data-tone="accent"] { color: var(--color-accent-deep); }
.explore-subtab[data-tone="sage"] { color: var(--color-accent-2-deep); }
.explore-subtab[data-tone="pink"] { color: var(--color-accent-3-deep); }
.explore-subtab.is-active[data-tone] {
  background: var(--tone-subtle); color: var(--tone-deep); border-color: var(--tone-bg);
}
/* 「更多」overflow — native <details> disclosure（原生 toggle + Escape + a11y）。 */
.explore-cat-more { position: relative; display: inline-flex; }
.explore-cat-more-summary { list-style: none; user-select: none; }
.explore-cat-more-summary::-webkit-details-marker { display: none; }
.explore-cat-more[open] .explore-cat-more-summary {
  background: var(--color-accent-subtle); color: var(--color-accent-deep); border-color: var(--color-accent-bg);
}
.explore-cat-menu {
  position: absolute; top: calc(100% + 6px); left: 0; z-index: 20;
  min-width: 200px; max-width: min(300px, 80vw);
  background: var(--color-background); border: 1px solid var(--color-border);
  border-radius: var(--radius-md); box-shadow: var(--shadow-lg);
  padding: 6px; display: grid; grid-template-columns: 1fr 1fr; gap: 2px;
}
.explore-cat-menu-item {
  display: flex; align-items: center; gap: 8px; padding: 9px 10px;
  border: none; background: transparent; border-radius: var(--radius-sm);
  font: inherit; font-size: var(--font-size-footnote); font-weight: 500;
  color: var(--color-foreground); cursor: pointer; text-align: left;
  min-height: var(--spacing-tap-min);
}
.explore-cat-menu-item:hover { background: var(--color-hover); }
.explore-cat-menu-item.is-active { background: var(--color-accent-subtle); color: var(--color-accent-deep); }
.explore-cat-menu-item .explore-subtab-count { margin-left: auto; }
.explore-cat-menu-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; background: var(--color-line-strong); }
.explore-cat-menu-item[data-tone="accent"] .explore-cat-menu-dot { background: var(--color-accent); }
.explore-cat-menu-item[data-tone="sage"] .explore-cat-menu-dot { background: var(--color-accent-2); }
.explore-cat-menu-item[data-tone="pink"] .explore-cat-menu-dot { background: var(--color-accent-3); }
.explore-poi-card .poi-name {
  font-size: var(--font-size-headline); font-weight: 700;
  letter-spacing: -0.005em; color: var(--color-foreground);
}
.explore-poi-card .poi-address {
  font-size: var(--font-size-footnote); color: var(--color-muted);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.explore-poi-card .poi-actions { display: flex; gap: 8px; margin-top: 6px; align-items: center; }
.explore-poi-card .poi-actions button {
  padding: 6px 12px; border-radius: var(--radius-full);
  border: 1px solid var(--color-border); background: var(--color-background);
  font: inherit; font-size: var(--font-size-caption); font-weight: 600;
  color: var(--color-foreground); cursor: pointer; min-height: var(--spacing-tap-min);
}
.explore-poi-card .poi-actions button:hover { border-color: var(--color-accent); color: var(--color-accent); }
.explore-poi-card .poi-actions button.saved { background: var(--color-accent-3); color: var(--color-accent-foreground); border-color: var(--color-accent-3); }
.explore-poi-card .poi-actions button:disabled { opacity: 0.6; cursor: not-allowed; }

.explore-poi-card .poi-usage-badge {
  font-size: var(--font-size-footnote);
  color: var(--color-muted);
  margin-top: 4px;
}
.explore-poi-card .poi-actions-saved { display: flex; gap: 12px; align-items: center; margin-top: 8px; }
.explore-poi-card .poi-select-label {
  display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
  font-size: var(--font-size-footnote); color: var(--color-muted);
}
.explore-poi-card .poi-add-link {
  font-size: var(--font-size-footnote);
  color: var(--color-accent);
  text-decoration: none;
}
.explore-poi-card .poi-add-link:hover { text-decoration: underline; }

.explore-poi-checkbox {
  width: 22px; height: 22px;
  margin: 0; cursor: pointer;
  accent-color: var(--color-accent);
}

.explore-empty {
  padding: 24px; text-align: center; color: var(--color-muted);
  background: var(--color-background); border: 1px dashed var(--color-border);
  border-radius: var(--radius-md); font-size: var(--font-size-callout);
}
.explore-search-error {
  padding: 12px 16px; border-radius: var(--radius-md);
  background: var(--color-destructive-bg); color: var(--color-destructive);
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
}
.explore-search-error button {
  min-height: 44px; padding-inline: 12px; flex-shrink: 0;
  border: 1px solid currentColor; border-radius: var(--radius-md);
  background: transparent; color: inherit; font: inherit; cursor: pointer;
}

/* v2.31.22: category filter 0 結果 empty state — 暖 placeholder + reset CTA */
.explore-filter-empty {
  padding: 32px 24px; text-align: center;
  background: var(--color-background); border: 1px dashed var(--color-border);
  border-radius: var(--radius-md);
  display: flex; flex-direction: column; gap: 12px; align-items: center;
}
.explore-filter-empty p {
  margin: 0; color: var(--color-muted); font-size: var(--font-size-callout);
}
.explore-filter-empty-reset {
  padding: 8px 16px; border-radius: var(--radius-full);
  background: var(--color-accent-fill); color: var(--color-accent-foreground);
  border: 0; font-weight: 600; cursor: pointer;
  font-size: var(--font-size-footnote);
}
.explore-filter-empty-reset:hover { filter: brightness(0.95); }

/* F6 design-review: landing empty state — 暖色 onboarding card + chip suggestions */
.explore-landing-empty {
  padding: 48px 24px;
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  text-align: center;
  display: flex; flex-direction: column; align-items: center; gap: 12px;
  margin-top: 8px;
}
.explore-landing-empty .landing-eyebrow {
  font-size: var(--font-size-eyebrow); font-weight: 700;
  letter-spacing: 0.22em; text-transform: uppercase;
  color: var(--color-muted);
}
.explore-landing-empty .landing-title {
  margin: 0; font-size: var(--font-size-title3); font-weight: 800;
  color: var(--color-foreground);
}
.explore-landing-empty .landing-copy {
  margin: 0 0 8px; font-size: var(--font-size-callout); color: var(--color-muted);
  max-width: 320px;
}
.explore-landing-empty .landing-chips {
  display: flex; flex-wrap: wrap; justify-content: center; gap: 8px;
}
.explore-landing-empty .landing-chip {
  font: inherit; font-size: var(--font-size-footnote); font-weight: 600;
  padding: 10px 16px; border-radius: var(--radius-full);
  background: var(--color-accent-subtle); color: var(--color-accent-deep);
  border: 1px solid var(--color-accent-bg);
  cursor: pointer;
  min-height: var(--spacing-tap-min);
  transition: background-color 120ms, color 120ms;
}
.explore-landing-empty .landing-chip:hover {
  background: var(--color-accent-fill); color: var(--color-accent-foreground);
  border-color: var(--color-accent-fill);
}

/* 2026-05-03 modal-to-fullpage migration audit: tp-trip-picker-* (backdrop +
 * modal shell + actions + cancel button) CSS 已退場。chooser 改 anchored
 * popover（該 popover 元件後來也已移除，改走 /favorites/:id/add-to-trip 全頁）。 */
`;

export default function ExplorePage() {
  useRequireAuth();
  const { user } = useCurrentUser();
  const navigate = useNavigate();
  const goBack = useNavigateBack('/favorites');

  const [restored] = useState(readExploreContext);
  const [query, setQuery] = useState(restored?.query ?? '');
  const [searching, setSearching] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState(false);
  const [mapsMessage, setMapsMessage] = useState<string | null>(null);
  const [results, setResults] = useState<PoiSearchResult[]>(restored?.results ?? []);
  const [savedKeyRows, setSavedKeyRows] = useState<SavedKeyRow[]>([]);
  const favoriteMutationVersionRef = useRef(0);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  // Region selector + category subtab filter
  const [region, setRegion] = useState<string>(restored?.region ?? '全部地區');
  const [category, setCategory] = useState<string>(restored?.category ?? 'all');
  const moreRef = useRef<HTMLDetailsElement>(null);

  // v2.55.73: 動態細類 chip（Variant C）— 由當前結果的 Google primaryType 生成、依數量
  // 排序、帶父類三色 tone。前 INLINE_CHIP_LIMIT 個 inline，其餘進「更多」選單。
  const INLINE_CHIP_LIMIT = 4;
  const fineCategories = useMemo(() => {
    const byLabel = new Map<string, { label: string; tone: string; count: number }>();
    for (const poi of results) {
      const label = poiCategoryLabel(poi.category ?? '') ?? '其他';
      const hit = byLabel.get(label);
      if (hit) hit.count += 1;
      else byLabel.set(label, { label, tone: poiTypeToTone(mapNominatimCategory(poi.category ?? '')), count: 1 });
    }
    return Array.from(byLabel.values()).sort((a, b) => b.count - a.count);
  }, [results]);
  const inlineChips = fineCategories.slice(0, INLINE_CHIP_LIMIT);
  const overflowChips = fineCategories.slice(INLINE_CHIP_LIMIT);
  // 新搜尋後選過的細類可能已不存在 → 退回「為你推薦」，避免 filter 空畫面（衍生值，不用 effect）。
  const activeCategory =
    category === 'all' || fineCategories.some((c) => c.label === category) ? category : 'all';
  // 選中的細類若落在「更多」選單內 → summary 顯該 label 並 active（否則 row 上看不出已選）。
  const activeInOverflow = overflowChips.some((c) => c.label === activeCategory);

  /* Region picker popover state (取代 window.prompt) */
  const [regionPickerOpen, setRegionPickerOpen] = useState(false);
  const [regionInputOpen, setRegionInputOpen] = useState(false);
  const regionAnchorRef = useRef<HTMLDivElement>(null);
  const regionButtonRef = useRef<HTMLButtonElement>(null);

  // Click-outside / Escape close popover
  useEffect(() => {
    if (!regionPickerOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (regionAnchorRef.current && !regionAnchorRef.current.contains(e.target as Node)) {
        setRegionPickerOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setRegionPickerOpen(false);
        regionButtonRef.current?.focus();
      }
    }
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [regionPickerOpen]);

  // Combined option list — POPULAR + active trip's region (if not in popular)
  const regionOptions = useMemo(() => {
    const list: string[] = [...POPULAR_REGIONS];
    if (region !== '全部地區' && !list.includes(region)) {
      list.splice(1, 0, region);
    }
    return list;
  }, [region]);

  /**
   * Mini-fetch /poi-favorites → favoriteKeySet (MF6) — 只為了 heart toggle disable
   * 正確性。PoiFavoritesPage 拆出後 ExplorePage 不再做完整 saved CRUD，但 heart
   * disable 「已收藏」 狀態仍要正確。codebase 沒 React Query/SWR，各頁獨立 fetch。
   */
  const loadSaved = useCallback(async () => {
    const version = favoriteMutationVersionRef.current;
    try {
      const rows = unwrap(await typedApi.get('/api/poi-favorites')) as unknown as SavedKeyRow[];
      if (version === favoriteMutationVersionRef.current) setSavedKeyRows(rows);
    } catch {
      // silent — likely 401 or transient; heart disable 退回「皆未收藏」 fallback。
    }
  }, []);

  useEffect(() => { void loadSaved(); }, [loadSaved]);

  /* v2.31.43：Map<key, id> 取代 Set<key>，toggle off 走 DELETE 必須拿到 id。 */
  const favoriteKeyMap = useMemo(
    () => new Map<string, number>(
      savedKeyRows.map((r) => [`${r.poiType}::${r.poiName}`, r.id] as const),
    ),
    [savedKeyRows],
  );

  // AbortController + sequence guard — 防 auto-search / chip click / manual
  // submit 三路 fetch race，慢 response 覆蓋快 response。Submit-based UX 跟
  // usePoiSearch 的 debounce 範式不同 (按 Enter / chip 立即查)，留 fetch 但
  // 加 abort + seq。
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchGenerationRef = useRef(0);
  const searchScopeRef = useRef<{ query: string; region: string } | null>(restored?.searchScope ?? null);
  const loadMorePendingRef = useRef(false);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  /** 下一頁 token（null = 沒有更多）。Google Text Search 每頁 20 筆。 */
  const [nextPageToken, setNextPageToken] = useState<string | null>(restored?.nextPageToken ?? null);
  /** 已載入幾頁。上限 MAX_SEARCH_PAGES —— 每多一頁就是多一次 Text Search 計費
   *  （Enterprise tier，每月免費額度僅 1K）。使用者不捲就不會多打。 */
  const [pagesLoaded, setPagesLoaded] = useState(restored?.pagesLoaded ?? 1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const loadMoreSentinelRef = useRef<HTMLButtonElement | null>(null);

  async function runSearch(q: string) {
    if (q.length < 2) {
      // 欄位格式錯 → 欄位自己的 FieldError（DESIGN.md Error & Status Messaging），修正前不會消失
      setQueryError('至少輸入 2 個字');
      return;
    }
    setQueryError(null);
    searchAbortRef.current?.abort();
    loadMoreAbortRef.current?.abort();
    loadMorePendingRef.current = false;
    setLoadingMore(false);
    ++searchGenerationRef.current;
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearching(true);
    setSearchError(false);
    setMapsMessage(null);
    try {
      const regionApi = regionToApiParam(region);
      const body = unwrap(await typedApi.get('/api/poi-search', {
        query: { q, limit: 20, ...(regionApi ? { region: regionApi } : {}) },
        signal: ctrl.signal,
      })) as unknown as { results?: PoiSearchResult[]; nextPageToken?: string | null };
      if (searchAbortRef.current === ctrl) {
        searchScopeRef.current = { query: q, region };
        setResults(body.results ?? []);
        setNextPageToken(body.nextPageToken ?? null);
        setPagesLoaded(1);
        setLoadingMore(false);
        setLoadMoreError(false);
        // v2.55.73: 新搜尋結果 → 細類 chip 重算，重置 filter 回「為你推薦」，
        // 避免上次選的細類 label 在新結果中復活、靜默隱藏結果（在 handler 重置而非 effect）。
        setCategory('all');
      }
    } catch (err) {
      // signal.aborted 直接判 — apiFetch 把 AbortError wrap 成 NET_TIMEOUT，
      // 用 signal state 比 err.name 更精準（avoids ApiError → DOMException name 損失）。
      if (ctrl.signal.aborted) return;
      const unavailable = mapsUnavailableMessage(err);
      showToast(unavailable ?? '搜尋失敗，請稍後再試', 'error', 3000);
      if (searchAbortRef.current === ctrl) {
        setSearchError(true);
        setMapsMessage(unavailable);
      }
    } finally {
      if (searchAbortRef.current === ctrl) setSearching(false);
    }
  }

  /** 捲到結果底部時載下一頁。三道閘：沒 token、已達頁數上限、正在載 → 不打。 */
  const loadMoreResults = useCallback(async () => {
    const scope = searchScopeRef.current;
    if (!scope || !nextPageToken || pagesLoaded >= MAX_SEARCH_PAGES || loadMorePendingRef.current || searching) return;
    const generation = searchGenerationRef.current;
    const ctrl = new AbortController();
    loadMoreAbortRef.current = ctrl;
    loadMorePendingRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const regionApi = regionToApiParam(scope.region);
      const body = unwrap(await typedApi.get('/api/poi-search', {
        query: { q: scope.query, limit: 20, ...(regionApi ? { region: regionApi } : {}), pageToken: nextPageToken },
        signal: ctrl.signal,
      })) as unknown as { results?: PoiSearchResult[]; nextPageToken?: string | null };
      if (generation !== searchGenerationRef.current) return;
      setResults((prev) => {
        const seen = new Set(prev.map((poi) => poi.place_id));
        return [...prev, ...(body.results ?? []).filter((poi) => !seen.has(poi.place_id))];
      });
      setNextPageToken(body.nextPageToken ?? null);
      setPagesLoaded((n) => n + 1);
    } catch (err) {
      if (generation !== searchGenerationRef.current || ctrl.signal.aborted) return;
      showToast(mapsUnavailableMessage(err) ?? '載入更多失敗，請稍後再試', 'error', 3000);
      setLoadMoreError(true);
    } finally {
      if (generation === searchGenerationRef.current) {
        loadMorePendingRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [nextPageToken, pagesLoaded, searching]);

  // 哨兵進入視野 → 載下一頁。deps 帶 loadMoreResults：token / 頁數變動後要重掛，
  // 否則 observer 抓著舊 closure 的 nextPageToken 會一直請求同一頁。
  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (!loadMoreError && entries.some((e) => e.isIntersecting)) void loadMoreResults();
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMoreResults, loadMoreError, results.length, nextPageToken, pagesLoaded]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    await runSearch(query.trim());
  }

  /** F6 design-review: chip suggestion click → 自動填欄 + 觸發搜尋。 */
  function handleChipClick(suggestion: string) {
    setQuery(suggestion);
    void runSearch(suggestion);
  }

  /** F6 design-review: landing empty state suggestion chips。 */
  const SUGGESTED_QUERIES = ['沖繩美麗海水族館', '首里城', '國際通', '古宇利大橋', '美國村'];

  /* mount auto-search default seed — 對齊 mockup landing 熱門 POI grid。 */
  const [hasAutoSearched, setHasAutoSearched] = useState(restored !== null);
  useEffect(() => {
    if (hasAutoSearched) return;
    const seed = region !== '全部地區' ? region : '東京';
    setHasAutoSearched(true);
    void runSearch(seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region]);

  /**
   * v2.31.43 toggle 版本：is-saved 走 DELETE，否則走原本的 find-or-create + POST。
   * Heart icon click → 已收藏移除 / 未收藏加入，single button 兩種 affordance。
   */
  async function handleToggleFavorite(poi: PoiSearchResult, isPoiFavorited: boolean) {
    setSavingIds((s) => new Set(s).add(poi.place_id));
    try {
      if (isPoiFavorited) {
        const key = `${mapNominatimCategory(poi.category ?? '')}::${poi.name}`;
        const favoriteId = favoriteKeyMap.get(key);
        if (favoriteId == null) {
          showToast('找不到對應收藏 id，請重整頁面', 'error', 3000);
          return;
        }
        await typedApi.delete('/api/poi-favorites/{id}', { path: { id: String(favoriteId) } });
        favoriteMutationVersionRef.current++;
        setSavedKeyRows((rows) => rows.filter((row) => row.id !== favoriteId));
        showToast(`已取消收藏「${poi.name}」`, 'success', 2000);
        return;
      }
      // PR-T 2026-04-26：Nominatim raw 'tourism' / 'amenity' / 'shop' 會被
      // pois.type CHECK constraint 拒收 → 503；走 mapNominatimCategory 映射。
      const createResp = unwrap(await typedApi.post('/api/pois/find-or-create', {
        body: {
          name: poi.name,
          type: mapNominatimCategory(poi.category ?? ''),
          lat: poi.lat,
          lng: poi.lng,
          address: poi.address ?? '',
          category: poi.category ?? '',
          source: 'user-explore',
          place_id: poi.place_id,
        },
      })) as unknown as { id: number };
      let saved: { id: number };
      try {
        saved = unwrap(await typedApi.post('/api/poi-favorites', {
          body: { poiId: createResp.id },
        })) as unknown as { id: number };
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          favoriteMutationVersionRef.current++;
          try {
            const rows = unwrap(await typedApi.get('/api/poi-favorites')) as unknown as SavedKeyRow[];
            const key = `${mapNominatimCategory(poi.category ?? '')}::${poi.name}`;
            if (rows.some((row) => `${row.poiType}::${row.poiName}` === key)) {
              setSavedKeyRows(rows);
              showToast(`「${poi.name}」已在收藏中`, 'info', 2000);
              return;
            }
          } catch {
            showToast(`「${poi.name}」已在收藏中，請重整以更新狀態`, 'info', 3000);
            return;
          }
        }
        throw err;
      }
      favoriteMutationVersionRef.current++;
      setSavedKeyRows((rows) => [...rows.filter((row) => row.id !== saved.id), {
        id: saved.id, poiName: poi.name, poiType: mapNominatimCategory(poi.category ?? ''),
      }]);
      showToast(`已加入收藏「${poi.name}」`, 'success', 2000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '未知錯誤';
      const verb = isPoiFavorited ? '取消收藏' : '加入收藏';
      showToast(`${verb}失敗：${msg}`, 'error', 3000);
    } finally {
      setSavingIds((s) => {
        const next = new Set(s);
        next.delete(poi.place_id);
        return next;
      });
    }
  }

  const main = (
    <div className="explore-shell">
      <style>{SCOPED_STYLES}</style>
      {/* v2.33.140: 拔 TitleBar 右上「收藏」ghost action — back ← 已回 /favorites，
          重複入口 user feedback「不需要右上角的按鈕」。 */}
      <TitleBar
        title="探索"
        back={goBack}
        backLabel="返回收藏"
        backLabelVisible
      />
      <div className="explore-wrap" data-testid="explore-page">
        <ToastContainer />

        <>
            {/* Section 4.9：對齊 mockup section 18 (line 7298-7311) element 順序
              * → region pill → search bar → subtab chips → grid */}
            <div className="explore-region-bar">
              <div className="explore-region-picker-anchor" ref={regionAnchorRef}>
                <button
                  ref={regionButtonRef}
                  type="button"
                  className="explore-region-pill"
                  onClick={() => setRegionPickerOpen((v) => !v)}
                  aria-expanded={regionPickerOpen}
                  data-testid="explore-region-pill"
                >
                  <Icon name="location-pin" />
                  <span>{region} ▾</span>
                </button>
                {regionPickerOpen && (
                  <div className="explore-region-popover" role="group" aria-label="選擇地區" data-testid="explore-region-popover">
                    {regionOptions.map((opt) => (
                      <button
                        type="button"
                        key={opt}
                        aria-pressed={opt === region}
                        className={`explore-region-option${opt === region ? ' is-active' : ''}`}
                        onClick={() => {
                          setRegion(opt);
                          setRegionPickerOpen(false);
                          regionButtonRef.current?.focus();
                        }}
                        data-testid={`explore-region-option-${opt}`}
                      >
                        {opt}
                      </button>
                    ))}
                    <div className="explore-region-option-divider" aria-hidden="true" />
                    <button
                      type="button"
                      className="explore-region-option explore-region-option-custom"
                      onClick={() => {
                        setRegionPickerOpen(false);
                        setRegionInputOpen(true);
                      }}
                      data-testid="explore-region-option-custom"
                    >
                      + 自訂地區…
                    </button>
                  </div>
                )}
              </div>
            </div>

            <form className="explore-search" onSubmit={handleSearch}>
              <span className="search-icon"><Icon name="search" /></span>
              <input
                type="text"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setQueryError(null); }}
                placeholder="搜尋景點、餐廳、住宿…"
                aria-invalid={queryError ? true : undefined}
                aria-describedby={queryError ? 'explore-search-error' : undefined}
                data-testid="explore-search-input"
                {...shortcutAttrs('search')}
              />
              <button type="submit" disabled={searching} data-testid="explore-search-submit">
                {searching ? '搜尋中...' : '搜尋'}
              </button>
            </form>
            {queryError && (
              <InlineError message={queryError} testId="explore-search-error" className="explore-field-error" />
            )}

            <div className="explore-subtabs" role="group" aria-label="景點類別">
              {/* v2.55.73: 動態細類 chip — 「為你推薦」永遠第一，其餘由結果 primaryType
                  生成、依數量排序、帶三色 tone。前 4 inline，長尾收進「更多」details 選單。 */}
              <button
                type="button"
                aria-pressed={activeCategory === 'all'}
                className={`explore-subtab ${activeCategory === 'all' ? 'is-active' : ''}`}
                onClick={() => setCategory('all')}
                data-testid="explore-cat-all"
              >
                為你推薦
                {results.length > 0 && <span className="explore-subtab-count">{results.length}</span>}
              </button>
              {inlineChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  aria-pressed={activeCategory === chip.label}
                  className={`explore-subtab ${activeCategory === chip.label ? 'is-active' : ''}`}
                  data-tone={chip.tone}
                  onClick={() => setCategory(chip.label)}
                  data-testid={`explore-cat-${chip.label}`}
                >
                  {chip.label}
                  <span className="explore-subtab-count">{chip.count}</span>
                </button>
              ))}
              {overflowChips.length > 0 && (
                <details className="explore-cat-more" ref={moreRef} onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    e.currentTarget.open = false;
                    e.currentTarget.querySelector('summary')?.focus();
                  }
                }}>
                  <summary
                    className={`explore-subtab explore-cat-more-summary ${activeInOverflow ? 'is-active' : ''}`}
                    data-testid="explore-cat-more"
                  >
                    {activeInOverflow ? activeCategory : '更多'}
                    <span className="explore-subtab-count">{overflowChips.length}</span>
                  </summary>
                  <div className="explore-cat-menu" role="group" aria-label="更多景點類別">
                    {overflowChips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        aria-pressed={activeCategory === chip.label}
                        className={`explore-cat-menu-item ${activeCategory === chip.label ? 'is-active' : ''}`}
                        data-tone={chip.tone}
                        onClick={() => {
                          setCategory(chip.label);
                          if (moreRef.current) moreRef.current.open = false;
                        }}
                        data-testid={`explore-cat-menu-${chip.label}`}
                      >
                        <span className="explore-cat-menu-dot" />
                        {chip.label}
                        <span className="explore-subtab-count">{chip.count}</span>
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </div>

            {searchError && results.length > 0 && !searching && (
              <div className="explore-search-error" role="alert">
                <span>{mapsMessage ? `${mapsMessage}，仍顯示先前結果。` : '搜尋失敗，仍顯示先前結果。'}</span>
                <button type="button" onClick={() => void runSearch(query.trim())}>重新搜尋</button>
              </div>
            )}

            {results.length > 0 && (() => {
              // Section 4.9：client-side category filter only。region bias 從 v2.23.4
              // 起改走 server-side locationBias circle（functions/api/poi-search.ts）—
              // address-includes 中文 city 名 client filter 對英文 address「Tokyo, Japan」
              // 永遠 mismatch，drop。
              // v2.55.73: exact 細類 label 過濾（chip label 由 poiCategoryLabel 生成，
              // 與此處同一函式 → 保證一致）。activeCategory 已防 stale label。
              const filtered =
                activeCategory === 'all'
                  ? results
                  : results.filter((p) => (poiCategoryLabel(p.category ?? '') ?? '其他') === activeCategory);
              // v2.31.55：query 空時 user 在「為你推薦」auto-seed landing，
              // header「搜尋結果」語意不對。改 conditional：query 有值 = 真正搜尋
              // → 「搜尋結果」；query 空 = landing → 「推薦景點」。對齊 add-stop /
              // change-poi page section title 同樣的 search/landing 切換邏輯。
              const sectionTitle = query.trim().length >= 2 ? '搜尋結果' : '推薦景點';
              return (
                <section className="explore-section" data-testid="explore-results">
                  <h2>{sectionTitle}</h2>
                  <p className="section-meta">
                    {filtered.length} / {results.length} 個景點 · 點愛心圖示加入我的收藏
                  </p>
                  {filtered.length === 0 ? (
                    // v2.31.22: filter 0 結果 empty state — 以前是空白讓 user 迷路。
                    <div className="explore-filter-empty" data-testid="explore-filter-empty">
                      <p>沒有符合「{activeCategory}」的結果。試試其他分類或回到「為你推薦」。</p>
                      <button
                        type="button"
                        className="explore-filter-empty-reset"
                        onClick={() => setCategory('all')}
                        data-testid="explore-filter-empty-reset"
                      >
                        回到為你推薦
                      </button>
                    </div>
                  ) : (
                  <div className="explore-poi-grid">
                    {filtered.map((poi) => {
                      /* v2.31.43：key 用 mapped category 對齊 backend pois.type 寫法
                       * （`/pois/find-or-create` body `type: mapNominatimCategory(...)`）。
                       * 之前用 raw `poi.category` 算 key，永遠跟 saved row poiType 對不上，
                       * isPoiFavorited heart 永遠 false → 重複加收藏。順手修。 */
                      const key = `${mapNominatimCategory(poi.category ?? '')}::${poi.name}`;
                      const isPoiFavorited = favoriteKeyMap.has(key);
                      const isSaving = savingIds.has(poi.place_id);
                      return (
                        <article className="explore-poi-card" key={poi.place_id} data-tone={poiTypeToTone(mapNominatimCategory(poi.category))}>
                          {/* 裝飾 cover（純三色漸層、無語意）maintains aria-hidden。
                              interactive 按鈕移到 card 直屬（card 是 position:relative 定位脈絡，
                              位置不變）— 否則 aria-hidden 會把收藏/加入行程按鈕從 a11y tree 移除。 */}
                          <div className="explore-poi-cover" aria-hidden="true" />
                          <button
                            type="button"
                            className={`explore-poi-heart ${isPoiFavorited ? 'is-saved' : ''}`}
                            onClick={() => !isSaving && handleToggleFavorite(poi, isPoiFavorited)}
                            disabled={isSaving}
                            aria-label={isPoiFavorited ? '已收藏 · 點擊取消' : '加入收藏'}
                            title={isPoiFavorited ? '已收藏 · 點擊取消' : '加入收藏'}
                            data-testid={`explore-save-btn-${poi.place_id}`}
                          >
                            <Icon name="heart" />
                          </button>
                          {/* v2.23.8: ➕ 加入行程 — direct-mode AddPoiFavoriteToTripPage（不需先收藏） */}
                          <button
                            type="button"
                            className="explore-poi-add-to-trip"
                            onClick={() => {
                              try {
                                sessionStorage.setItem(EXPLORE_CONTEXT_KEY, JSON.stringify({
                                  query, region, category, results, nextPageToken, pagesLoaded,
                                  searchScope: searchScopeRef.current,
                                } satisfies ExploreContext));
                              } catch { /* Storage may be unavailable; navigation still works. */ }
                              const params = new URLSearchParams({
                                place_id: poi.place_id,
                                name: poi.name,
                                lat: String(poi.lat),
                                lng: String(poi.lng),
                              });
                              if (poi.address) params.set('address', poi.address);
                              if (poi.category) params.set('category', poi.category);
                              navigate(`/add-to-trip?${params.toString()}`);
                            }}
                            aria-label="加入行程"
                            title="加入行程"
                            data-testid={`explore-add-to-trip-btn-${poi.place_id}`}
                          >
                            <Icon name="plus" />
                          </button>
                          <div className="explore-poi-body">
                            {/* v2.31.20: poi.category 是 Google Places primary type
                              * (例 'ramen_restaurant')。直接 render 會顯 RAMEN_RESTAURANT
                              * raw enum；走 mapNominatimCategory → 中文 label。 */}
                            {/* v2.55.73: 顯示細類 label（拉麵/神社…）；未收錄英文則顯英文（事後補救）。 */}
                            <div className="poi-category">{poiCategoryLabel(poi.category) ?? 'POI'}</div>
                            <div className="poi-name">{poi.name}</div>
                            <div className="poi-address">{poi.address ?? ''}</div>
                            {/* v2.31.12: backend `PoiSearchResult.rating` 已含 Google rating。
                              v2.34.38 prod audit fix: 無 rating 不 render ★（之前 fallback
                              「探索更多評論」是 CTA-as-rating 怪 UX 看似 link 實則無動作）。 */}
                            {typeof poi.rating === 'number' && (
                              <div className="explore-poi-rating">
                                <span className="explore-poi-rating-star">★</span>
                                <span>{poi.rating.toFixed(1)}</span>
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  )}
                </section>
              );
            })()}

            {/* 捲到底哨兵：進入視野就載下一頁。用 IntersectionObserver 而非 scroll
                listener —— 探索頁的捲動容器隨版面（手機整頁 / 桌機欄）不同，哨兵
                不需要知道自己在誰裡面捲。loadMoreResults 內部三道閘擋重複觸發。 */}
            {results.length > 0 && nextPageToken && pagesLoaded < MAX_SEARCH_PAGES && (
              <button
                type="button"
                ref={loadMoreSentinelRef}
                className="explore-load-more"
                data-testid="explore-load-more"
                aria-live="polite"
                disabled={!loadMoreError}
                onClick={() => void loadMoreResults()}
              >
                {loadMoreError ? '重試載入更多' : loadingMore ? '載入更多…' : ''}
              </button>
            )}
            {results.length > 0 && (!nextPageToken || pagesLoaded >= MAX_SEARCH_PAGES) && (
              <div className="explore-load-more is-end" data-testid="explore-results-end">
                已顯示全部 {results.length} 筆結果
              </div>
            )}

            {results.length === 0 && query && !searching && (
              <div className="explore-empty">{searchError ? mapsMessage ?? '搜尋失敗，請再試一次。' : `沒有找到「${query}」的結果。換個關鍵字試試？`}</div>
            )}

            {/* 2026-04-29 (E5):landing empty state 移除,改 mount auto search
             * 帶熱門 POI grid。fallback empty state 只 fire 在 search 失敗 +
             * 沒結果情境(沒 query,results=[]),提供 chip 讓 user 重啟。 */}
            {results.length === 0 && !query && !searching && hasAutoSearched && (
              <div className="explore-landing-empty" data-testid="explore-landing-empty">
                <div className="landing-eyebrow">沒拿到結果</div>
                <h3 className="landing-title">{searchError ? mapsMessage ?? '搜尋暫時失敗' : '試試這些'}</h3>
                <p className="landing-copy">{searchError
                  ? '請再試一次，或點下方建議搜尋。'
                  : '看起來這個地區暫時沒結果，點下方建議或自行搜尋。'}</p>
                <div className="landing-chips">
                  {SUGGESTED_QUERIES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="landing-chip"
                      onClick={() => handleChipClick(s)}
                      data-testid={`explore-suggestion-${s}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
        </>
      </div>

      {/* Region 自訂 input modal (取代 window.prompt) */}
      <InputModal
        open={regionInputOpen}
        title="自訂地區"
        message="輸入要查看的地區，例如：「大阪」、「曼谷」、「巴黎」。"
        placeholder="地區名稱"
        defaultValue={region === '全部地區' ? '' : region}
        confirmLabel="切換"
        allowEmpty
        onConfirm={(v) => {
          setRegion(v.trim() || '全部地區');
          setRegionInputOpen(false);
        }}
        onCancel={() => setRegionInputOpen(false)}
      />
    </div>
  );

  return (
    <AppShell
      sidebar={<DesktopSidebarConnected />}
      main={main}
      bottomNav={<GlobalBottomNav authed={user !== null} />}
    />
  );
}
