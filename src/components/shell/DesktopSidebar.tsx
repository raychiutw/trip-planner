/**
 * DesktopSidebar — 720 以上的側欄（#1926）：六個主導覽項目、行程搜尋、行程清單。
 * 外形與項目照 #1911 原型；1024 以上固定在左側，以下由 AppShell 收起、叫出來時浮在主區上。
 *
 * prop-driven：清單資料由上層（DesktopSidebarConnected）經 useMyTrips 注入
 * `trips`，active trip 經 `activeTripId`；pure 版保留給測試 / explicit override。
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getRememberedBranchLocation } from '../../lib/branchMemory';
import clsx from 'clsx';
import type { MyTrip, MyTripsState } from '../../hooks/useMyTrips';
import Icon from '../shared/Icon';
import SidebarToggle from './SidebarToggle';
import TripCardMenu, { type TripCardMenuProps } from '../trip/TripCardMenu';
import { closeSidebarDrawer } from '../../lib/sidebarCollapse';
import { SIDEBAR_NAV_ITEMS, scrollBranchToTop, sidebarActiveKey, sidebarDestination, tripDestination, type NavItem } from './navItems';
import { useActiveTrip } from '../../contexts/ActiveTripContext';

const SCOPED_STYLES = `
.tp-sidebar {
  background: var(--color-secondary);
  border-radius: 24px;
  box-shadow: var(--shadow-md);
  padding: 12px 8px;
  display: flex; flex-direction: column;
  height: 100%; box-sizing: border-box;
  overflow: hidden;
}
.tp-sidebar-scroll {
  flex: 1; min-height: 0;
  overflow-y: auto; overscroll-behavior: contain;
  scrollbar-width: none;
  /* 捲動區會裁掉焦點外框，讓出 4px */
  margin: -4px; padding: 4px;
}
.tp-sidebar-nav, .tp-sidebar-trips { display: flex; flex-direction: column; }
.tp-sidebar-nav-item,
.tp-trip-item {
  position: relative; flex-shrink: 0; box-sizing: border-box;
  display: flex; align-items: center; gap: 10px;
  width: 100%; min-height: var(--spacing-tap-min);
  padding: 8px 11px; border-radius: var(--radius-lg);
  color: var(--color-foreground);
  font-size: var(--font-size-button); font-weight: 400; line-height: 1.3;
  text-decoration: none; cursor: pointer;
  transition: background 150ms var(--transition-timing-function-apple), color 150ms;
}
.tp-trip-item > span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tp-sidebar-nav-item .svg-icon { width: 22px; height: 22px; flex-shrink: 0; }
.tp-sidebar-nav-item:hover, .tp-trip-item:hover { background: var(--color-hover); }
.tp-sidebar-nav-item:focus-visible, .tp-trip-item:focus-visible,
.tp-sidebar-past-toggle:focus-visible, .tp-sidebar-toggle:focus-visible,
.tp-sidebar-search-clear:focus-visible {
  outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background);
}
.tp-sidebar-nav-item.is-active { background: var(--color-accent-bg); color: var(--color-selected-fg); font-weight: 600; }
.tp-trip-item.is-active { background: var(--color-accent-bg); color: var(--color-selected-fg); font-weight: 600; }

.tp-sidebar-heading {
  margin: 18px 11px 4px;
  font-size: 0.8125rem; font-weight: 500; line-height: 1.5;
  color: var(--color-muted);
}
.tp-sidebar-search {
  display: flex; align-items: center; gap: 8px;
  height: 44px; margin: 0 0 14px; padding: 0 4px 0 13px;
  border-radius: var(--radius-full);
  background: var(--color-tertiary); color: var(--color-muted);
}
.tp-sidebar-search:focus-within { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-sidebar-search .svg-icon { width: 17px; height: 17px; flex-shrink: 0; }
.tp-sidebar-search-input {
  flex: 1; min-width: 0; height: 100%; padding: 0;
  border: 0; outline: 0; background: transparent; appearance: none;
  color: var(--color-foreground); font: inherit; font-size: var(--font-size-body);
}
.tp-sidebar-search-input::placeholder { color: var(--color-muted); opacity: 1; }
.tp-sidebar-search-input::-webkit-search-cancel-button { display: none; }
.tp-sidebar-search-clear {
  width: 44px; height: 44px; margin-left: -8px; flex-shrink: 0;
  display: grid; place-items: center;
  border: 0; border-radius: var(--radius-full); background: transparent; color: inherit; cursor: pointer;
}
.tp-sidebar-past-toggle {
  display: flex; align-items: center; gap: 6px; flex-shrink: 0;
  min-height: 44px; width: 100%; padding: 0 11px;
  border: 0; border-radius: var(--radius-lg); background: transparent; cursor: pointer;
  font: inherit; font-size: 0.8125rem; font-weight: 500; color: var(--color-muted);
}
.tp-sidebar-past-toggle .svg-icon { width: 12px; height: 12px; transition: transform 150ms; }
.tp-sidebar-past-toggle[aria-expanded="true"] .svg-icon { transform: rotate(90deg); }
.tp-sidebar-trips-empty { padding: 12px 11px; color: var(--color-muted); font-size: var(--font-size-footnote); }
.tp-sidebar-trips-loading { display: flex; flex-direction: column; gap: 10px; padding: 10px 11px; }
.tp-trip-skeleton {
  display: block; height: 12px; border-radius: var(--radius-full);
  background: var(--color-border);
}
.tp-trip-skeleton.is-a { width: 82%; }
.tp-trip-skeleton.is-b { width: 60%; }
.tp-trip-skeleton.is-c { width: 72%; }

.tp-sidebar-toggle {
  flex-shrink: 0; width: 44px; height: 44px; padding: 0;
  display: grid; place-items: center;
  border: 0; border-radius: var(--radius-full); cursor: pointer;
  background: transparent; color: var(--color-muted);
}
.tp-sidebar-toggle:hover { background: var(--color-hover); color: var(--color-foreground); }
`;

/** 本機日期 YYYY-MM-DD（與 start/endDate 同格式，可直接字串比較）。 */
function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 已歸檔不列入；結束日（缺則起始日）早於今天 = 過去；沒日期的視為即將出發。 */
export function groupSidebarTrips(trips: MyTrip[], query: string, today = todayLocal()) {
  const q = query.trim().toLowerCase();
  const shown = trips.filter((t) => t.archivedAt == null && (!q || `${t.name} ${t.title ?? ''}`.toLowerCase().includes(q)));
  const isPast = (t: MyTrip) => { const end = t.endDate ?? t.startDate; return !!end && end < today; };
  return { current: shown.filter((t) => !isPast(t)), past: shown.filter(isPast) };
}

/** 行程列右鍵選單的動作（和行程卡 ⋯ 同一個 TripCardMenu）；回 null＝這列不開選單。 */
export type SidebarTripMenu = (trip: MyTrip) => Omit<TripCardMenuProps, 'tripId' | 'contextTargetRef' | 'hideTrigger'> | null;

function SidebarTripRow({ trip, active, menu, to, onOpen }: { trip: MyTrip; active: boolean; menu: ReturnType<SidebarTripMenu>; to: string; onOpen: () => void }) {
  const ref = useRef<HTMLAnchorElement>(null);
  return (
    <>
      <Link
        ref={ref}
        to={to}
        className={clsx('tp-trip-item', active && 'is-active')}
        onClick={onOpen}
        aria-current={active ? 'page' : undefined}
        data-testid={`sidebar-trip-${trip.tripId}`}
      >
        <span>{trip.name}</span>
      </Link>
      {menu && <TripCardMenu tripId={trip.tripId} contextTargetRef={ref} hideTrigger {...menu} />}
    </>
  );
}

export interface DesktopSidebarProps {
  /** rev2：我的行程清單（undefined = 尚未 resolve → skeleton；[] = 無行程） */
  trips?: MyTrip[];
  tripsStatus?: MyTripsState['status'];
  /** 目前 active trip id（清單 highlight） */
  activeTripId?: string | null;
  /** 行程列的右鍵 / Shift+F10 / Delete 選單（#1695）；不傳＝純導覽列。 */
  tripMenu?: SidebarTripMenu;
}

export default function DesktopSidebar({ trips, tripsStatus, activeTripId, tripMenu }: DesktopSidebarProps) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [pastOpen, setPastOpen] = useState<boolean | null>(null);
  const { activeTripId: contextTripId, setActiveTrip } = useActiveTrip();
  const activeKey = sidebarActiveKey(pathname);

  useEffect(closeSidebarDrawer, [pathname, search]);

  const navLink = (item: NavItem) => {
    const active = item.key === activeKey;
    return (
      <Link
        key={item.key}
        to={item.href}
        className={clsx('tp-sidebar-nav-item', active && 'is-active')}
        aria-current={active ? 'page' : undefined}
        data-testid={`sidebar-nav-${item.key}`}
        onClick={(e) => {
          if (active && pathname === item.href) {
            // reselect（spec §1）：已在該 branch 根 → 捲頂、不重複導覽。
            e.preventDefault();
            scrollBranchToTop();
          } else if (!active) {
            // per-branch stack：切到別的 tab → 回它記住的完整位置，非 bare href。
            const destination = sidebarDestination(item, getRememberedBranchLocation(item.key), contextTripId);
            if (destination !== item.href) {
              e.preventDefault();
              navigate(destination);
            }
          }
        }}
      >
        <Icon name={active ? item.iconActive : item.icon} />
        <span>{item.label}</span>
      </Link>
    );
  };

  return (
    <>
      <style>{SCOPED_STYLES}</style>
      <div
        className="tp-sidebar"
        id="desktop-sidebar"
        data-testid="desktop-sidebar"
        onClick={(e) => { if ((e.target as Element).closest('a')) closeSidebarDrawer(); }}
      >
        <div className="tp-sidebar-scroll">
          <nav className="tp-sidebar-nav" aria-label="主要導覽">
            {SIDEBAR_NAV_ITEMS.map(navLink)}
          </nav>

          <h2 className="tp-sidebar-heading">行程</h2>
          <div className="tp-sidebar-search">
            <Icon name="search" />
            <input
              ref={searchRef}
              type="search" enterKeyHint="search" className="tp-sidebar-search-input" data-testid="sidebar-trips-filter"
              placeholder="搜尋行程" aria-label="搜尋行程"
              value={query} onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button" className="tp-sidebar-search-clear" aria-label="清除文字"
                onClick={() => { setQuery(''); searchRef.current?.focus(); }}
              >
                <Icon name="x-mark" />
              </button>
            )}
          </div>
          <nav className="tp-sidebar-trips" id="sidebar-trips" aria-label="行程清單" data-testid="sidebar-trips">
            {tripsStatus === 'error' && trips === undefined ? (
              <div className="tp-sidebar-trips-empty" role="alert">載入行程失敗，請稍後再試</div>
            ) : trips === undefined ? (
              <div className="tp-sidebar-trips-loading" role="status" aria-label="載入行程中">
                <span className="tp-trip-skeleton is-a" />
                <span className="tp-trip-skeleton is-b" />
                <span className="tp-trip-skeleton is-c" />
              </div>
            ) : (() => {
              const { current, past } = groupSidebarTrips(trips, query);
              const row = (t: MyTrip) => <SidebarTripRow key={t.tripId} trip={t} active={t.tripId === activeTripId} menu={tripMenu?.(t) ?? null} to={tripDestination(pathname, t.tripId)} onOpen={() => setActiveTrip(t.tripId)} />;
              const pastShown = (query.trim() !== '' && past.length > 0) || (pastOpen ?? past.some((t) => t.tripId === activeTripId)); // 過濾命中過去行程時自動展開
              return (
                <>
                  {current.length === 0 && past.length === 0 && <div className="tp-sidebar-trips-empty" data-testid="sidebar-trips-no-match">{query.trim() ? '找不到符合的行程' : '尚無行程'}</div>}
                  {current.map(row)}
                  {past.length > 0 && (
                    <>
                      <button
                        type="button" className="tp-sidebar-past-toggle"
                        aria-expanded={pastShown} data-testid="sidebar-trips-past-toggle"
                        onClick={() => setPastOpen(!pastShown)}
                      >
                        <Icon name="chevron-right" />
                        過去 · {past.length}
                      </button>
                      {pastShown && past.map(row)}
                    </>
                  )}
                </>
              );
            })()}
          </nav>
        </div>
        <SidebarToggle />
      </div>
    </>
  );
}
