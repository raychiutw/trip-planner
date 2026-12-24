/**
 * EditTripPage — 編輯既有行程的表單視窗，自動儲存。
 *
 * Route: `/trip/:tripId/edit`（由 main.tsx 的 SheetRoutes 畫在前一個畫面上方；手機是底部視窗，iPad 與桌機置中）。
 * 名稱、目的地、國家、發布、描述與語言在停下 800ms 後儲存；天數與日期、幣別各自即時送出。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { arrayMove } from '@dnd-kit/sortable';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCloseSheet } from '../contexts/SheetRouteContext';
import { apiErrorMessage, jsonData, typedApiRaw } from '../lib/api/typed';
import { EVENT } from '../lib/events';
import { deleteDay } from '../lib/tripMutations';
import FormSheet from '../components/form/FormSheet';
import { FormDateRow, FormGroup, FormRow, FormSwitchRow, FormTextAreaRow, FormTextRow } from '../components/form/FormRows';
import ConfirmModal from '../components/shared/ConfirmModal';
import ToastContainer, { showToast } from '../components/shared/Toast';
import { TripSelect } from '../components/TripSelect';
import { RailRowMenu } from '../components/trip/RailRowMenu';
import { RAIL_MENU_STYLES } from '../components/trip/TimelineRail.styles';
import TripCountryStep from '../components/trip/TripCountryStep';
import TripCurrencyStep from '../components/trip/TripCurrencyStep';
import TripDestinationStep from '../components/trip/TripDestinationStep';
import { currencyFieldProps, useTripCurrencySettings } from '../components/trip/TripCurrencySection';
import { useCurrencies } from '../hooks/useCurrencies';
import { readCachedCurrencies } from '../lib/expense/currencyCatalog';
import { canEditTrip, useMyTrips } from '../hooks/useMyTrips';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { NO_COUNTRY_CHOICES, addCountry, commonCountries, countriesFromDestinations, countryName, destinationCountriesToSave, isTripCountry, parseTripCountries, removeCountry, resolveTripCountries, withoutLeftoverCountries } from '../lib/tripCountries';
import type { PoiSearchResult } from '../types/poi';

interface DestinationRow {
  place_id: string;
  name: string;
  lat?: number | null;
  lng?: number | null;
  day_quota?: number | null;
  loaded?: boolean;
  country?: string | null;
}

/** v2.33.0: GET /api/trips/:id/days?all=1 回傳的 day 含 timeline，用於算 entryCount。 */
interface DaySummaryRow {
  id: number;
  dayNum: number;
  date: string | null;
  dayOfWeek: string | null;
  label?: string | null;
  timeline?: Array<unknown>;
}

interface DaySummary {
  id: number;
  dayNum: number;
  date: string | null;
  dayOfWeek: string | null;
  label: string | null;
  entryCount: number;
  /** v2.33.3: 對齊 mockup 「N 個停留點 · X km」總距離（rounded km），無 segment data 時 null。 */
  totalKm: number | null;
}

interface PendingDelete {
  dayNum: number;
  date: string | null;
  dayOfWeek: string | null;
  entryCount: number;
}

// v2.31.36: TravelMode removed — default_travel_mode column dropped (migration 0068)。
type Lang = 'zh-TW' | 'en' | 'ja';

interface TripDestApi {
  // v2.31.13: backend response 經 deepCamel 是 camelCase（destOrder/dayQuota/subAreas）。
  // trip_destinations 表沒 place_id 欄位 — 早期 snake_case 寫法是錯的，filter 用
  // typeof d.place_id === 'number' 永遠 false → destinations 全 filter 掉 → UI
  // 顯示「尚無目的地」(prod QA found)。改 camelCase + name-based valid check。
  destOrder?: number;
  name?: string;
  lat?: number | null;
  lng?: number | null;
  dayQuota?: number | null;
  subAreas?: unknown;
  country?: string | null;
}

interface TripApi {
  id?: string;
  tripId?: string;
  title?: string | null;
  description?: string | null;
  countries?: string | null;
  destinationCountries?: string | null;
  published?: number | null;
  // v2.31.15: backend response 經 deepCamel → camelCase。
  // v2.31.36 (migration 0068): DROP defaultTravelMode + selfDrive* — dead columns。
  dataSource?: string | null;
  lang?: Lang | null;
  destinations?: TripDestApi[];
  startDate?: string;
  endDate?: string;
}

const SCOPED_STYLES = `
.tp-edit-status { margin: 0; padding: 20px 16px; text-align: center; color: var(--color-muted); font-size: var(--font-size-body); }
.tp-edit-status .tp-btn { display: flex; margin: 12px auto 0; }
`;

/** v2.33.7: 算兩個 ISO date 之間相差幾天（正整數，可能為 0）。 */
function daysBetween(d1: string, d2: string): number {
  const t1 = new Date(d1 + 'T00:00:00Z').getTime();
  const t2 = new Date(d2 + 'T00:00:00Z').getTime();
  return Math.round((t2 - t1) / 86_400_000);
}

/** v2.33.7: 從 YYYY-MM-DD 偏移 N 天，回 YYYY-MM-DD。 */
function shiftDateByDays(yyyyMmDd: string, delta: number): string {
  const t = new Date(yyyyMmDd + 'T00:00:00Z').getTime();
  return new Date(t + delta * 86_400_000).toISOString().slice(0, 10);
}

/** v2.33.7: chinese weekday 從 ISO date 算出。 */
function chineseDayOfWeek(yyyyMmDd: string): string {
  const idx = new Date(yyyyMmDd + 'T00:00:00Z').getUTCDay();
  return ['日', '一', '二', '三', '四', '五', '六'][idx]!;
}

/** v2.33.7: 從 timeline sum travel.distanceM → rounded km (對齊 DaySection 邏輯) */
function computeTotalKm(timeline: unknown): number | null {
  if (!Array.isArray(timeline)) return null;
  let totalM = 0;
  let hasAny = false;
  for (const e of timeline) {
    if (typeof e !== 'object' || e === null) continue;
    const travel = (e as { travel?: { distanceM?: number | null } }).travel;
    const d = travel?.distanceM;
    if (typeof d === 'number' && Number.isFinite(d)) {
      totalM += d;
      hasAny = true;
    }
  }
  if (!hasAny) return null;
  return Math.round(totalM / 1000);
}

/** v2.33.2: ISO date `2026-05-01` → `5/1` short form 對齊 mockup 視覺。 */
function formatShortDate(yyyyMmDd: string | null | undefined): string {
  if (!yyyyMmDd) return '';
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(yyyyMmDd);
  if (!m) return yyyyMmDd;
  return `${Number(m[1])}/${Number(m[2])}`;
}

function deriveAutoTitle(destinations: DestinationRow[], startDate?: string): string {
  if (destinations.length === 0) return '';
  const year = startDate ? startDate.slice(0, 4) : new Date().getFullYear().toString();
  if (destinations.length === 1) return `${year} ${destinations[0]!.name}`;
  if (destinations.length === 2) return `${year} ${destinations[0]!.name}・${destinations[1]!.name}`;
  return `${year} ${destinations[0]!.name}等 ${destinations.length} 地`;
}

const sameNames = (a: readonly DestinationRow[], b: readonly DestinationRow[]) =>
  a.length === b.length && a.every((d, i) => d.name === b[i]!.name);

/** 表單的內容：和上次存好的比對，決定要送出什麼。 */
interface TripForm {
  title: string;
  description: string;
  lang: Lang;
  published: number;
  destinations: readonly DestinationRow[];
  countries: string;
  fromDestinations: string;
}

function changedFields(now: TripForm, saved: TripForm): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (now.title !== saved.title) body.title = now.title || null;
  if (now.description !== saved.description) body.description = now.description || null;
  if (now.lang !== saved.lang) body.lang = now.lang;
  if (now.published !== saved.published) body.published = now.published;
  if (now.countries !== saved.countries || now.fromDestinations !== saved.fromDestinations) {
    body.countries = now.countries;
    body.destination_countries = now.fromDestinations;
  }
  const sameDestinations = now.destinations.length === saved.destinations.length
    && now.destinations.every((d, i) => {
      const old = saved.destinations[i]!;
      return d.name === old.name && d.place_id === old.place_id && (d.day_quota ?? null) === (old.day_quota ?? null);
    });
  if (!sameDestinations) {
    body.destinations = now.destinations.map((d) => ({
      name: d.name,
      lat: d.lat ?? null,
      lng: d.lng ?? null,
      place_id: d.place_id,
      day_quota: d.day_quota ?? null,
      country: d.country ?? null,
    }));
  }
  return body;
}

const LANGUAGES: Array<{ value: Lang; label: string }> = [
  { value: 'zh-TW', label: '繁體中文（台灣）' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
];

type Step = 'destinations' | 'countries' | 'currencies' | null;

const PUBLIC_NOTE = '任何知道網址的人都能看到完整行程，包含訂位資訊、備註與緊急聯絡人。';

export default function EditTripPage() {
  const auth = useRequireAuth();
  const { tripId } = useParams<{ tripId: string }>();
  const close = useCloseSheet();

  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<Step>(null);
  const [startDate, setStartDate] = useState<string | undefined>();
  const [saved, setSaved] = useState<TripForm | null>(null);

  const [destinations, setDestinations] = useState<DestinationRow[]>([]);
  const [title, setTitle] = useState('');
  const [titleHintHidden, setTitleHintHidden] = useState(false);
  const [loadedDestinations, setLoadedDestinations] = useState<readonly DestinationRow[]>([]);
  const [description, setDescription] = useState('');
  const [lang, setLang] = useState<Lang>('zh-TW');
  const [published, setPublished] = useState(0);
  const [confirmingPublish, setConfirmingPublish] = useState(false);
  const [baseCountries, setBaseCountries] = useState<string[]>([]);
  const [baseFromDestinations, setBaseFromDestinations] = useState<string[]>([]);
  const [countryChoices, setCountryChoices] = useState(NO_COUNTRY_CHOICES);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedSnapshot, setFailedSnapshot] = useState<string | null>(null);

  // v2.33.0: days management — immediate-mutation pattern (cascade delete 不可
  // 復原，atomic 比 queue-and-commit 安全)。「儲存變更」只管 scalar fields。
  const [days, setDays] = useState<DaySummary[] | null>(null);
  const [daysLoadError, setDaysLoadError] = useState(false);
  const [daysMutating, setDaysMutating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const refetchDays = useCallback(async () => {
    if (!tripId) return false;
    try {
      const res = await typedApiRaw.get('/api/trips/{id}/days', { path: { id: tripId }, query: { all: '1' } });
      if (!res.ok) throw new Error(`days fetch failed: ${res.status}`);
      const data = jsonData(res) as DaySummaryRow[];
      setDays(
        data.map((d) => ({
          id: d.id,
          dayNum: d.dayNum,
          date: d.date ?? null,
          dayOfWeek: d.dayOfWeek ?? null,
          label: d.label?.trim() || null,
          entryCount: Array.isArray(d.timeline) ? d.timeline.length : 0,
          totalKm: computeTotalKm(d.timeline),
        })),
      );
      setDaysLoadError(false);
      return true;
    } catch (err) {
      // 非阻擋：days fetch fail 只影響 days section，scalar form 仍可用
      console.error('refetchDays failed', err);
      setDays(null);
      setDaysLoadError(true);
      return false;
    }
  }, [tripId]);

  // GET trip on mount / tripId change
  useEffect(() => {
    if (!auth.user || !tripId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await typedApiRaw.get('/api/trips/{id}', { path: { id: tripId } });
        if (!res.ok) throw new Error(`load failed: ${res.status}`);
        const data = jsonData(res) as TripApi;
        if (cancelled) return;
        setStartDate(data.startDate);
        // v2.31.13: backend trip_destinations 表沒 place_id 欄位（client-side 用
        // React key 而已，沒 backend persist）。既有 dest 用 synthetic key，name
        // 是 schema 必填 → 拿來做 valid check。
        const initialDests: DestinationRow[] = (data.destinations ?? [])
          .filter((d): d is TripDestApi & { name: string } =>
            typeof d.name === 'string' && d.name.trim().length > 0)
          .map((d, idx) => ({
            place_id: `existing-${d.destOrder ?? idx}-${d.name}`,
            name: d.name,
            lat: d.lat ?? null,
            lng: d.lng ?? null,
            day_quota: d.dayQuota ?? null,
            loaded: true,
            country: d.country ?? null,
          }));
        setDestinations(initialDests);
        setLoadedDestinations(initialDests);
        setTitle(data.title ?? '');
        setTitleHintHidden(false);
        setDescription(data.description ?? '');
        setLang(data.lang ?? 'zh-TW');
        setPublished(data.published ?? 0);
        const loadedCountries = parseTripCountries(data.countries);
        setBaseCountries(loadedCountries);
        const loadedFromDestinations = countriesFromDestinations(loadedCountries, data.destinationCountries, initialDests);
        setBaseFromDestinations(loadedFromDestinations);
        setSaved({
          title: data.title ?? '',
          description: data.description ?? '',
          lang: data.lang ?? 'zh-TW',
          published: data.published ?? 0,
          destinations: initialDests,
          countries: loadedCountries.join(','),
          fromDestinations: loadedFromDestinations.join(','),
        });
        setCountryChoices(NO_COUNTRY_CHOICES);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : '載入行程失敗');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [auth.user, tripId]);

  // v2.33.0: days fetch — parallel with trip fetch; refetch on each mutation
  useEffect(() => {
    if (!auth.user || !tripId) return;
    void refetchDays();
  }, [auth.user, tripId, refetchDays]);

  const handleAddDay = useCallback(async (position: 'start' | 'end') => {
    if (!tripId || daysMutating) return;
    setDaysMutating(true);
    try {
      const res = await typedApiRaw.post('/api/trips/{id}/days', { path: { id: tripId }, body: { position } });
      if (!res.ok) throw new Error(apiErrorMessage(res.error, '新增天數失敗，請稍後再試。'));
      const refreshed = await refetchDays();
      window.dispatchEvent(new CustomEvent(EVENT.tripUpdated, { detail: { tripId } }));
      showToast(refreshed ? (position === 'start' ? '已在最前加入一天' : '已在最後加入一天') : '天數已更新，但無法重新讀取日期；請重試讀取。', refreshed ? 'success' : 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '新增天數失敗', 'error');
    } finally {
      setDaysMutating(false);
    }
  }, [tripId, daysMutating, refetchDays]);

  // v2.33.7: 加回中間天 gap（例如刪 Day 3 後 5/2、5/4，中間 5/3 用 dashed
  // placeholder 顯示，user 點即可加回）
  const handleRestoreDay = useCallback(async (date: string) => {
    if (!tripId || daysMutating) return;
    setDaysMutating(true);
    try {
      const res = await typedApiRaw.post('/api/trips/{id}/days', { path: { id: tripId }, body: { position: 'insert', date } });
      if (!res.ok) throw new Error(apiErrorMessage(res.error, '加回天數失敗，請稍後再試。'));
      const refreshed = await refetchDays();
      window.dispatchEvent(new CustomEvent(EVENT.tripUpdated, { detail: { tripId } }));
      showToast(refreshed ? `已加回 ${formatShortDate(date)}` : '天數已更新，但無法重新讀取日期；請重試讀取。', refreshed ? 'success' : 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加回天數失敗', 'error');
    } finally {
      setDaysMutating(false);
    }
  }, [tripId, daysMutating, refetchDays]);

  const handleRequestDelete = useCallback((day: DaySummary) => {
    setPendingDelete({
      dayNum: day.dayNum,
      date: day.date,
      dayOfWeek: day.dayOfWeek,
      entryCount: day.entryCount,
    });
  }, []);

  // v2.33.8: 整體平移行程 — POST /days/shift。null＝還沒選新的日期。
  const [shiftNewDate, setShiftNewDate] = useState<string | null>(null);

  const handleConfirmShift = useCallback(async () => {
    if (!tripId || daysMutating || !shiftNewDate) return;
    setDaysMutating(true);
    try {
      const res = await typedApiRaw.post('/api/trips/{id}/days/shift', { path: { id: tripId }, body: { startDate: shiftNewDate } });
      if (!res.ok) throw new Error(apiErrorMessage(res.error, '平移失敗，請稍後再試。'));
      const refreshed = await refetchDays();
      window.dispatchEvent(new CustomEvent(EVENT.tripUpdated, { detail: { tripId } }));
      showToast(refreshed ? `出發日期已變更為 ${formatShortDate(shiftNewDate)}` : '日期變更已送出，但無法重新讀取；請重試讀取。', refreshed ? 'success' : 'info');
      setShiftNewDate(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '平移失敗', 'error');
    } finally {
      setDaysMutating(false);
    }
  }, [tripId, daysMutating, shiftNewDate, refetchDays]);

  const handleConfirmDelete = useCallback(async () => {
    if (!tripId || !pendingDelete || daysMutating) return;
    const dayNum = pendingDelete.dayNum;
    setDaysMutating(true);
    try {
      const result = await deleteDay(tripId, dayNum);
      if (!result.ok) { showToast(result.message, 'error'); return; }
      const removed = result.data.removedEntryCount;
      const refreshed = await refetchDays();
      showToast(
        refreshed ? (removed > 0 ? `Day ${dayNum} 已刪除（連同 ${removed} 個停留點）` : `Day ${dayNum} 已刪除`)
          : '刪除已送出，但無法重新讀取日期；請重試讀取。',
        refreshed ? 'success' : 'info',
      );
      setPendingDelete(null);
    } finally {
      setDaysMutating(false);
    }
  }, [tripId, pendingDelete, daysMutating, refetchDays]);

  const suggestedTitle = useMemo(() => deriveAutoTitle(destinations, startDate), [destinations, startDate]);
  const showTitleHint = !!saved && !titleHintHidden && !!suggestedTitle && !sameNames(destinations, loadedDestinations);

  function addDestination(poi: PoiSearchResult) {
    setDestinations((prev) => [
      ...prev,
      { place_id: poi.place_id, name: poi.name, lat: poi.lat, lng: poi.lng, day_quota: null, country: poi.country?.toUpperCase() },
    ]);
  }

  const currencies = useCurrencies();
  const countryOptions = useMemo(() => commonCountries(currencies ?? readCachedCurrencies()), [currencies]);
  const destinationCountries = destinations.filter((d) => !d.loaded).map((d) => d.country).filter((code) => isTripCountry(code, countryOptions)).map((code) => code.toUpperCase());
  const countries = resolveTripCountries(withoutLeftoverCountries(baseCountries, baseFromDestinations, destinations), destinationCountries, countryChoices);
  const fromDestinations = destinationCountriesToSave(countries, baseCountries, baseFromDestinations, countryChoices);
  const online = useOnlineStatus();
  const { trips: myTrips } = useMyTrips(auth.user?.id);
  const expenseSettings = useTripCurrencySettings(tripId, !!auth.user, countries, currencies);
  const currencyStep = currencyFieldProps({
    state: expenseSettings,
    currencies,
    canEdit: canEditTrip(myTrips?.find((t) => t.tripId === tripId), auth.user?.id),
    online,
  });

  const form: TripForm = { title, description, lang, published, destinations, countries: countries.join(','), fromDestinations: fromDestinations.join(',') };
  const pending = !!saved && Object.keys(changedFields(form, saved)).length > 0;
  const formRef = useRef(form);
  formRef.current = form;
  const savedRef = useRef(saved);
  if (!saving) savedRef.current = saved;
  const inFlightRef = useRef<Promise<boolean> | null>(null);

  const save = useCallback(async (): Promise<boolean> => {
    while (inFlightRef.current) await inFlightRef.current;
    const now = formRef.current;
    if (!savedRef.current || !tripId) return true;
    const body = changedFields(now, savedRef.current);
    if (Object.keys(body).length === 0) return true;
    const request = (async () => {
      setSaving(true);
      setError(null);
      try {
        const res = await typedApiRaw.put('/api/trips/{id}', { path: { id: tripId }, body });
        if (!res.ok) throw new Error(apiErrorMessage(res.error, '儲存變更失敗，請稍後再試。'));
        savedRef.current = now;
        setSaved(now);
        window.dispatchEvent(new CustomEvent(EVENT.tripUpdated, { detail: { tripId } }));
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : '儲存變更失敗');
        setFailedSnapshot(JSON.stringify(now));
        return false;
      } finally {
        setSaving(false);
        inFlightRef.current = null;
      }
    })();
    inFlightRef.current = request;
    return request;
  }, [tripId]);

  const snapshot = JSON.stringify(form);
  useEffect(() => {
    if (!pending || saving || snapshot === failedSnapshot) return;
    const timer = setTimeout(() => void save(), 800);
    return () => clearTimeout(timer);
  }, [pending, saving, snapshot, failedSnapshot, save]);

  if (!auth.user) return null;

  const firstDate = days?.[0]?.date ?? null;
  const lastDate = days?.[days.length - 1]?.date ?? firstDate;
  const shiftedBy = firstDate && shiftNewDate ? daysBetween(firstDate, shiftNewDate) : 0;
  const withWeekday = (iso: string) => `${formatShortDate(iso)}（${chineseDayOfWeek(iso)}）`;
  const dayMeta = (d: DaySummary) => [
    d.label && d.date ? withWeekday(d.date) : null,
    d.entryCount > 0 ? `${d.entryCount} 個停留點` : '沒有停留點',
    d.totalKm != null ? `${d.totalKm} km` : null,
  ].filter(Boolean).join(' · ');

  const dayRows = (days ?? []).flatMap((d, idx, all) => {
    const rows = [
      <FormRow
        key={d.id}
        testId={`edit-trip-day-row-${d.dayNum}`}
        leading={<span className="tp-form-line-num" aria-label={`Day ${d.dayNum}`} role="img">{d.dayNum}</span>}
        label={d.label ?? (d.date ? withWeekday(d.date) : `Day ${d.dayNum}`)}
        detail={dayMeta(d)}
        accessory={all.length > 1 && !daysMutating && (
          <RailRowMenu
            menuId={`edit-trip-day-menu-${d.id}`}
            label={`Day ${d.dayNum}`}
            triggerClassName="tp-form-line-menu"
            testid={`edit-trip-day-menu-${d.dayNum}`}
            items={[{ kind: 'item', label: `刪除 Day ${d.dayNum}`, icon: 'trash', danger: true, onSelect: () => handleRequestDelete(d), testid: `edit-trip-day-remove-${d.dayNum}` }]}
          />
        )}
      />,
    ];
    const next = all[idx + 1];
    if (next && d.date && next.date) {
      for (let g = 1; g < daysBetween(d.date, next.date); g += 1) {
        const gapDate = shiftDateByDays(d.date, g);
        rows.push(
          <FormRow
            key={`gap-${gapDate}`}
            label={`${withWeekday(gapDate)}沒有這一天`}
            detail="可以補回來"
            accessory={(
              <button type="button" className="tp-btn tp-btn-inline" onClick={() => void handleRestoreDay(gapDate)} disabled={daysMutating} aria-label={`補上 ${withWeekday(gapDate)}`} data-testid={`edit-trip-day-gap-${gapDate}`}>補上</button>
            )}
          />,
        );
      }
    }
    return rows;
  });

  const steps = {
    destinations: {
      title: '目的地',
      onBack: () => setStep(null),
      content: (
        <TripDestinationStep
          selected={destinations.map((d) => ({ id: d.place_id, name: d.name, detail: [d.country && countryName(d.country), d.day_quota ? `${d.day_quota} 天` : null].filter(Boolean).join(' · ') || undefined }))}
          onAdd={addDestination}
          onRemove={(id) => setDestinations((prev) => prev.filter((d) => d.place_id !== id))}
          onReorder={(from, to) => setDestinations((prev) => arrayMove(prev, from, to))}
        />
      ),
    },
    countries: {
      title: '國家',
      onBack: () => setStep(null),
      content: (
        <TripCountryStep
          options={countryOptions}
          selected={countries}
          suggested={[...fromDestinations, ...destinationCountries]}
          hasDestinations={destinations.length > 0}
          onAdd={(code) => setCountryChoices((c) => addCountry(c, code))}
          onRemove={(code) => setCountryChoices((c) => removeCountry(c, code))}
        />
      ),
    },
    currencies: { title: '旅行幣別', onBack: () => setStep(null), content: currencyStep && <TripCurrencyStep {...currencyStep} /> },
  };

  return (
    <>
      <ToastContainer />
      <FormSheet
        routed
        title="編輯行程"
        testId="edit-trip-page"
        onClose={close}
        autosave={{ pending, flush: save, testId: 'edit-trip-done' }}
        dirty={shiftedBy !== 0}
        error={tripId ? error : '無效的行程 ID'}
        errorTestId="edit-trip-error"
        step={step && steps[step]}
      >
        <style>{RAIL_MENU_STYLES}</style>
        <style>{SCOPED_STYLES}</style>
        {loading && tripId && <p className="tp-edit-status" role="status" data-testid="edit-trip-loading">載入中⋯</p>}
        {!loading && saved && (
          <>
            <FormGroup>
              <FormTextRow
                label="行程名稱"
                value={title}
                onChange={(value) => { setTitle(value); setTitleHintHidden(true); }}
                placeholder={suggestedTitle || '由「年份+目的地」自動命名'}
                testId="edit-trip-title-input"
              />
              {showTitleHint && (
                <div className="tp-form-line" role="alert" data-testid="edit-trip-title-hint">
                  <span className="tp-form-line-label">目的地已變更，要更新名稱為「<strong>{suggestedTitle}</strong>」？</span>
                  <button type="button" className="tp-btn tp-btn-inline" onClick={() => setTitleHintHidden(true)} data-testid="edit-trip-title-hint-dismiss">忽略</button>
                  <button type="button" className="tp-btn tp-btn-inline" onClick={() => { setTitle(suggestedTitle); setTitleHintHidden(true); }} data-testid="edit-trip-title-hint-apply">套用</button>
                </div>
              )}
              <FormRow label="目的地" value={destinations.map((d) => d.name).join('、') || '選擇'} onPress={() => setStep('destinations')} testId="edit-trip-destinations" />
              <FormRow label="國家" value={countries.map(countryName).join('、') || '選擇'} onPress={() => setStep('countries')} testId="edit-trip-countries" />
            </FormGroup>

            {days === null && (
              <FormGroup title="天數">
                {daysLoadError ? (
                  <div className="tp-edit-status" role="alert">
                    無法取得最新行程日期。
                    <button type="button" className="tp-btn tp-btn-inline" onClick={() => void refetchDays()}>重新讀取行程日期</button>
                  </div>
                ) : <p className="tp-edit-status" data-testid="edit-trip-days-loading">載入中⋯</p>}
              </FormGroup>
            )}

            {firstDate && lastDate && (
              <FormGroup title="日期" note="改開始日期會把整趟行程一起平移，停留點與每日時段保留。">
                <FormDateRow label="開始" ariaLabel="開始日期" value={shiftNewDate ?? firstDate} onChange={setShiftNewDate} disabled={daysMutating} testId="edit-trip-shift-date-input" />
                {shiftNewDate && shiftedBy !== 0 && (
                  <FormRow
                    testId="edit-trip-shift-preview"
                    label={`${withWeekday(shiftNewDate)}–${withWeekday(shiftDateByDays(lastDate, shiftedBy))}`}
                    detail={`原本是 ${withWeekday(firstDate)}–${withWeekday(lastDate)}，整趟往${shiftedBy > 0 ? '後' : '前'} ${Math.abs(shiftedBy)} 天`}
                    accessory={<button type="button" className="tp-btn tp-btn-inline tp-btn-primary" onClick={() => void handleConfirmShift()} disabled={daysMutating} data-testid="edit-trip-shift-confirm-btn">{daysMutating ? '變更中⋯' : '套用新日期'}</button>}
                  />
                )}
              </FormGroup>
            )}

            {days && (
              <FormGroup title="天數" note={`共 ${days.length} 天`} testId="edit-trip-days-section">
                <FormRow action label="加到最前" onPress={() => void handleAddDay('start')} disabled={daysMutating} testId="edit-trip-day-prepend" />
                {dayRows}
                <FormRow action label="加到最後" onPress={() => void handleAddDay('end')} disabled={daysMutating} testId="edit-trip-day-append" />
              </FormGroup>
            )}

            <FormGroup
              title="發布"
              note={published
                ? PUBLIC_NOTE
                : `目前只有旅伴看得到。公開後，${PUBLIC_NOTE}`}
            >
              <FormSwitchRow label="公開行程" checked={published === 1} onChange={(on) => (on ? setConfirmingPublish(true) : setPublished(0))} testId="edit-trip-published" />
            </FormGroup>

            <FormGroup title="描述">
              <FormTextAreaRow label="描述" placeholder="給搜尋引擎看的描述（選填）" value={description} onChange={setDescription} maxLength={2000} testId="edit-trip-desc-input" />
            </FormGroup>

            <FormGroup title="預設">
              <FormRow label="顯示語言" accessory={<TripSelect<Lang> value={lang} onChange={setLang} ariaLabel="顯示語言" options={LANGUAGES} />} testId="edit-trip-lang-select" />
              {currencyStep && (
                <FormRow
                  label="旅行幣別"
                  value={currencyStep.onConfirm ? '還沒確認' : currencyStep.value.travelCurrencies.join('、') || currencyStep.value.homeCurrency}
                  onPress={() => setStep('currencies')}
                  testId="edit-trip-currencies"
                />
              )}
            </FormGroup>
          </>
        )}
      </FormSheet>
      <ConfirmModal
        open={confirmingPublish}
        title="公開這個行程？"
        message={`上線後，${PUBLIC_NOTE}`}
        confirmLabel="公開"
        confirmTone="primary"
        onConfirm={() => { setPublished(1); setConfirmingPublish(false); }}
        onCancel={() => setConfirmingPublish(false)}
      />
      <ConfirmModal
        open={!!pendingDelete}
        title={pendingDelete ? `刪除 Day ${pendingDelete.dayNum}？` : ''}
        message={
          pendingDelete
            ? pendingDelete.entryCount > 0
              ? `Day ${pendingDelete.dayNum}${pendingDelete.date ? `（${formatShortDate(pendingDelete.date)}）` : ''}目前有 ${pendingDelete.entryCount} 個停留點。確認後將同時刪除這些停留點與排程，此操作不可復原。`
              : `Day ${pendingDelete.dayNum}${pendingDelete.date ? `（${formatShortDate(pendingDelete.date)}）` : ''}目前是空的。確認移除？`
            : ''
        }
        warning={pendingDelete && days && pendingDelete.dayNum < days.length
          ? '後續天數的 Day 編號會往前遞補（日期保留，可能會留下空檔的日子）。'
          : undefined}
        confirmLabel={pendingDelete ? `刪除 Day ${pendingDelete.dayNum}` : '刪除'}
        busy={daysMutating}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
