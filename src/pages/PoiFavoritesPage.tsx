/**
 * PoiFavoritesPage — V2 「收藏」 primary nav (v2.21.0)
 *
 * mockup-driven hard gate 已於 2026-05-04 sign-off；現行規範以 DESIGN.md
 * 的收藏頁規範為準：
 *   - TitleBar title「收藏」（統一 nav label，ownership 由 hero eyebrow 補）
 *   - 8-state matrix: loading / empty-pool / filter-no-results / error / data /
 *                     optimistic-delete / bulk-action-busy / pagination
 *   - 篩選（#1921）：寬螢幕是標籤列，role="group" + aria-pressed (NOT tablist)；手機是標題列膠囊開的底部視窗
 *   - 清單（#1921）：每個寬度都一列一筆，操作在列尾「…」
 *   - batch flow delete-only (DUC1 sign-off)：從「…」的「選取」進入，標題列「全選 / 完成」、底部只有「移除」，
 *     ⚠ 使用者可見文案一律「移除」不用「刪除」（#1187）—— 收藏解除的是 poi_favorites 的
 *     關聯，底層 POI 仍在 universal pool。testid `favorites-delete-selected` 刻意不改名。
 *     每列「…」的「加入行程」為唯一 add-to-trip 入口
 *   - a11y: aria-pressed / aria-label per row checkbox / aria-live on optimistic
 *
 * 不含原 ExplorePage 的 search/region/heart toggle — 那些留在 /explore。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { typedApi, unwrap } from '../lib/api/typed';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCurrentUser } from '../hooks/useCurrentUser';
import Icon from '../components/shared/Icon';
import SearchField from '../components/shared/SearchField';
import FilterCondition from '../components/shared/FilterCondition';
import ToastContainer, { showToast } from '../components/shared/Toast';
import ConfirmModal from '../components/shared/ConfirmModal';
import { RailRowMenu, type RailMenuItem } from '../components/trip/RailRowMenu';
import { RAIL_MENU_STYLES } from '../components/trip/TimelineRail.styles';
import PageErrorState from '../components/shared/PageErrorState';
import EmptyState from '../components/shared/EmptyState';
import FavoritesFilterSheet from '../components/favorites/FavoritesFilterSheet';
import FormTitleBar from '../components/form/FormTitleBar';
import BrandHero from '../components/shared/BrandHero';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MQ_BELOW_WIDE } from '../lib/breakpoints';
import { deriveRegion, FAVORITE_SORTS, FAVORITE_TYPES, filterFavorites, sortFavorites, type FavoriteSort } from '../lib/favoriteList';
import AppShell from '../components/shell/AppShell';
import { useRegisterRefresh } from '../contexts/RefreshContext';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import AccountCircle from '../components/shell/AccountCircle';
import { POI_TYPE_LABELS, mapNominatimCategory } from '../lib/poiCategory';
import { deriveTypeMeta, poiTypeToTone } from '../lib/timelineUtils';

interface PoiFavoriteRow {
  id: number;
  poiId: number;
  poiName: string;
  poiAddress: string | null;
  poiType: string;
  /** v2.31.19: Google rating（pois.rating，1.0-5.0）。backend 已 SELECT。 */
  poiRating?: number | null;
  favoritedAt: string;
  note: string | null;
  usages?: Array<{
    tripId: string;
    tripName: string;
    dayNum: number | null;
    dayDate: string | null;
    entryId: number | null;
  }>;
}

type LoadStatus = 'loading' | 'data' | 'error';

const PAGE_SIZE = 24;
const PAGINATION_THRESHOLD = 200;

const SCOPED_STYLES = `
.favorites-shell { background: var(--color-background); height: 100%; overflow-y: auto; display: flex; flex-direction: column; }
.favorites-shell > * { flex-shrink: 0; }
.favorites-wrap {
  padding: 24px 24px 64px;
  width: 100%; max-width: 720px; margin: 0 auto; box-sizing: border-box;
  flex: 1 0 auto;
  display: flex; flex-direction: column; gap: 16px;
  color: var(--color-foreground);
}
/* #1445：手機底部讓出浮動 tab bar 的高度；原固定 32px 比 tab bar 佔位少，捲到底最後一張卡的「加入行程」被蓋住。 */
@media (max-width: 1023px) { .favorites-wrap { padding: 16px 16px max(32px, calc(var(--nav-overlay-h, 0px) + 16px)); gap: 12px; } }

.favorites-wrap > .tp-brand-hero { margin: 0; }

.favorites-region-row,
.favorites-type-row,
.favorites-chips {
  display: flex; flex-wrap: wrap; gap: 8px;
  align-items: center;
}
/* #1445 F10：兩排 chip 樣式相同，加列標籤分辨層級（aria-hidden：群組已有 aria-label，不重複朗讀）。 */
.favorites-row-label {
  flex: 0 0 auto;
  min-width: 2.5em;
  font-size: var(--font-size-caption);
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--color-muted);
}
.favorites-chip { position: relative; } /* #1445 F4：視覺 36px，點擊區 44px */
.favorites-chip[aria-pressed="true"] .favorites-chip-count { color: inherit; }
.favorites-chip-count {
  font-variant-numeric: tabular-nums;
  font-weight: 600; color: var(--color-muted); /* #1423：不用 opacity 稀釋 */
}

.favorites-section-title {
  margin: 4px 16px -8px;
  font-size: var(--font-size-footnote); font-weight: 600; line-height: 1.4;
  color: var(--color-accent-text);
}

.favorites-list { border-radius: var(--radius-grouped); background: var(--color-secondary); }
.favorites-card { position: relative; border-radius: var(--radius-grouped); }
.favorites-card + .favorites-card::before {
  content: ''; position: absolute; top: 0; left: 68px; right: 16px;
  height: 1px; background: var(--color-border);
}
.favorites-shell.is-selecting .favorites-card::before { left: 52px; }
.favorites-row {
  position: relative; box-sizing: border-box;
  display: flex; align-items: center; gap: 12px;
  min-height: 64px; padding: 10px 16px;
  border-radius: inherit;
}
div.favorites-row { padding-right: 62px; }
label.favorites-row { padding-right: 16px; cursor: pointer; }
.favorites-row-more { position: absolute; top: 50%; right: 8px; margin-top: -22px; }
.favorites-row:has(> input:focus-visible) { z-index: 1; outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
.favorites-card.is-deleting { opacity: 0.5; pointer-events: none; }
.favorites-row-icon {
  flex: none; display: grid; place-items: center;
  width: 40px; height: 40px; border-radius: var(--radius-md);
  background: var(--tone-bg); color: var(--tone-text);
}
.favorites-row-icon .svg-icon { width: 20px; height: 20px; }
.favorites-row-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.favorites-row-main > span { overflow-wrap: anywhere; }

.favorites-card .poi-name { font-size: var(--font-size-body); font-weight: 600; line-height: 1.35; color: var(--color-foreground); }
.favorites-card .poi-address, .favorites-card .poi-note, .favorites-card .poi-meta { font-size: var(--font-size-footnote); line-height: 1.4; color: var(--color-muted); }
.favorites-card .poi-address { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden; }
.favorites-card .poi-note { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.favorites-card .poi-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; }
.favorites-card .poi-category {
  padding: 1px 8px; border-radius: var(--radius-full);
  background: var(--tone-bg); color: var(--tone-text); font-weight: 600;
}
.favorites-card .poi-rating { color: var(--color-accent-text); font-weight: 600; }

.favorites-toolbar {
  position: sticky; bottom: calc(16px + env(safe-area-inset-bottom, 0px)); z-index: 5;
  align-self: center; margin-top: auto;
  display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 14px;
  max-width: 100%; box-sizing: border-box;
  padding: 8px 8px 8px 18px; border-radius: 30px;
  background: var(--color-secondary); box-shadow: var(--shadow-lg);
  font-size: var(--font-size-subheadline);
}
.favorites-shell.is-selecting .favorites-wrap { padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px)); }
.favorites-delete-list {
  max-height: min(30vh, 240px); overflow-y: auto;
  margin: 0; padding: 0 0 0 20px;
}
.favorites-delete-list li { padding: 3px 0; overflow-wrap: anywhere; }
.tp-confirm-modal:has(.favorites-delete-list) {
  max-height: calc(100dvh - 40px); overflow-y: auto;
}

.favorites-empty-cta {
  padding: 48px 24px;
  background: var(--color-secondary);
  border: 1px dashed var(--color-line-strong);
  border-radius: var(--radius-lg);
  text-align: center;
  display: flex; flex-direction: column; align-items: center; gap: 12px;
}
.favorites-empty-cta .empty-eyebrow {
  font-size: var(--font-size-eyebrow); font-weight: 700;
  letter-spacing: 0.22em; text-transform: uppercase;
  color: var(--color-muted);
}
.favorites-empty-cta .empty-title {
  margin: 0; font-size: var(--font-size-title3); font-weight: 800;
  color: var(--color-foreground);
}
.favorites-empty-cta .empty-message {
  margin: 0; color: var(--color-muted); font-size: var(--font-size-footnote);
}

.favorites-error {
  padding: 32px 24px; background: var(--color-secondary);
  border: 1px solid var(--color-border); border-radius: var(--radius-md);
  text-align: center;
  display: flex; flex-direction: column; align-items: center; gap: 12px;
}
.favorites-error-title { font-weight: 700; color: var(--color-foreground); }
.favorites-error-desc { color: var(--color-muted); font-size: var(--font-size-footnote); }

.favorites-skeleton-grid { display: flex; flex-direction: column; gap: 12px; }
.favorites-skeleton-card {
  height: 76px; border-radius: var(--radius-grouped);
  background: var(--color-tertiary);
  animation: tp-skel-pulse 1.4s ease-in-out infinite alternate;
}
@media (prefers-reduced-motion: reduce) {
  .favorites-skeleton-card { animation: none; }
}

.favorites-no-match {
  padding: 24px; background: var(--color-secondary);
  border: 1px dashed var(--color-border); border-radius: var(--radius-md);
  text-align: center; color: var(--color-muted); font-size: var(--font-size-footnote);
  display: flex; flex-direction: column; align-items: center; gap: 10px;
}

.favorites-pagination {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
}
.favorites-page-summary {
  display: flex; flex-direction: column; align-items: center;
  font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-muted);
  font-variant-numeric: tabular-nums;
}
`;

/** 收藏的一列：自己持有 ref 給右鍵 / 長按 / Shift+F10 / Delete（#1695）。選單沿用 RailRowMenu；多選時整列是勾選框。 */
function FavoriteCard({ row, selecting, isSelected, isDeleting, disabled, onToggle, onCardClick, onSelect, onRequestDelete }: {
  row: PoiFavoriteRow;
  selecting: boolean;
  isSelected: boolean;
  isDeleting: boolean;
  /** 有收藏正在移除，所有列先不能操作。 */
  disabled: boolean;
  onToggle: (id: number, range: boolean) => void;
  onCardClick: (e: MouseEvent<HTMLElement>, id: number) => void;
  /** 進入多選並勾好這一筆。 */
  onSelect: (id: number) => void;
  /** 對這張卡（已在選取中則對整組選取）開「移除收藏」確認。 */
  onRequestDelete: (id: number) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const category = mapNominatimCategory(row.poiType);
  const usageCount = Array.isArray(row.usages) ? row.usages.length : 0;
  const items: RailMenuItem[] = disabled ? [] : [
    { kind: 'item', label: '加入行程', icon: 'plus', testid: `favorites-menu-add-${row.id}`, onSelect: () => navigate(`/favorites/${row.id}/add-to-trip`) },
    ...(selecting ? [] : [{ kind: 'item' as const, label: '選取', icon: 'check-square', testid: `favorites-menu-select-${row.id}`, onSelect: () => onSelect(row.id) }]),
    { kind: 'sep' },
    { kind: 'item', label: '移除', icon: 'trash', danger: true, testid: `favorites-menu-remove-${row.id}`, onSelect: () => onRequestDelete(row.id) },
  ];
  const main = (
    <span className="favorites-row-main">
      <span className="poi-name">{row.poiName}</span>
      {row.poiAddress && <span className="poi-address">{row.poiAddress}</span>}
      <span className="poi-meta">
        <span className="poi-category">{POI_TYPE_LABELS[category] ?? '景點'}</span>
        {typeof row.poiRating === 'number' && <span className="poi-rating">★ {row.poiRating.toFixed(1)}</span>}
        {usageCount > 0 && <span data-testid={`favorites-usage-badge-${row.id}`}>用於 {usageCount} 個行程</span>}
        {isDeleting && <span>移除中…</span>}
      </span>
      {row.note && <span className="poi-note">{row.note}</span>}
    </span>
  );
  return (
    <article
      ref={ref}
      className={`favorites-card${isDeleting ? ' is-deleting' : ''}`}
      data-tone={poiTypeToTone(category)}
      data-testid={`favorites-card-${row.id}`}
      onClick={(e) => onCardClick(e, row.id)}
      onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); }}
      {...(isDeleting ? { 'aria-live': 'polite' } : {})}
    >
      {selecting ? (
        <label className="favorites-row">
          <input
            type="checkbox"
            className="tp-form-check"
            checked={isSelected}
            disabled={disabled}
            onChange={(e: ChangeEvent<HTMLInputElement>) => onToggle(row.id, (e.nativeEvent as globalThis.MouseEvent).shiftKey === true)}
            data-testid={`favorites-check-${row.id}`}
            aria-label={`選取 ${row.poiName} 收藏`}
          />
          <span className="tp-form-check-mark" aria-hidden="true"><Icon name="check" /></span>
          {main}
        </label>
      ) : (
        <div className="favorites-row">
          <span className="favorites-row-icon" aria-hidden="true"><Icon name={deriveTypeMeta({ poiType: category }).icon} /></span>
          {main}
        </div>
      )}
      {items.length > 0 && (
        <RailRowMenu
          menuId={`fav-menu-${row.id}`}
          label={row.poiName}
          items={items}
          testid={`favorites-more-${row.id}`}
          triggerClassName="tp-rail-menu-trigger favorites-row-more"
          contextTargetRef={ref}
          onDeleteKey={() => onRequestDelete(row.id)}
          hideTrigger={selecting}
        />
      )}
    </article>
  );
}

export default function PoiFavoritesPage() {
  useRequireAuth();
  const { user } = useCurrentUser();
  const navigate = useNavigate();
  const phone = useMediaQuery(MQ_BELOW_WIDE);

  const [favorites, setFavorites] = useState<PoiFavoriteRow[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);
  // ⇧-click 範圍選取的錨點：最近一次勾選／⌘-click 的卡片 id
  const anchorIdRef = useRef<number | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  /** 這次確認要刪的 id；與勾選狀態分開，單張刪除不動到使用者的多選。 */
  const [deleteIds, setDeleteIds] = useState<number[]>([]);
  const [deleteFailureCount, setDeleteFailureCount] = useState(0);
  const [searchFilter, setSearchFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState<FavoriteSort>('newest');
  const [page, setPage] = useState(1);
  const shellRef = useRef<HTMLDivElement>(null);

  const loadFavorites = useCallback(async () => {
    setStatus('loading');
    try {
      const rows = unwrap(await typedApi.get('/api/poi-favorites')) as unknown as PoiFavoriteRow[];
      setFavorites(rows);
      setStatus('data');
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[PoiFavoritesPage] load failed', err);
      setStatus('error');
    }
  }, []);

  useEffect(() => { void loadFavorites(); }, [loadFavorites]);

  // W14 下拉刷新：soft-refetch 不翻 loading skeleton（保留舊清單、當頁留原地），
  // 只在資料回來時換 rows；失敗往上拋 → AppShell PTR 顯示「更新失敗，請再下拉重試」。
  // 首載的 loading/error 態仍走 loadFavorites。
  const softRefetch = useCallback(async () => {
    const rows = unwrap(await typedApi.get('/api/poi-favorites')) as unknown as PoiFavoriteRow[];
    setFavorites(rows);
    setStatus('data');
  }, []);
  useRegisterRefresh(softRefetch);

  // Region 計數（含 "全部" = total）— 從 poiAddress derive（server 無 region field）
  const regionByRow = useMemo(
    () => new Map(favorites.map((row) => [row.id, deriveRegion(row.poiAddress)] as const)),
    [favorites],
  );

  const regionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    counts.set('all', favorites.length);
    for (const region of regionByRow.values()) {
      counts.set(region, (counts.get(region) ?? 0) + 1);
    }
    return counts;
  }, [regionByRow, favorites.length]);

  const regionOptions = useMemo(() => {
    const keys = Array.from(regionCounts.keys()).filter((k) => k !== 'all');
    keys.sort((a, b) => (regionCounts.get(b) ?? 0) - (regionCounts.get(a) ?? 0));
    return keys;
  }, [regionCounts]);

  const favoritesHero = (
    <BrandHero
      testId="favorites-hero"
      titleLevel={2}
      eyebrow={<span data-testid="favorites-eyebrow">我的收藏</span>}
      eyebrowIcon="heart"
      title={<span data-testid="favorites-count">{favorites.length} 個地點</span>}
      subtitle={regionOptions.slice(0, 3).map((r) => `${r} ${regionCounts.get(r) ?? 0}`).join(' · ') || undefined}
    />
  );

  const hasFavorites = status === 'data' && favorites.length > 0;
  const inSelection = selecting && hasFavorites;
  const activeFilters = [
    ...FAVORITE_TYPES.filter((o) => o.key !== 'all' && o.key === typeFilter).map((o) => ({ label: o.label, clear: () => setTypeFilter('all') })),
    ...(regionFilter === 'all' ? [] : [{ label: regionFilter, clear: () => setRegionFilter('all') }]),
  ];

  const filterLabel = activeFilters.length ? `篩選，已套用${activeFilters.map((f) => f.label).join('、')}` : '篩選';

  const filteredFavorites = useMemo(
    () => sortFavorites(filterFavorites(favorites, { query: searchFilter, type: typeFilter, region: regionFilter }), sort),
    [favorites, searchFilter, typeFilter, regionFilter, sort],
  );

  const usePagination = favorites.length >= PAGINATION_THRESHOLD;
  const totalPages = usePagination ? Math.max(1, Math.ceil(filteredFavorites.length / PAGE_SIZE)) : 1;
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const visibleFavorites = useMemo(
    () => (usePagination ? filteredFavorites.slice(pageStart, pageStart + PAGE_SIZE) : filteredFavorites),
    [filteredFavorites, usePagination, pageStart],
  );
  const selectedFavorites = favorites.filter((row) => selectedIds.has(row.id));
  const deleteRows = favorites.filter((row) => deleteIds.includes(row.id));
  const hiddenSelectedCount = selectedFavorites.length
    - visibleFavorites.filter((row) => selectedIds.has(row.id)).length;

  const allVisibleSelected = visibleFavorites.length > 0 && visibleFavorites.every((row) => selectedIds.has(row.id));

  // 切換 filter / search / 排序時重置 page
  useEffect(() => { setPage(1); }, [searchFilter, typeFilter, regionFilter, sort]);

  function goToPage(next: number) {
    setPage(next);
    if (shellRef.current) shellRef.current.scrollTop = 0;
  }

  function focusControl(testId: string) {
    shellRef.current?.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus({ preventScroll: true });
  }

  const wasInSelectionRef = useRef(false);
  useEffect(() => {
    if (wasInSelectionRef.current === inSelection) return;
    wasInSelectionRef.current = inSelection;
    const testId = !inSelection ? 'favorites-more-trigger'
      : anchorIdRef.current === null ? 'favorites-select-all' : `favorites-check-${anchorIdRef.current}`;
    focusControl(testId);
  }, [inSelection]);

  function openFilters() {
    focusControl('favorites-filter-titlebar');
    setFiltersOpen(true);
  }

  function toggleSelection(id: number) {
    anchorIdRef.current = id;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function clearSelection() { anchorIdRef.current = null; setSelectedIds(new Set()); }
  function endSelection() { clearSelection(); setSelecting(false); }
  function selectRange(id: number) {
    const ids = visibleFavorites.map((r) => r.id);
    const from = anchorIdRef.current === null ? -1 : ids.indexOf(anchorIdRef.current);
    const to = ids.indexOf(id);
    if (from < 0) anchorIdRef.current = id;
    const range = from < 0 ? [id] : ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    setSelectedIds((prev) => new Set([...prev, ...range]));
  }
  // 桌機 Finder 式多選：⌘／Ctrl-click 加減單張、⇧-click 從錨點選到該張（與 checkbox 共用 selectedIds）
  function handleCardClick(e: MouseEvent<HTMLElement>, id: number) {
    if (deletingSelected || (!e.metaKey && !e.ctrlKey && !e.shiftKey)) return;
    // 多選時整列是勾選框，自己的 onChange 已切一次；這裡再切會抵銷。
    if ((e.target as HTMLElement).closest('label, button')) return;
    setSelecting(true);
    if (e.shiftKey) selectRange(id);
    else toggleSelection(id);
  }
  function selectAllVisible() {
    setSelectedIds((prev) => new Set([...prev, ...visibleFavorites.map((r) => r.id)]));
  }
  function clearAllFilters() {
    setSearchFilter('');
    setTypeFilter('all');
    setRegionFilter('all');
  }

  /** 右鍵 / Delete：卡片在選取集合內就刪整批，否則只刪這一張、不動選取（Finder 慣例）。 */
  function requestDeleteOne(id: number) {
    if (deletingSelected) return;
    setDeleteIds(selectedIds.has(id) ? selectedFavorites.map((row) => row.id) : [id]);
    setDeleteFailureCount(0);
    setDeleteConfirmOpen(true);
  }
  function requestDeleteSelected() {
    if (selectedFavorites.length === 0 || deletingSelected) return;
    setDeleteIds(selectedFavorites.map((row) => row.id));
    setDeleteFailureCount(0);
    setDeleteConfirmOpen(true);
  }
  async function handleDeleteSelected() {
    const ids = deleteIds;
    if (ids.length === 0 || deletingSelected) return;
    setDeleteConfirmOpen(false);
    setDeletingSelected(true);
    try {
      const results = await Promise.all(
        ids.map((id) =>
          typedApi.delete('/api/poi-favorites/{id}', { path: { id: String(id) } })
            .then(() => ({ id, ok: true as const }))
            .catch((err: unknown) => ({ id, ok: false as const, err })),
        ),
      );
      const failed = results.filter((r) => !r.ok);
      const succeeded = new Set(results.filter((r) => r.ok).map((r) => r.id));
      setFavorites((prev) => prev.filter((row) => !succeeded.has(row.id)));
      const stillSelected = [...selectedIds].filter((x) => !succeeded.has(x));
      setSelectedIds(new Set(stillSelected));
      if (selectedIds.size > 0 && stillSelected.length === 0) endSelection();
      setDeleteIds(failed.map((r) => r.id));
      if (failed.length === 0) {
        showToast(`已移除 ${ids.length} 個收藏`, 'success', 2400);
      } else {
        setDeleteFailureCount(failed.length);
        setDeleteConfirmOpen(true);
      }
    } finally {
      setDeletingSelected(false);
    }
  }

  const main = (
    <div ref={shellRef} className={`favorites-shell${inSelection ? ' is-selecting' : ''}`}>
      <style>{SCOPED_STYLES}</style>
      <style>{RAIL_MENU_STYLES}</style>
      {inSelection ? (
        <FormTitleBar
          title="選取收藏"
          headingLevel="h1"
          leading={{ kind: 'text', label: allVisibleSelected ? '取消全選' : '全選', onPress: allVisibleSelected ? clearSelection : selectAllVisible, disabled: deletingSelected || visibleFavorites.length === 0, testId: 'favorites-select-all' }}
          action={phone ? { icon: 'filter-lines', label: filterLabel, onPress: openFilters, disabled: deletingSelected, testId: 'favorites-filter-titlebar' } : undefined}
          confirm={{ label: '完成', onPress: endSelection, disabled: deletingSelected, testId: 'favorites-select-done' }}
        />
      ) : (
        <TitleBar
          title="收藏"
          rootTab
          account={<AccountCircle />}
          actions={
            <>
              <button
                type="button"
                className="tp-titlebar-action"
                onClick={() => navigate('/explore', { state: { fromFavorites: true } })}
                aria-label="新增收藏"
                title="新增收藏"
                data-testid="favorites-explore-titlebar"
              >
                <Icon name="plus" />
                <span className="tp-titlebar-action-label">新增收藏</span>
              </button>
              {phone && (
                <button
                  type="button"
                  className={`tp-titlebar-action${activeFilters.length ? ' is-active' : ''}`}
                  onClick={openFilters}
                  disabled={!hasFavorites}
                  aria-haspopup="dialog"
                  aria-label={filterLabel}
                  title="篩選"
                  data-testid="favorites-filter-titlebar"
                >
                  <Icon name="filter-lines" />
                  <span className="tp-titlebar-action-label">篩選</span>
                </button>
              )}
              <RailRowMenu
                menuId="favorites-more-menu"
                label="收藏清單"
                triggerClassName="tp-titlebar-action tp-titlebar-action--icon-only"
                testid="favorites-more-trigger"
                items={[
                  ...FAVORITE_SORTS.map(({ value, label }) => ({ kind: 'radio' as const, label, checked: sort === value, testid: `favorites-sort-${value}`, onSelect: () => setSort(value) })),
                  { kind: 'sep' },
                  { kind: 'item', label: '選取', icon: 'check-square', disabled: !hasFavorites || deletingSelected, testid: 'favorites-select-trigger', onSelect: () => { clearSelection(); setSelecting(true); } },
                ]}
              />
            </>
          }
        />
      )}
      <div className="favorites-wrap" data-testid="favorites-page">
        <ToastContainer />

        {status === 'loading' && (
          <div
            className="favorites-skeleton-grid"
            data-testid="favorites-loading"
            aria-busy="true"
            aria-live="polite"
          >
            <div className="favorites-skeleton-card" />
            <div className="favorites-skeleton-card" />
            <div className="favorites-skeleton-card" />
          </div>
        )}

        {status === 'error' && (
          <PageErrorState
            title="載入收藏失敗"
            message="資料暫時無法取得。你的內容仍在伺服器上。"
            onRetry={() => void loadFavorites()}
            className="favorites-error"
            testId="favorites-error"
            retryTestId="favorites-error-retry"
          />
        )}

        {status === 'data' && favorites.length === 0 && favoritesHero}

        {status === 'data' && favorites.length === 0 && (
          <EmptyState
            eyebrow="我的收藏"
            title="還沒有收藏"
            message="在「探索」找景點，點愛心圖示收藏，下次行程就能直接從這裡加入。"
            ctaLabel="去探索找景點"
            onCta={() => navigate('/explore', { state: { fromFavorites: true } })}
            className="favorites-empty-cta"
            testId="favorites-empty"
            ctaTestId="favorites-empty-explore"
          />
        )}

        {status === 'data' && favorites.length > 0 && (
          <>
            <SearchField
              label="搜尋收藏"
              value={searchFilter}
              onChange={setSearchFilter}
              shortcut
              data-testid="favorites-search-input"
            />

            {!inSelection && favoritesHero}

            {!phone && <div
              className="favorites-type-row"
              role="group"
              aria-label="景點類型篩選"
              data-testid="favorites-type-row"
            >
              <span className="favorites-row-label" aria-hidden="true">類型</span>
              {FAVORITE_TYPES.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="favorites-chip tp-btn tp-btn-inline"
                  aria-pressed={typeFilter === opt.key}
                  onClick={() => setTypeFilter(opt.key)}
                  data-testid={`favorites-type-${opt.key}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>}

            {/* v2.31.32: 只有 1 region group 時「全部 N / {region} N」count 完全等價，
                UI 多餘。≥2 group 才顯 row（有實際 filter 意義）。 */}
            {!phone && regionOptions.length >= 2 && (
              <div
                className="favorites-region-row"
                role="group"
                aria-label="地區篩選"
                data-testid="favorites-region-row"
              >
                <span className="favorites-row-label" aria-hidden="true">地區</span>
                <button
                  type="button"
                  className="favorites-chip tp-btn tp-btn-inline"
                  aria-pressed={regionFilter === 'all'}
                  onClick={() => setRegionFilter('all')}
                  data-testid="favorites-region-all"
                >
                  全部 <span className="favorites-chip-count">{regionCounts.get('all') ?? 0}</span>
                </button>
                {regionOptions.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="favorites-chip tp-btn tp-btn-inline"
                    aria-pressed={regionFilter === r}
                    onClick={() => setRegionFilter(r)}
                    data-testid={`favorites-region-${r}`}
                  >
                    {r} <span className="favorites-chip-count">{regionCounts.get(r) ?? 0}</span>
                  </button>
                ))}
              </div>
            )}

            {activeFilters.length > 0 && (
              <div className="tp-filter-conditions" role="group" aria-label="套用中的篩選" data-testid="favorites-filter-summary">
                {activeFilters.map((f) => <FilterCondition key={f.label} label={f.label} onClear={f.clear} />)}
              </div>
            )}

            {filteredFavorites.length === 0 ? (
              <div className="favorites-no-match" data-testid="favorites-no-match">
                <span>目前的篩選沒有符合的收藏</span>
                <button
                  type="button"
                  className="favorites-no-match-clear tp-btn"
                  onClick={clearAllFilters}
                  data-testid="favorites-clear-filters"
                >
                  清除篩選
                </button>
              </div>
            ) : (
              <>
                <h2 className="favorites-section-title" aria-live="polite" data-testid="favorites-section-header">
                  {searchFilter.trim() ? '搜尋結果' : FAVORITE_SORTS.find((o) => o.value === sort)?.label} · {filteredFavorites.length} 個地點
                </h2>
                <div className="favorites-list">
                  {visibleFavorites.map((row) => (
                    <FavoriteCard
                      key={row.id}
                      row={row}
                      selecting={inSelection}
                      isSelected={selectedIds.has(row.id)}
                      isDeleting={deletingSelected && deleteIds.includes(row.id)}
                      disabled={deletingSelected}
                      onToggle={(id, range) => (range ? selectRange(id) : toggleSelection(id))}
                      onCardClick={handleCardClick}
                      onSelect={(id) => { setSelecting(true); toggleSelection(id); }}
                      onRequestDelete={requestDeleteOne}
                    />
                  ))}
                </div>

                {usePagination && (
                  <nav
                    className="favorites-pagination"
                    aria-label="分頁"
                    data-testid="favorites-pagination"
                  >
                    <button
                      type="button"
                      className="tp-btn tp-btn-circle"
                      disabled={currentPage === 1}
                      onClick={() => goToPage(currentPage - 1)}
                      aria-label="上一頁"
                      title="上一頁"
                    >
                      <Icon name="chevron-left" />
                    </button>
                    <span className="favorites-page-summary" aria-live="polite" data-testid="favorites-page-summary">
                      <span>{pageStart + 1}-{pageStart + visibleFavorites.length} / {filteredFavorites.length}</span>
                      <span>第 {currentPage} / {totalPages} 頁</span>
                    </span>
                    <button
                      type="button"
                      className="tp-btn tp-btn-circle"
                      disabled={currentPage === totalPages}
                      onClick={() => goToPage(currentPage + 1)}
                      aria-label="下一頁"
                      title="下一頁"
                    >
                      <Icon name="chevron-right" />
                    </button>
                  </nav>
                )}
              </>
            )}

            {inSelection && (
              <div
                className="favorites-toolbar"
                role="region"
                aria-label="批次操作"
                data-testid="favorites-toolbar"
              >
                <span aria-live="polite">{deletingSelected ? `移除中 ${deleteIds.length} 筆…` : `已選 ${selectedFavorites.length} 個${hiddenSelectedCount > 0 ? `（含目前未顯示的 ${hiddenSelectedCount} 個）` : ''}`}</span>
                <button
                  type="button"
                  className="tp-btn tp-btn-destructive"
                  onClick={requestDeleteSelected}
                  disabled={deletingSelected || selectedFavorites.length === 0}
                  data-testid="favorites-delete-selected"
                >
                  <Icon name="trash" />
                  {deletingSelected ? '移除中…' : '移除'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {phone && filtersOpen && (
        <FavoritesFilterSheet
          value={{ type: typeFilter, region: regionFilter }}
          regions={regionOptions}
          regionCounts={regionCounts}
          onApply={({ type, region }) => { setTypeFilter(type); setRegionFilter(region); setFiltersOpen(false); }}
          onClose={() => setFiltersOpen(false)}
        />
      )}
      <ConfirmModal
        open={deleteConfirmOpen}
        title={deleteFailureCount ? `${deleteFailureCount} 個收藏移除失敗` : `確定移除 ${deleteRows.length} 筆收藏？`}
        message={deleteFailureCount
          ? `以下 ${deleteRows.length} 個收藏尚未移除，請重試。已成功的項目不會重送。`
          : `即將移除 ${deleteRows.length} 筆收藏（下列景點）。景點本身不會被刪除，之後仍可從搜尋或探索再次收藏；但這次移除無法復原。`}
        confirmLabel={deleteFailureCount ? '重試移除' : '移除'}
        busy={deletingSelected}
        onConfirm={handleDeleteSelected}
        onCancel={() => { setDeleteConfirmOpen(false); setDeleteFailureCount(0); }}
      >
        <ol className="favorites-delete-list" aria-label="將移除的收藏">
          {deleteRows.map((row) => <li key={row.id}>{row.poiName}</li>)}
        </ol>
      </ConfirmModal>
    </div>
  );

  return (
    <AppShell
      sidebar={<DesktopSidebarConnected />}
      main={main}
      bottomNav={inSelection ? undefined : <GlobalBottomNav authed={user !== null} />}
    />
  );
}
