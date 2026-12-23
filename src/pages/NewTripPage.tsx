/**
 * NewTripPage — 新增行程的全頁 form (取代 NewTripModal)。
 *
 * Route: `/trips/new`
 * 對應 DESIGN.md「Trip Form Pages」規範 (2026-05-03)：
 *   AppShell + sticky TitleBar(返回 + 標題 + 建立 action) + content + bottom sticky
 *   actions row。修改邏輯沿用原 NewTripModal v2.19.0。
 *
 * Layout:
 *   AppShell
 *     sidebar: DesktopSidebarConnected (行程 active)
 *     main:
 *       TitleBar(新增行程)  ← back / 「建立」 action button
 *       content: form (含目的地 sortable + popular/recent dest chips +
 *                date mode segment + flex stepper + month carousel +
 *                day quota stepper + preferences textarea)
 *       bottom: sticky actions row(summary + 取消 + 建立)
 *     bottomNav: GlobalBottomNav (行程 active)
 *
 * 進入路徑:
 *   - DesktopSidebar「+ 新增行程」 → useNewTrip().openModal() → navigate('/trips/new')
 *   - TripsListPage 空狀態 hero CTA → 同上
 *   - TripsListPage 卡片列表「+ 新增」dashed card → 同上
 *
 * 跟舊 NewTripModal 差別:
 *   - 拿掉 portal / backdrop / close X button / ESC handler / cleanup-on-close effect
 *   - 從 props 收 ownerEmail 改成 useCurrentUser
 *   - 從 props 收 onClose/onCreated 改成 useNavigate + dispatch tp-trip-created
 *   - 取消走 useNavigateBack(routes.trips()) explicit URL，建立後 navigate(`/trips?selected=:id`)
 *   - 「建立」 primary action 在 TitleBar 右側（桌機與手機都顯示文字，#1559）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useNavigateBack } from '../hooks/useNavigateBack';
import { routes } from '../lib/routes';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import { ErrorCode } from '../types/api';
import { EVENT } from '../lib/events';
import { lsGet, lsSet } from '../lib/localStorage';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import TitleBarPrimaryAction from '../components/shell/TitleBarPrimaryAction';
import { FormErrorBanner, FormSummaryBar } from '../components/shell/FormHeaderExtras';
import ConfirmModal from '../components/shared/ConfirmModal';
import Icon from '../components/shared/Icon';
import ToastContainer, { showToast } from '../components/shared/Toast';
import { TripDatePicker } from '../components/TripDatePicker';
import { TP_DRAG_ACCESSIBILITY } from '../lib/drag-announcements';
import { TRIP_FORM_STYLES } from '../components/trip/_tripFormStyles';
import TripCountryField from '../components/trip/TripCountryField';
import TripCurrencyField from '../components/trip/TripCurrencyField';
import { useCurrencies } from '../hooks/useCurrencies';
import { readCachedCurrencies } from '../lib/expense/currencyCatalog';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { suggestTravelCurrencies } from '../lib/splitCore';
import { DEFAULT_HOME_CURRENCY, initialSettingsPatch, type CurrencyDraft } from '../lib/tripCurrencies';
import { NO_COUNTRY_CHOICES, addCountry, commonCountries, destinationCountriesToSave, isTripCountry, removeCountry, resolveTripCountries } from '../lib/tripCountries';
import { usePoiSearch } from '../hooks/usePoiSearch';
import { handleSearchOptionKeys } from '../lib/searchOptionKeys';
import type { PoiSearchResult } from '../types/poi';

const POPULAR_DESTINATIONS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'okinawa', label: '沖繩' },
  { key: 'tokyo', label: '東京' },
  { key: 'kyoto', label: '京都' },
  { key: 'seoul', label: '首爾' },
  { key: 'bangkok', label: '曼谷' },
  { key: 'taipei', label: '台北' },
];

const LS_KEY_RECENT_DESTS = 'tripline:newtrip:recent-dests';
const RECENT_DESTS_MAX = 5;

function loadRecentDests(): string[] {
  const raw = lsGet<string[]>(LS_KEY_RECENT_DESTS);
  if (!Array.isArray(raw)) return [];
  return raw.filter((s) => typeof s === 'string').slice(0, RECENT_DESTS_MAX);
}

function pushRecentDest(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return;
  const cur = loadRecentDests();
  const next = [trimmed, ...cur.filter((d) => d !== trimmed)].slice(0, RECENT_DESTS_MAX);
  lsSet(LS_KEY_RECENT_DESTS, next);
}

/**
 * SCOPED_STYLES for NewTripPage-specific rules:
 *   - .tp-new-page-shell — page background + scroll
 *   - .tp-new-page-form — content max-width form container
 *   - .tp-form-summary — 標題列下方 sticky 摘要列
 *   - All other form-row / dest-row / segment / btn styles 走 _tripFormStyles.ts
 *     共用 (.tp-new-* prefix 仍 work — comma-selector 含)
 *   - NewTripPage-only: flex-stepper / month carousel / quota / chip-groups
 */
const SCOPED_STYLES = `
.tp-new-page-shell {
  min-height: 100%;
  background: var(--color-secondary);
  height: 100%;
  overflow-y: auto;
}
.tp-new-page-form {
  max-width: 720px;
  margin: 0 auto;
  padding: 24px 16px 120px;
  display: flex; flex-direction: column;
}
@media (min-width: 768px) {
  .tp-new-page-form { padding: 32px 24px 120px; }
}
/* §10.4（owner 2026-07-19）：桌機用滿橫向空間 — 加寬表單容器（線性表單不宜全 bleed，
 * 過寬欄位反難讀；880px 讓桌機更飽滿、欄位仍在舒適行長內）。目的地/日期已用 2-col
 * .tp-new-form-grid 分欄。mockup 的右側 live-preview 面板為後續可選增強。 */
@media (min-width: 1024px) {
  .tp-new-page-form { max-width: 880px; }
}

.tp-new-page-sub {
  color: var(--color-muted);
  font-size: var(--font-size-callout);
  margin: 0 0 20px;
  line-height: 1.5;
}

.tp-new-form-row-spaced { margin-top: 16px; }
.tp-new-dest-wrap { position: relative; }
.tp-new-dest-wrap input { font-weight: 600; }

.tp-new-dest-rows { margin-bottom: 10px; }

.tp-new-dest-name .tp-new-dest-region {
  margin-left: 6px;
  color: var(--color-muted);
  font-weight: 500;
}
.tp-new-dest-helper {
  margin: 0 0 10px;
  font-size: var(--font-size-caption2);
  color: var(--color-muted);
}

/* day quota stepper — multi-dest 分配天數 */
.tp-new-quota {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-secondary);
  display: flex; flex-direction: column; gap: 10px;
}
.tp-new-quota-header {
  display: flex; justify-content: space-between; align-items: baseline;
  font-size: var(--font-size-footnote);
}
.tp-new-quota-title { font-weight: 700; color: var(--color-foreground); }
.tp-new-quota-sum { color: var(--color-muted); font-variant-numeric: tabular-nums; }
.tp-new-quota-sum.is-mismatch { color: var(--color-priority-high-dot); font-weight: 700; }
.tp-new-quota-rows {
  display: flex; flex-direction: column; gap: 6px;
}
.tp-new-quota-row {
  display: grid; grid-template-columns: 24px 1fr auto; align-items: center;
  gap: 10px; padding: 6px 0;
  font-size: var(--font-size-footnote);
}
.tp-new-quota-num {
  width: 24px; height: 24px; border-radius: 50%;
  background: var(--color-accent-fill); color: var(--color-accent-foreground);
  display: grid; place-items: center;
  font-weight: 700; font-size: var(--font-size-caption2);
}
.tp-new-quota-name { font-weight: 600; color: var(--color-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tp-new-quota-stepper { display: inline-flex; align-items: center; gap: 6px; }
.tp-new-quota-step-btn {
  width: 28px; height: 28px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  border-radius: var(--radius-md);
  font: inherit; font-weight: 700;
  cursor: pointer;
}
.tp-new-quota-step-btn:hover { border-color: var(--color-accent); color: var(--color-accent); }
.tp-new-quota-step-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.tp-new-quota-value {
  min-width: 32px; text-align: center;
  font-weight: 700; font-variant-numeric: tabular-nums;
}

/* 「熱門 / 最近」 chip groups */
.tp-new-dest-chip-group {
  display: flex; flex-direction: column; gap: 6px;
  margin-bottom: 12px;
}
.tp-new-dest-chip-group-label {
  font-size: var(--font-size-caption2);
  color: var(--color-muted);
  font-weight: 600;
  letter-spacing: 0.04em;
}
.tp-new-dest-chip-group-list {
  display: flex; flex-wrap: wrap; gap: 6px;
}
.tp-new-dest-chip-quick {
  border: 1px solid var(--color-border);
  background: var(--color-background);
  padding: 6px 12px;
  border-radius: var(--radius-full);
  font: inherit; font-size: var(--font-size-footnote);
  color: var(--color-foreground); cursor: pointer;
  min-height: var(--spacing-tap-min);
}
.tp-new-dest-chip-quick:hover {
  background: var(--color-accent-subtle);
  color: var(--color-accent-deep);
  border-color: var(--color-accent);
}

.tp-new-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.tp-new-modal-error {
  color: var(--color-destructive);
  font-size: var(--font-size-footnote);
  margin: 4px 0 0;
}

/* Numeric stepper (flexible mode) */
.tp-new-flex-stepper {
  display: flex; align-items: center; justify-content: center; gap: 16px;
  padding: 12px;
  background: var(--color-secondary); border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}
.tp-new-flex-step {
  width: 44px; height: 44px;
  border-radius: var(--radius-full);
  border: 1.5px solid var(--color-border);
  background: var(--color-background);
  cursor: pointer;
  display: grid; place-items: center;
  font-size: var(--font-size-title2); color: var(--color-foreground);
}
.tp-new-flex-step:hover:not(:disabled) {
  background: var(--color-accent-subtle);
  border-color: var(--color-accent);
  color: var(--color-accent-deep);
}
.tp-new-flex-step:disabled { opacity: 0.4; cursor: not-allowed; }
.tp-new-flex-num {
  font-size: var(--font-size-large-title, 2.125rem); font-weight: 800;
  color: var(--color-foreground); min-width: 64px; text-align: center;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.tp-new-flex-unit { font-size: var(--font-size-callout); color: var(--color-muted); }

/* Month carousel */
.tp-new-flex-month-label {
  font-size: var(--font-size-footnote); color: var(--color-muted);
  margin: 12px 0 6px; font-weight: 600;
}
.tp-new-flex-months {
  display: flex; gap: 8px; overflow-x: auto;
  padding-bottom: 4px;
  scrollbar-width: thin;
  -webkit-mask-image: linear-gradient(to right, black calc(100% - 28px), transparent 100%);
  mask-image: linear-gradient(to right, black calc(100% - 28px), transparent 100%);
}
.tp-new-flex-months::-webkit-scrollbar { height: 4px; }
.tp-new-flex-months::-webkit-scrollbar-thumb { background: var(--color-line-strong); border-radius: var(--radius-full); }
.tp-new-flex-month {
  flex: 0 0 auto; min-width: 80px;
  font: inherit;
  background: var(--color-secondary);
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 10px 8px;
  text-align: center;
  cursor: pointer;
  min-height: var(--spacing-tap-min, 44px);
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  color: var(--color-foreground);
}
.tp-new-flex-month:hover:not(.is-active) {
  border-color: var(--color-accent-bg);
  background: var(--color-accent-subtle);
}
.tp-new-flex-month.is-active {
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground, #fff);
  border-color: var(--color-accent-fill);
}
.tp-new-flex-month .m { font-size: var(--font-size-callout); font-weight: 700; }
.tp-new-flex-month .y { font-size: var(--font-size-caption); opacity: 0.75; }
`;

const MONTHS_AHEAD = 6;
const DEFAULT_FLEX_DAYS = 5;
const MIN_FLEX_DAYS = 1;
const MAX_FLEX_DAYS = 30;

interface MonthChoice {
  key: string;
  label: string;
  year: number;
  month: number;
}

function buildMonthChoices(now: Date): MonthChoice[] {
  const out: MonthChoice[] = [];
  for (let i = 0; i < MONTHS_AHEAD; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    out.push({
      key: `${year}-${String(month + 1).padStart(2, '0')}`,
      label: `${month + 1} 月`,
      year,
      month,
    });
  }
  return out;
}

function flexDatesFromMonth(monthKey: string, days: number): { start: string; end: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const start = new Date(Date.UTC(y!, m! - 1, 1));
  const end = new Date(Date.UTC(y!, m! - 1, 1));
  end.setUTCDate(end.getUTCDate() + (days - 1));
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { start: fmt(start), end: fmt(end) };
}

interface SortableDestinationRowProps {
  poi: PoiSearchResult;
  index: number;
  onRemove: (placeId: string) => void;
}

function SortableDestinationRow({ poi, index, onRemove }: SortableDestinationRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: poi.place_id,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`tp-new-dest-row ${isDragging ? 'is-dragging' : ''}`}
      data-testid={`new-trip-destination-row-${poi.place_id}`}
    >
      <button
        type="button"
        className="tp-new-dest-grip"
        aria-label={`拖移目的地：${poi.name}`}
        {...attributes}
        {...listeners}
      >
        <Icon name="arrows-vertical" />
      </button>
      <span className="tp-new-dest-num" aria-hidden="true">{index + 1}</span>
      <span className="tp-new-dest-name">
        {poi.name}
        {poi.country && <span className="tp-new-dest-region">{poi.country}</span>}
      </span>
      <button
        type="button"
        className="tp-new-dest-remove"
        onClick={() => onRemove(poi.place_id)}
        aria-label={`移除目的地：${poi.name}`}
      >
        <Icon name="x-mark" />
      </button>
    </div>
  );
}

interface SortableDestinationListProps {
  pois: PoiSearchResult[];
  onReorder: (fromIdx: number, toIdx: number) => void;
  onRemove: (placeId: string) => void;
}

function SortableDestinationList({ pois, onReorder, onRemove }: SortableDestinationListProps) {
  function handleDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const fromIdx = pois.findIndex((p) => p.place_id === e.active.id);
    const toIdx = pois.findIndex((p) => p.place_id === e.over!.id);
    if (fromIdx < 0 || toIdx < 0) return;
    onReorder(fromIdx, toIdx);
  }
  return (
    <DndContext
      collisionDetection={closestCenter}
      accessibility={TP_DRAG_ACCESSIBILITY}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={pois.map((p) => p.place_id)} strategy={verticalListSortingStrategy}>
        <div className="tp-new-dest-rows" data-testid="new-trip-destination-rows">
          {pois.map((p, i) => (
            <SortableDestinationRow key={p.place_id} poi={p} index={i} onRemove={onRemove} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

type DateMode = 'select' | 'flexible';

export default function NewTripPage() {
  const auth = useRequireAuth();
  const { user } = useCurrentUser();
  const navigate = useNavigate();
  const handleBack = useNavigateBack(routes.trips());

  // Destination uses POI autocomplete. User can select multiple POIs.
  const [destQuery, setDestQuery] = useState('');
  const [selectedPois, setSelectedPois] = useState<PoiSearchResult[]>([]);
  const { state: poiSearch, retry: retryPoiSearch } = usePoiSearch({
    query: destQuery,
    limit: 10,
  });

  const [dateMode, setDateMode] = useState<DateMode>('select');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [preferences, setPreferences] = useState('');
  const [flexDays, setFlexDays] = useState(DEFAULT_FLEX_DAYS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentDests, setRecentDests] = useState<string[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const destInputRef = useRef<HTMLInputElement>(null);

  const [destDays, setDestDays] = useState<Record<string, number>>({});
  // v2.31.36 (migration 0068): selfDrive* state removed — dead columns dropped。

  // monthChoices 一次計算 — page mount 時。
  const monthChoices = useMemo(() => buildMonthChoices(new Date()), []);
  const [flexMonth, setFlexMonth] = useState<string>(() => monthChoices[0]?.key ?? '');

  // mount 時 load recent dests + reset flex month。
  useEffect(() => {
    setFlexMonth(monthChoices[0]?.key ?? '');
    setRecentDests(loadRecentDests());
  }, [monthChoices]);

  const totalTripDays = useMemo(() => {
    if (dateMode === 'flexible') return flexDays;
    if (!startDate || !endDate) return 0;
    const start = new Date(startDate + 'T00:00:00');
    const end = new Date(endDate + 'T00:00:00');
    const diff = Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
    return Number.isFinite(diff) && diff > 0 ? diff : 0;
  }, [dateMode, startDate, endDate, flexDays]);

  useEffect(() => {
    if (selectedPois.length < 2 || totalTripDays <= 0) {
      setDestDays({});
      return;
    }
    const perDest = Math.floor(totalTripDays / selectedPois.length);
    const remainder = totalTripDays - perDest * selectedPois.length;
    const next: Record<string, number> = {};
    selectedPois.forEach((p, i) => {
      next[p.place_id] = perDest + (i < remainder ? 1 : 0);
    });
    setDestDays(next);
  }, [selectedPois, totalTripDays]);

  const destDaysSum = useMemo(
    () => selectedPois.reduce((s, p) => s + (destDays[p.place_id] ?? 0), 0),
    [selectedPois, destDays],
  );

  function bumpDestDays(placeId: string, delta: number) {
    setDestDays((prev) => {
      const cur = prev[placeId] ?? 0;
      const next = Math.max(0, cur + delta);
      return { ...prev, [placeId]: next };
    });
  }

  function selectPoi(poi: PoiSearchResult) {
    setSelectedPois((prev) => (
      prev.some((p) => p.place_id === poi.place_id) ? prev : [...prev, poi]
    ));
    setDestQuery('');
    destInputRef.current?.focus();
    pushRecentDest(poi.name);
    setRecentDests(loadRecentDests());
  }

  function reorderSelectedPois(fromIdx: number, toIdx: number) {
    setSelectedPois((prev) => arrayMove(prev, fromIdx, toIdx));
  }
  function removeSelectedPoi(placeId: string) {
    setSelectedPois((prev) => prev.filter((p) => p.place_id !== placeId));
  }


  function adjustFlexDays(delta: number) {
    setFlexDays((d) => Math.min(MAX_FLEX_DAYS, Math.max(MIN_FLEX_DAYS, d + delta)));
  }

  const [countryChoices, setCountryChoices] = useState(NO_COUNTRY_CHOICES);
  const currencies = useCurrencies();
  const countryOptions = useMemo(() => commonCountries(currencies ?? readCachedCurrencies()), [currencies]);
  const destinationCountries = selectedPois.map((poi) => poi.country).filter((code) => isTripCountry(code, countryOptions)).map((code) => code.toUpperCase());
  const countries = resolveTripCountries([], destinationCountries, countryChoices);
  const online = useOnlineStatus();
  const [manualCurrencies, setManualCurrencies] = useState<CurrencyDraft | null>(null);
  const currencySuggestion = suggestTravelCurrencies(countries, currencies ?? [], null);
  const currencyDraft: CurrencyDraft = manualCurrencies ?? {
    homeCurrency: DEFAULT_HOME_CURRENCY,
    travelCurrencies: currencySuggestion.filter((c) => c !== DEFAULT_HOME_CURRENCY),
  };

  const datesValid = dateMode === 'flexible' ? !!flexMonth && flexDays >= MIN_FLEX_DAYS : !!startDate && !!endDate;
  const canSubmit = selectedPois.length > 0 && datesValid && !submitting;

  // G-H3 dirty 攔截：使用者填了東西又按取消/返回 → 先確認再捨棄（防丟輸入）。
  const [discardOpen, setDiscardOpen] = useState(false);
  const dirty =
    destQuery.trim() !== '' ||
    selectedPois.length > 0 ||
    startDate !== '' ||
    endDate !== '' ||
    preferences.trim() !== '' ||
    countryChoices.added.length > 0 ||
    manualCurrencies !== null;
  const handleBackGuarded = useCallback(() => {
    if (dirty) setDiscardOpen(true);
    else handleBack();
  }, [dirty, handleBack]);
  // beforeunload 補 tab-close / refresh（in-app 返回走本頁 discard modal）。
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || selectedPois.length === 0) return;
    setSubmitting(true);
    setError(null);
    const tripName = selectedPois.map((poi) => poi.name).join('、');
    const dates = dateMode === 'flexible'
      ? flexDatesFromMonth(flexMonth, flexDays)
      : { start: startDate, end: endDate };
    let combinedDescription = preferences.trim();
    if (selectedPois.length >= 2 && totalTripDays > 0 && destDaysSum === totalTripDays) {
      const allocation = selectedPois
        .map((p) => `${p.name} ${destDays[p.place_id] ?? 0} 天`)
        .join(' / ');
      const note = `目的地天數分配：${allocation}`;
      combinedDescription = combinedDescription ? `${combinedDescription}\n\n${note}` : note;
    }
    const destinationsPayload = selectedPois.map((poi) => ({
      name: poi.name,
      lat: poi.lat,
      lng: poi.lng,
      place_id: poi.place_id,
      day_quota: selectedPois.length >= 2 ? destDays[poi.place_id] ?? null : null,
      country: poi.country ?? null,
    }));
    try {
      const res = await typedApiRaw.post('/api/trips', {
        body: {
          name: tripName,
          startDate: dates.start,
          endDate: dates.end,
          countries: countries.length > 0 ? countries.join(',') : undefined,
          destination_countries: destinationCountriesToSave(countries, [], [], countryChoices).join(',') || undefined,
          description: combinedDescription || undefined,
          // published 不再由前端指定 —— 後端預設 0（不公開）。
          // 2026-07-21 之前這裡寫死 1，於是每個新建行程都立刻進 GET /api/trips
          // 的公開清單（未登入可讀）。使用者不會預期「建立」等於「發佈」。
          destinations: destinationsPayload,
          // v2.31.36 (migration 0068): self_drive_* + default_travel_mode removed — dead columns。
        },
      });
      if (!res.ok) {
        // 與 ImportTripButton 相同：顯示 api 的 detail（例如「行程數已達上限（1000）」），
        // 不是錯誤碼的籠統訊息；限流維持「操作太頻繁，請稍等」（#1783）
        const apiErr = ApiError.fromResult(res);
        throw new Error(apiErr.code === ErrorCode.SYS_RATE_LIMIT ? apiErr.message : apiErr.detail || '建立行程失敗，請稍後再試。');
      }
      const data = jsonData(res) as { tripId: string };
      if (currencies) {
        try {
          const saved = await typedApiRaw.patch('/api/trips/{id}/expense-settings', {
            path: { id: data.tripId },
            body: initialSettingsPatch(currencyDraft),
          });
          if (!saved.ok) throw new Error(String(saved.status));
        } catch {
          showToast('行程已建立，但幣別沒有存到。請到「編輯行程」再設定一次。', 'error', 6000);
        }
      }
      // 廣播 tp-trip-created event 讓 TripsListPage refresh list
      window.dispatchEvent(new CustomEvent(EVENT.tripCreated, { detail: { tripId: data.tripId } }));
      navigate(`/trips?selected=${encodeURIComponent(data.tripId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '建立行程失敗。');
      setSubmitting(false);
    }
  }

  if (!auth.user) return null;

  const destShown = selectedPois.map((poi) => poi.name).join('、');
  const summaryText = dateMode === 'flexible'
    ? destShown
      ? `${destShown} · ${flexDays} 天 · ${flexMonth ? monthChoices.find((m) => m.key === flexMonth)?.label : ''}`
      : '請先選擇目的地'
    : destShown
      ? `${destShown}${startDate && endDate ? ` · ${startDate} – ${endDate}` : ''}`
      : '請先選擇目的地';

  // #1559：主要動作「建立」放標題列右側（取代已退役的底部列）；摘要在標題列下方 sticky 摘要列，
  // 錯誤是標題列正下方的 role="alert" 橫幅，「建立」維持可點以便重試。
  return (
    <>
      <ToastContainer />
      <AppShell
        sidebar={<DesktopSidebarConnected />}
        main={
          <div className="tp-new-page-shell" data-testid="new-trip-page">
            <style>{TRIP_FORM_STYLES}</style>
            <style>{SCOPED_STYLES}</style>
            <TitleBar
              title="新增行程"
              back={handleBackGuarded}
              backLabel="前頁"
              backDisabled={submitting}
              actions={
                <TitleBarPrimaryAction
                  label="建立"
                  busyLabel="建立中⋯"
                  busy={submitting}
                  disabled={!canSubmit}
                  onClick={() => formRef.current?.requestSubmit()}
                  testId="new-trip-submit"
                />
              }
            />
            <FormSummaryBar><b>{summaryText}</b></FormSummaryBar>
            {error && <FormErrorBanner message={error} testId="new-trip-error" />}

            <form ref={formRef} id="new-trip-form" onSubmit={handleSubmit} className="tp-new-page-form">

              <div className="tp-new-form-row">
                <label htmlFor="new-trip-destination">目的地（可加多筆，拖拉排序）</label>
                <div className="tp-new-dest-wrap" onKeyDown={(event) => handleSearchOptionKeys(event, () => setDestQuery(''))}>
                  {selectedPois.length > 0 && (
                    <SortableDestinationList
                      pois={selectedPois}
                      onReorder={reorderSelectedPois}
                      onRemove={removeSelectedPoi}
                    />
                  )}
                  {selectedPois.length >= 2 && (
                    <p className="tp-new-dest-helper" data-testid="new-trip-destination-helper">
                      行程跨 {selectedPois.length} 個目的地 · 順序決定地圖 polyline 串接方向
                    </p>
                  )}
                  {selectedPois.length >= 2 && totalTripDays > 0 && (
                    <div className="tp-new-quota" data-testid="new-trip-quota">
                      <div className="tp-new-quota-header">
                        <span className="tp-new-quota-title">分配天數</span>
                        <span
                          className={`tp-new-quota-sum ${destDaysSum !== totalTripDays ? 'is-mismatch' : ''}`}
                          data-testid="new-trip-quota-sum"
                        >
                          已分配 {destDaysSum} / {totalTripDays} 天
                        </span>
                      </div>
                      <div className="tp-new-quota-rows">
                        {selectedPois.map((p, i) => (
                          <div key={p.place_id} className="tp-new-quota-row" data-testid={`new-trip-quota-row-${p.place_id}`}>
                            <span className="tp-new-quota-num" aria-hidden="true">{i + 1}</span>
                            <span className="tp-new-quota-name">{p.name}</span>
                            <div className="tp-new-quota-stepper">
                              <button
                                type="button"
                                className="tp-new-quota-step-btn"
                                onClick={() => bumpDestDays(p.place_id, -1)}
                                disabled={(destDays[p.place_id] ?? 0) <= 0}
                                aria-label={`${p.name} 減 1 天`}
                                data-testid={`new-trip-quota-minus-${p.place_id}`}
                              >
                                −
                              </button>
                              <span className="tp-new-quota-value" data-testid={`new-trip-quota-value-${p.place_id}`}>
                                {destDays[p.place_id] ?? 0}
                              </span>
                              <button
                                type="button"
                                className="tp-new-quota-step-btn"
                                onClick={() => bumpDestDays(p.place_id, +1)}
                                aria-label={`${p.name} 加 1 天`}
                                data-testid={`new-trip-quota-plus-${p.place_id}`}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <input
                    ref={destInputRef}
                    id="new-trip-destination"
                    type="text"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={poiSearch.status !== 'idle'}
                    aria-controls={poiSearch.status !== 'idle' ? 'new-trip-dest-dropdown' : undefined}
                    value={destQuery}
                    onChange={(e) => setDestQuery(e.target.value)}
                    placeholder={selectedPois.length > 0 ? '繼續搜尋下一個目的地⋯' : '搜尋景點、城市、地址⋯'}
                    required={selectedPois.length === 0}
                    autoFocus
                    autoComplete="off"
                    data-testid="new-trip-destination-input"
                  />
                  {poiSearch.status !== 'idle' && (
                    <div id="new-trip-dest-dropdown" className="tp-new-dest-dropdown" role={poiSearch.status === 'success' && poiSearch.results.length > 0 ? 'listbox' : undefined} data-testid="new-trip-dest-dropdown">
                      {poiSearch.status === 'loading' && <div className="tp-new-dest-status" role="status">搜尋中⋯</div>}
                      {poiSearch.status === 'error' && <div className="tp-new-dest-status" role="alert">
                        {poiSearch.error?.message ?? (poiSearch.error?.kind === 'http-error' ? '搜尋失敗，請稍後再試' : '網路連線失敗')}
                        <button type="button" className="tp-dest-retry" onClick={retryPoiSearch}>重試搜尋</button>
                      </div>}
                      {poiSearch.status === 'success' && poiSearch.results.length === 0 && (
                        <div className="tp-new-dest-status">沒找到結果，試試別的關鍵字</div>
                      )}
                      {poiSearch.status === 'success' && poiSearch.results.map((p) => (
                        <button
                          key={p.place_id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          className="tp-new-dest-result"
                          onClick={() => selectPoi(p)}
                          data-testid={`new-trip-dest-result-${p.place_id}`}
                        >
                          <span className="name">{p.name}</span>
                          <span className="addr">{p.address}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {destQuery.trim().length === 0 && (
                  <>
                    <div className="tp-new-dest-chip-group" data-testid="new-trip-popular-dests">
                      <div className="tp-new-dest-chip-group-label">熱門目的地</div>
                      <div className="tp-new-dest-chip-group-list">
                        {POPULAR_DESTINATIONS.map((d) => (
                          <button
                            key={d.key}
                            type="button"
                            className="tp-new-dest-chip-quick"
                            onClick={() => setDestQuery(d.label)}
                            data-testid={`new-trip-popular-dest-${d.key}`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {recentDests.length > 0 && (
                      <div className="tp-new-dest-chip-group" data-testid="new-trip-recent-dests">
                        <div className="tp-new-dest-chip-group-label">最近搜尋</div>
                        <div className="tp-new-dest-chip-group-list">
                          {recentDests.map((name) => (
                            <button
                              key={name}
                              type="button"
                              className="tp-new-dest-chip-quick"
                              onClick={() => setDestQuery(name)}
                              data-testid={`new-trip-recent-dest-${name}`}
                            >
                              {name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <TripCountryField
                options={countryOptions}
                rowClassName="tp-new-form-row"
                selected={countries}
                suggested={destinationCountries}
                hasDestinations={selectedPois.length > 0}
                onAdd={(code) => setCountryChoices((c) => addCountry(c, code))}
                onRemove={(code) => setCountryChoices((c) => removeCountry(c, code))}
              />

              {currencies && (
                <TripCurrencyField
                  rowClassName="tp-new-form-row"
                  currencies={currencies}
                  value={currencyDraft}
                  suggested={currencySuggestion}
                  onChange={setManualCurrencies}
                  disabled={!online}
                  notice={online ? null : '幣別設定需要連線，恢復連線後才能修改。'}
                />
              )}

              <div className="tp-new-form-row">
                <label>日期</label>
                <div
                  className="tp-new-segmented"
                  role="tablist"
                  aria-label="日期模式"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dateMode === 'select'}
                    className={dateMode === 'select' ? 'is-active' : ''}
                    onClick={() => setDateMode('select')}
                    data-testid="new-trip-date-mode-select"
                  >
                    固定日期
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dateMode === 'flexible'}
                    className={dateMode === 'flexible' ? 'is-active' : ''}
                    onClick={() => setDateMode('flexible')}
                    data-testid="new-trip-date-mode-flexible"
                  >
                    大概時間
                  </button>
                </div>
              </div>

              {dateMode === 'select' ? (
                <div className="tp-new-form-grid">
                  <div className="tp-new-form-row" data-testid="new-trip-start-input">
                    <label htmlFor="new-trip-start">出發</label>
                    <TripDatePicker
                      id="new-trip-start"
                      value={startDate}
                      onChange={setStartDate}
                      required
                      ariaLabel="出發日期"
                    />
                  </div>
                  <div className="tp-new-form-row" data-testid="new-trip-end-input">
                    <label htmlFor="new-trip-end">回程</label>
                    <TripDatePicker
                      id="new-trip-end"
                      value={endDate}
                      onChange={setEndDate}
                      min={startDate || undefined}
                      required
                      ariaLabel="回程日期"
                    />
                  </div>
                </div>
              ) : (
                <div data-testid="new-trip-flex-block">
                  <div className="tp-new-flex-stepper" data-testid="new-trip-flex-stepper">
                    <button
                      type="button"
                      className="tp-new-flex-step"
                      onClick={() => adjustFlexDays(-1)}
                      disabled={flexDays <= MIN_FLEX_DAYS}
                      aria-label="減少一天"
                      data-testid="new-trip-flex-day-minus"
                    >
                      −
                    </button>
                    <div className="tp-new-flex-num" data-testid="new-trip-flex-days">{flexDays}</div>
                    <span className="tp-new-flex-unit">天</span>
                    <button
                      type="button"
                      className="tp-new-flex-step"
                      onClick={() => adjustFlexDays(+1)}
                      disabled={flexDays >= MAX_FLEX_DAYS}
                      aria-label="增加一天"
                      data-testid="new-trip-flex-day-plus"
                    >
                      +
                    </button>
                  </div>

                  <div className="tp-new-flex-month-label">大概什麼時候出發？</div>
                  <div className="tp-new-flex-months" data-testid="new-trip-flex-months" role="radiogroup" aria-label="出發月份">
                    {monthChoices.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        role="radio"
                        aria-pressed={flexMonth === m.key}
                        aria-checked={flexMonth === m.key}
                        className={`tp-new-flex-month${flexMonth === m.key ? ' is-active' : ''}`}
                        onClick={() => setFlexMonth(m.key)}
                        data-testid={`new-trip-flex-month-${m.key}`}
                      >
                        <span className="m">{m.label}</span>
                        <span className="y">{m.year}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="tp-new-form-row tp-new-form-row-spaced">
                <label htmlFor="new-trip-preferences">想做什麼？（選填）</label>
                <textarea
                  id="new-trip-preferences"
                  value={preferences}
                  onChange={(e) => setPreferences(e.target.value)}
                  placeholder="想去溫泉、別太累、預算 5 萬 / 兩人..."
                  rows={3}
                  maxLength={2000}
                  data-testid="new-trip-preferences-input"
                />
              </div>

              {/* v2.23.8 self-drive section — 全可選；toggle 開啟才顯示 4 個欄位 */}
              {/* v2.31.36 (migration 0068): self-drive form removed — dead columns dropped。
                  UI 收集但 backend 沒讀取使用。日後若要重啟，先實作 segment 計算 read path 再加回 UI。 */}

            </form>
          </div>
        }
        bottomNav={<GlobalBottomNav authed={user !== null} />}
      />
      <ConfirmModal
        open={discardOpen}
        title="捨棄未儲存的行程？"
        message="你已經填了一些內容，離開會清空這個還沒建立的行程。"
        confirmLabel="捨棄"
        cancelLabel="繼續編輯"
        onConfirm={() => {
          setDiscardOpen(false);
          handleBack();
        }}
        onCancel={() => setDiscardOpen(false)}
      />
    </>
  );
}
