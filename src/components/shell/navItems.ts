/**
 * navItems — primary IA（行程 / 地圖 / 收藏 / Bot）單一來源。
 *
 * GlobalBottomNav（手機底部浮動玻璃膠囊）+ DesktopSidebar（桌機 macOS sidebar 頂部，
 * §10.1 owner 2026-07-19）共用同一份 items + active 判定，避免兩份路徑 pattern 漂移。
 * 帳號 / 登入已移出 tab slot（手機 header 右上圓圈 / 桌機 sidebar 左下 chip）。
 *
 * 純資料 + 純函式模組（無 React / JSX）→ 可被 mock GlobalBottomNav 的測試安全共用。
 */

export interface NavItem {
  key: 'trips' | 'map' | 'expense' | 'favorites' | 'explore' | 'bot';
  label: string;
  href: string;
  icon: string;
  /** 選中時的實心版本（#1707：選中不只靠顏色） */
  iconActive: string;
  matchPrefixes: readonly string[];
  exactOnly?: boolean;
  /** 額外 path 正則（比 prefix 更精確，例：/trip/:id/map 也算「地圖」active） */
  additionalActivePatterns?: readonly RegExp[];
  tripHref?: (tripId: string) => string;
  rootListsTrips?: boolean;
}

// 「地圖」 tab — /map exact + /trip/:id/map + /trip/:id/stop/:id/map（in-trip map view），
// 但 /manage/map-xxx 不誤觸（純文字 prefix 不夠精確）。
const MAP_ACTIVE_PATTERNS = [/^\/trip\/[^/]+\/map\/?$/, /^\/trip\/[^/]+\/stop\/[^/]+\/map\/?$/];
// 「行程」 tab — /trips + /trip/:id + 子路由 active，但 /trip/:id/map 與 stop/:id/map 算地圖。
const TRIPS_ACTIVE_PATTERNS = [/^\/trip\/[^/]+(?:\/?$|\/(?!(?:map|expense|expense\/conflicts|stop\/[^/]+\/map)\/?$).*)/];
const EXPENSE_ACTIVE_PATTERNS = [/^\/trip\/[^/]+\/expense(?:\/conflicts)?\/?$/];
// 「收藏」 tab — /favorites primary + /favorites/* 子路由 + /explore（secondary entry）。
const FAVORITES_ACTIVE_PATTERNS = [/^\/explore(?:\/|$)/, /^\/favorites\//];

const tripDetailHref = (tripId: string) => `/trips?selected=${encodeURIComponent(tripId)}`;

export const PRIMARY_NAV_ITEMS: ReadonlyArray<NavItem> = [
  { key: 'trips',     label: '行程', href: '/trips',     icon: 'nav-suitcase', iconActive: 'nav-suitcase-fill', matchPrefixes: ['/trips'], additionalActivePatterns: TRIPS_ACTIVE_PATTERNS, tripHref: tripDetailHref, rootListsTrips: true },
  { key: 'map',       label: '地圖', href: '/map',       icon: 'nav-map', iconActive: 'nav-map-fill',   matchPrefixes: ['/map'], exactOnly: true, additionalActivePatterns: MAP_ACTIVE_PATTERNS, tripHref: (id) => `/trip/${encodeURIComponent(id)}/map` },
  { key: 'expense',   label: '分帳', href: '/expense',   icon: 'nav-split', iconActive: 'nav-split-fill', matchPrefixes: ['/expense'], exactOnly: true, additionalActivePatterns: EXPENSE_ACTIVE_PATTERNS, tripHref: (id) => `/trip/${encodeURIComponent(id)}/expense` },
  { key: 'favorites', label: '收藏', href: '/favorites', icon: 'nav-fav', iconActive: 'nav-fav-fill',   matchPrefixes: ['/favorites'], additionalActivePatterns: FAVORITES_ACTIVE_PATTERNS },
  { key: 'bot',       label: 'Bot',  href: '/bot',       icon: 'nav-bot', iconActive: 'nav-bot-fill',   matchPrefixes: ['/bot'] },
  // 帳號不在 tab（HIG 4-tab，grill v2 owner 2026-07-23，supersede #1120 五-tab）：
  // 帳號入口＝手機 header 右上 <AccountCircle/> 圓圈 → Account sheet（W1）／桌機 sidebar 左下 chip。
  // 見 docs/plans/apple-hig-compliance/、DESIGN.md :247。
];

const EXPLORE_NAV_ITEM: NavItem = { key: 'explore', label: '探索', href: '/explore', icon: 'search', iconActive: 'search', matchPrefixes: ['/explore'] };

export const SIDEBAR_NAV_ITEMS: ReadonlyArray<NavItem> = PRIMARY_NAV_ITEMS.flatMap((item) =>
  item.key === 'bot' ? [EXPLORE_NAV_ITEM, item] : [item]);

export function sidebarActiveKey(pathname: string): NavItem['key'] | undefined {
  return isItemActive(pathname, EXPLORE_NAV_ITEM) ? 'explore' : activeNavItem(pathname)?.key;
}

export function sidebarDestination(item: NavItem, remembered: string | null, activeTripId: string | null): string {
  const inExplore = !!remembered && isItemActive(new URL(remembered, 'http://x').pathname, EXPLORE_NAV_ITEM);
  return tabDestination(item, inExplore ? null : remembered, activeTripId);
}

/**
 * tab reselect（spec §1）：點擊「已在該 branch 根」的 tab → 內容捲頂（不清篩選、不重載）。
 * scroll 容器＝`.app-shell-main`（AppShell 的 main 是 overflow scroller，桌機/手機共用）。
 * reduce-motion 時用 auto（不平滑）。GlobalBottomNav（手機）+ DesktopSidebar（桌機）共用。
 */
export function scrollBranchToTop(): void {
  if (typeof document === 'undefined') return;
  const main = document.querySelector<HTMLElement>('.app-shell-main');
  if (!main) return;
  const reduce =
    typeof window !== 'undefined' &&
    !!window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior: ScrollBehavior = reduce ? 'auto' : 'smooth';
  // 實際 scroller 因頁而異：`.app-shell-main` 有 overflow，但多數列表頁又自帶 inner scroll
  // 容器（如 .tp-trips-shell / .tp-account-shell overflow-y:auto，此時 main 本身不捲）。與其
  // 逐頁猜 selector，直接把 main 自己或其內任何「已捲動」（scrollTop>0）的元素捲頂 —— 通常
  // 只有一個在捲。click 才觸發、非熱路徑，querySelectorAll 成本可接受。
  const targets = [main, ...Array.from(main.querySelectorAll<HTMLElement>('*'))].filter(
    (el) => el.scrollTop > 0,
  );
  for (const el of targets) el.scrollTo({ top: 0, behavior });
}

/**
 * 切換 active trip 後要去哪頁（桌機側欄與 trip switcher 共用的唯一判斷）：
 * 地圖 → 該行程地圖、其他 → 行程詳情。
 */
export function tripDestination(pathname: string, tripId: string): string {
  const tripHref = activeNavItem(pathname)?.tripHref ?? tripDetailHref;
  return tripHref(tripId);
}

const WITHOUT_NAV = /^\/(?:$|(?:login|signup|auth|oauth|invite|privacy|s)(?:\/|$)|trip\/[^/]+\/print\/?$)/;

export const pageHasNav = (pathname: string) => !WITHOUT_NAV.test(pathname);

export function activeNavItem(pathname: string): NavItem | undefined {
  return PRIMARY_NAV_ITEMS.find((item) => isItemActive(pathname, item));
}

export function tripIdOfLocation(location: string): string | null {
  const url = new URL(location, 'http://x');
  const inPath = url.pathname.match(/^\/trip\/([^/]+)/)?.[1];
  if (inPath) return decodeURIComponent(inPath);
  if (url.pathname === '/trips') return url.searchParams.get('selected');
  return null;
}

export function tabDestination(item: NavItem, remembered: string | null, activeTripId: string | null): string {
  if (!remembered) return item.href;
  if (!item.tripHref || !activeTripId) return remembered;
  const rememberedTripId = tripIdOfLocation(remembered);
  if (rememberedTripId === null || rememberedTripId === activeTripId) return remembered;
  return item.tripHref(activeTripId);
}

export function isItemActive(pathname: string, item: NavItem): boolean {
  // additionalActivePatterns 優先（更精確的 regex match）
  if (item.additionalActivePatterns) {
    for (const re of item.additionalActivePatterns) {
      if (re.test(pathname)) return true;
    }
  }
  for (const prefix of item.matchPrefixes) {
    if (pathname === prefix) return true;
    if (!item.exactOnly && pathname.startsWith(prefix + '/')) return true;
  }
  return false;
}
