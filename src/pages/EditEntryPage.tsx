/**
 * EditEntryPage — 編輯停留點、管理地點、編輯地點資訊與換景點。
 *
 * Routes: `/trip/:tripId/stop/:entryId/(edit|places|place-info|change-poi)`
 * （由 main.tsx 的 SheetRoutes 畫出：手機是底部視窗，720 以上在右欄；四個網址共用同一份畫面，往下一步推入）。
 * 時間與說明在停下 800ms 後儲存；正選與備選即時送出；地點資訊、換景點按 ✓ 才送出。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import FormSheet, { type FormSheetStep } from '../components/form/FormSheet';
import { FormGroup, FormRow, FormTextAreaRow, FormTimeRow } from '../components/form/FormRows';
import ConfirmModal from '../components/shared/ConfirmModal';
import ToastContainer, { showToast } from '../components/shared/Toast';
import ChangePlaceStep, { CHANGE_PLACE_TEXT, type ChangePlaceMode } from '../components/trip/ChangePlaceStep';
import PlaceInfoStep from '../components/trip/PlaceInfoStep';
import StopPlaces, { type StopPlace } from '../components/trip/StopPlaces';
import { useCloseSheet, useSheetStepBack } from '../contexts/SheetRouteContext';
import { canEditTrip, useMyTrips } from '../hooks/useMyTrips';
import { useRequireAuth } from '../hooks/useRequireAuth';
import type { StepBar } from '../hooks/useStepBar';
import { getReadCache } from '../lib/offline';
import { dayKey, entryKey } from '../lib/offline/tripOfflineOps';
import { useTripDays, useTripDestinations } from '../hooks/useTripRead';
import { shortenDateLabel } from '../lib/entryAction';
import { POI_TYPE_LABELS, type PoiType } from '../lib/poiCategory';
import { routes } from '../lib/routes';
import { typedApi, unwrap } from '../lib/api/typed';
import { setMaster, deleteEntry, updateEntry, removeAlternate, reorderAlternates } from '../lib/entryMutations';
import type { ErrorCodeType } from '../types/api';
import { ApiError } from '../lib/errors';
import { noticeRecompute, STOP_DELETED_RECOMPUTE_FAILED } from '../lib/recomputeNotice';
import { EVENT } from '../lib/events';
import { selectDefaultCenter } from '../lib/locationPicker';
import { haversineMeters, avgLatLng, CROSS_REGION_THRESHOLD_M, type LatLng } from '../lib/geo';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const FLUSH_LIMIT_MS = 1200;
const PLACES_FAILED = '地點資料讀取失敗，備選可能沒有列出。';

type PlaceApi = Partial<Omit<StopPlace, 'name'>> & { name?: string | null };

// API 走 json() 自動 deepCamel — 必須用 camelCase 讀，不是 DB snake_case。
interface EntryApi {
  id: number;
  dayId: number;
  title?: string | null;
  time?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  description?: string | null;
  note?: string | null;
  master?: PlaceApi | null;
  alternates?: PlaceApi[];
  entryPoisVersion?: string | number | null;
}

interface DayRow {
  id: number;
  dayNum: number;
  date?: string | null;
  dayOfWeek?: string | null;
}

interface DayApi {
  id?: number;
  dayNum?: number;
  timeline?: Array<{
    id?: number | null;
    master?: PlaceApi | null;
    alternates?: PlaceApi[];
    entryPoisVersion?: string | number | null;
  }>;
}

function durationMinutes(start: string, end: string): number | null {
  if (!TIME_RE.test(start) || !TIME_RE.test(end)) return null;
  const sParts = start.split(':');
  const eParts = end.split(':');
  if (sParts.length < 2 || eParts.length < 2) return null;
  const sh = Number(sParts[0]); const sm = Number(sParts[1]);
  const eh = Number(eParts[0]); const em = Number(eParts[1]);
  if (!Number.isFinite(sh) || !Number.isFinite(sm) || !Number.isFinite(eh) || !Number.isFinite(em)) return null;
  const diff = (eh * 60 + em) - (sh * 60 + sm);
  return diff > 0 ? diff : null;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} 小時`, m && `${m} 分`].filter(Boolean).join(' ');
}

function placeFrom(place: PlaceApi | null | undefined): StopPlace | null {
  if (place?.poiId == null) return null;
  return { ...place, poiId: place.poiId, name: place.name ?? '景點' };
}

function placesFrom(places: PlaceApi[]): StopPlace[] {
  return places.flatMap((place) => placeFrom(place) ?? []);
}

/** Pluck master coords from timeline siblings (exclude self). 用於 cross-region warning。 */
function extractSiblingCoords(
  timeline: NonNullable<DayApi['timeline']>,
  excludeEntryId: number,
): LatLng[] {
  const out: LatLng[] = [];
  for (const t of timeline) {
    if (t.id === excludeEntryId) continue;
    const lat = t.master?.lat;
    const lng = t.master?.lng;
    if (typeof lat === 'number' && typeof lng === 'number') {
      out.push({ lat, lng });
    }
  }
  return out;
}

function coordOf(place: { lat?: number | null; lng?: number | null } | null | undefined): LatLng | null {
  return place?.lat != null && place.lng != null ? { lat: place.lat, lng: place.lng } : null;
}

/** 1.2 秒只停止等待；逾時、離線與失敗都留在原處，由使用者重試或明確捨棄。 */
function cappedSave(task: Promise<boolean>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    task.catch(() => false),
    new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), FLUSH_LIMIT_MS); }),
  ]).finally(() => clearTimeout(timer));
}

interface StopForm {
  startTime: string;
  endTime: string;
  description: string;
}

const EMPTY_FORM: StopForm = { startTime: '', endTime: '', description: '' };

export default function EditEntryPage() {
  const { tripId, entryId } = useParams<{ tripId: string; entryId: string }>();
  return <EditEntryPageContent key={`${tripId}:${entryId}`} />;
}

function EditEntryPageContent() {
  const { user } = useRequireAuth();
  const signedIn = !!user;
  const { trips } = useMyTrips(user?.id);
  const { tripId = '', entryId: entryIdParam } = useParams<{ tripId: string; entryId: string }>();
  const entryId = Number(entryIdParam);
  const trip = trips?.find((it) => it.tripId === tripId);
  const viewOnly = !!trip && !canEditTrip(trip, user?.id);
  const { pathname, search, state } = useLocation();
  const depth = (state as { depth?: number } | null)?.depth ?? 1;
  const navigate = useNavigate();
  const close = useCloseSheet();
  const stepBack = useSheetStepBack();
  const page = (['places', 'place-info', 'change-poi'] as const).find((it) => pathname.endsWith(`/${it}`)) ?? 'edit';
  const query = new URLSearchParams(search);
  const push = (path: string) => navigate(path, { state: { opStacked: true, depth: depth + 1 } });

  const [entry, setEntry] = useState<EntryApi | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [alternates, setAlternates] = useState<StopPlace[]>([]);
  const [masterSummary, setMasterSummary] = useState<StopPlace | null>(null);
  const [entryPoisVersion, setEntryPoisVersion] = useState<string | null>(null);
  /** 當日其他 entries 的 master 座標（cross-region warning 基準）。 */
  const [siblingMasterCoords, setSiblingMasterCoords] = useState<LatLng[]>([]);
  const [altSwapConfirm, setAltSwapConfirm] = useState<StopPlace | null>(null);
  const [altRemoveConfirm, setAltRemoveConfirm] = useState<StopPlace | null>(null);
  const [showDeleteStopConfirm, setShowDeleteStopConfirm] = useState(false);
  const [altPending, setAltPending] = useState<number | null>(null);
  const [altError, setAltError] = useState<string | null>(null);
  const [dayFailed, setDayFailed] = useState(false);
  const [dayAttempt, setDayAttempt] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<StopForm>(EMPTY_FORM);
  const [saved, setSaved] = useState<StopForm>(EMPTY_FORM);
  const [failed, setFailed] = useState<StopForm | null>(null);
  const setField = (field: keyof StopForm) => (value: string) => setForm((f) => ({ ...f, [field]: value }));

  const applyDay = useCallback((dayData: DayApi) => {
    const timeline = Array.isArray(dayData.timeline) ? dayData.timeline : [];
    setSiblingMasterCoords(extractSiblingCoords(timeline, entryId));
    setDayFailed(false);
    const me = timeline.find((e) => e.id === entryId);
    if (!me) return null;
    const master = placeFrom(me.master);
    if (master) setMasterSummary(master);
    if (Array.isArray(me.alternates)) setAlternates(placesFrom(me.alternates));
    if (me.entryPoisVersion != null) setEntryPoisVersion(String(me.entryPoisVersion));
    return me;
  }, [entryId]);

  useEffect(() => {
    if (!signedIn) return;
    if (!tripId || !Number.isInteger(entryId) || entryId <= 0) {
      setLoadError('找不到這個停留點');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const data = await getReadCache().read(entryKey(tripId, entryId), async () => unwrap(await typedApi.get('/api/trips/{id}/entries/{eid}', { path: { id: tripId, eid: String(entryId) } })) as unknown as EntryApi);
        if (cancelled) return;
        const loaded = { startTime: data.startTime ?? '', endTime: data.endTime ?? '', description: data.description ?? '' };
        setEntry(data);
        setForm(loaded);
        setSaved(loaded);
        const master = placeFrom(data.master);
        if (master) setMasterSummary(master);
        setAlternates(placesFrom(data.alternates ?? []));
        if (data.entryPoisVersion != null) setEntryPoisVersion(String(data.entryPoisVersion));
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : '載入失敗');
      }
    })();
    return () => { cancelled = true; };
  }, [signedIn, tripId, entryId]);

  const { data: daysIndex, status: daysStatus, retry: retryDays } = useTripDays<DayRow>(tripId);
  const day = daysIndex?.find((d) => d.id === entry?.dayId) ?? null;
  const dayNum = day?.dayNum ?? null;
  // 2026-07-06 車程重算：entry 所在 dayNum，變更時只重算這一天；還不知道 → null → 全 trip 重算。
  const entryDayNumRef = useRef<number | null>(null);
  entryDayNumRef.current = dayNum;

  useEffect(() => {
    if (!tripId || dayNum === null) return;
    let cancelled = false;
    getReadCache()
      .read(dayKey(tripId, dayNum), async () => unwrap(await typedApi.get('/api/trips/{id}/days/{num}', { path: { id: tripId, num: String(dayNum) } })) as unknown as DayApi)
      .then((dayData) => { if (!cancelled) applyDay(dayData); }, () => { if (!cancelled) setDayFailed(true); });
    return () => { cancelled = true; };
  }, [tripId, dayNum, dayAttempt, applyDay]);
  const placesFailed = daysStatus === 'error' || dayFailed;
  const retryPlaces = () => {
    if (daysStatus === 'error') retryDays();
    else setDayAttempt((n) => n + 1);
  };

  const { startTime, endTime, description } = form;
  const endBeforeStart = !!startTime && !!endTime && startTime >= endTime;
  const stayMinutes = durationMinutes(startTime, endTime);
  const dirty = startTime !== saved.startTime || endTime !== saved.endTime || description !== saved.description;
  const formRef = useRef({ form, saved });
  formRef.current = { form, saved };
  const formDirty = () => {
    const { form: now, saved: was } = formRef.current;
    return now.startTime !== was.startTime || now.endTime !== was.endTime || now.description !== was.description;
  };

  // Cross-region warning for master swap confirm modal.
  // 新 master vs 當日其他 entries 平均座標 > CROSS_REGION_THRESHOLD_M → 紅字提示。
  // 任一座標缺漏 → 不警告（無法判斷）。
  const crossRegionWarning = useMemo<string | null>(() => {
    if (!altSwapConfirm) return null;
    const { lat, lng } = altSwapConfirm;
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;
    const center = avgLatLng(siblingMasterCoords);
    if (!center) return null;
    const d = haversineMeters({ lat, lng }, center);
    if (d <= CROSS_REGION_THRESHOLD_M) return null;
    const km = d >= 100_000 ? Math.round(d / 1000) : Number((d / 1000).toFixed(1));
    return `新正選距離本日其他點約 ${km} km，可能跨區，前後車程會誤算。確定要設為正選？`;
  }, [altSwapConfirm, siblingMasterCoords]);

  const openRef = useRef(true);
  useEffect(() => {
    openRef.current = true;
    return () => { openRef.current = false; };
  }, []);

  const saveTaskRef = useRef<Promise<boolean> | null>(null);
  const save = useCallback((): Promise<boolean> => {
    if (saveTaskRef.current) return saveTaskRef.current;
    const send = async () => {
      const { form: now, saved: was } = formRef.current;
      const body: Record<string, unknown> = {};
      if (now.startTime !== was.startTime) body.start_time = now.startTime || null;
      if (now.endTime !== was.endTime) body.end_time = now.endTime || null;
      if (now.description !== was.description) body.description = now.description.trim() ? now.description : null;
      if (Object.keys(body).length === 0) return true;
      if (now.startTime && now.endTime && now.startTime >= now.endTime) {
        setError('結束時間要晚於開始時間，改好才能儲存。');
        return false;
      }
      try {
        const r = await updateEntry(tripId, entryId, entryDayNumRef.current, body, { queueWhenOffline: true });
        if (!r.ok) throw new Error(r.message || '儲存失敗，請稍後再試。');
        noticeRecompute(r.recompute);
        setSaved(now);
        formRef.current = { ...formRef.current, saved: now };
        setFailed(null);
        setError(null);
        return true;
      } catch (err) {
        setFailed(now);
        setError(err instanceof Error ? err.message : '儲存失敗，請稍後再試。');
        return false;
      }
    };
    const task = send().finally(() => { saveTaskRef.current = null; });
    saveTaskRef.current = task;
    return task;
  }, [tripId, entryId]);

  useEffect(() => {
    if (!dirty || endBeforeStart || failed === form) return;
    const timer = setTimeout(() => void save(), 800);
    return () => clearTimeout(timer);
  }, [dirty, endBeforeStart, failed, form, saved, save]);

  const allSaved = async () => {
    const saveForm = async () => {
      while (saveTaskRef.current || formDirty()) {
        if (!await save()) return false;
      }
      return true;
    };
    const formSaved = await cappedSave(saveForm());
    if (!openRef.current) return false;
    if (!formSaved) setError((e) => e ?? '還沒儲存完成。可以再按一次 ✓，或捨棄變更。');
    return formSaved;
  };

  // round 9 fix: refreshEntryPois 回傳新的 master + version 供 caller decision logic
  // 使用（如 cross-tab safety check in handleSetAsMaster）。useState setter 是 async，
  // 同 callback 內讀不到 fresh value，所以需要把 fresh value bubble up。
  //
  // v2.30.x perf: GET /entries/:id 與 GET /days 互不依賴（兩者都不需要對方結果），
  // 改 Promise.all 並行從 3 個 sequential RT 降到 2 個（GET /entries + GET /days 並行，
  // 然後依 entry.dayId 查 dayNum 再 GET /days/:num 拿 day detail）。
  const refreshEntryPois = useCallback(async (): Promise<{
    masterPoiId: number | null;
    masterName: string | null;
    entryPoisVersion: string | null;
  } | null> => {
    if (!tripId || !Number.isInteger(entryId)) return null;
    try {
      const [data, days] = await Promise.all([
        typedApi.get('/api/trips/{id}/entries/{eid}', { path: { id: tripId, eid: String(entryId) } }).then(unwrap) as unknown as Promise<EntryApi>,
        typedApi.get('/api/trips/{id}/days', { path: { id: tripId } }).then(unwrap) as unknown as Promise<DayRow[]>,
      ]);
      const current = days.find((d) => d.id === data.dayId);
      if (!current) return null;
      const dayData = unwrap(await typedApi.get('/api/trips/{id}/days/{num}', {
        path: { id: tripId, num: String(current.dayNum) },
      })) as unknown as DayApi;
      const me = applyDay(dayData);
      if (!me) return null;
      if (!Array.isArray(me.alternates)) setAlternates([]);
      return {
        masterPoiId: me.master?.poiId ?? null,
        masterName: me.master?.name ?? null,
        entryPoisVersion: me.entryPoisVersion != null ? String(me.entryPoisVersion) : null,
      };
    } catch {
      // refresh 失敗不阻擋，UI 維持上次狀態
      return null;
    }
  }, [tripId, entryId, applyDay]);

  // 備選排序／移除收到 409 STALE_ENTRY：先重抓 entryPoisVersion，否則版本卡在舊值，
  // 之後每次操作都必然 409，只能整頁重載。不自動 retry —— 排序的 newOrder 與移除對象
  // 都依舊清單決定，清單可能已被其他分頁改過，要讓使用者看過最新清單再操作。
  const refreshAfterStaleAlternates = useCallback(async (): Promise<Error> => {
    const refreshed = await refreshEntryPois();
    return new Error(refreshed
      ? '備選清單已在別處更新，已重新載入，請再試一次'
      : '備選清單已在別處更新，請重新整理頁面後再試');
  }, [refreshEntryPois]);

  const handleSetAsMaster = useCallback(async (alt: StopPlace) => {
    if (!tripId || altPending) return;
    setAltPending(alt.poiId);
    setAltError(null);

    // round 9 fix: capture user-perceived master at confirm time for cross-tab safety check.
    // 若 retry 前 master 已被其他 tab 換過（B 收到 409 是因為 A 已 swap）→ abort 不 silent
    // 覆寫 A 的 work，改 surface「此 stop 已被改成 X，請重新確認」讓 user 看到事實再決定。
    const userExpectedOldMaster = masterSummary?.poiId ?? null;

    // round 7 fix: 409 STALE_ENTRY auto-retry once with refreshed version.
    // adversarial round 6 #5 — 之前 UX 把 STALE_ENTRY 當 opaque "設為首選失敗"，
    // 使用者要手動 reload。Auto-refresh + retry 一次後仍失敗才 surface error。
    const sendSwap = async (versionOverride?: string) => {
      const useVersion = versionOverride ?? entryPoisVersion ?? undefined;
      // #1261：走 module；STALE_ENTRY 由 Result.code 分流，維持既有 ApiError retry 流程。
      const r = await setMaster(tripId, entryId, entryDayNumRef.current, alt.poiId, useVersion);
      if (!r.ok) throw new ApiError((r.code as ErrorCodeType | undefined) ?? 'SYS_INTERNAL', r.status, r.message);
      noticeRecompute(r.recompute);
    };

    try {
      try {
        await sendSwap();
      } catch (err) {
        if (err instanceof ApiError && err.code === 'STALE_ENTRY') {
          // round 9 fix: refresh 然後 cross-tab master-change detection。
          // round 7 的 retry 是 unconditional → 若 master 已被改成 X，retry 會把它再
          // 改成 Y，user 沒看到 X 的存在（adversarial round 8 #4 silent overwrite）。
          // 現在 refresh 後比對 master：
          //   - 相同 → benign race (例如其他 tab 加 alternate 觸發 version bump) → retry OK
          //   - 不同 → 真實 cross-tab master change → abort + 報「已被改成 X」
          const refreshed = await refreshEntryPois();
          if (refreshed && refreshed.masterPoiId !== userExpectedOldMaster) {
            const intoName = refreshed.masterName ?? `POI #${refreshed.masterPoiId}`;
            throw new Error(`這個停留點已被改成「${intoName}」，請重新確認後再操作`);
          }
          // master 仍相同 — retry with refreshed version
          await sendSwap(refreshed?.entryPoisVersion ?? undefined);
        } else {
          throw err;
        }
      }

      setAltSwapConfirm(null);
      // round 5 fix: dispatch tp-segment-updated so useTripSegments refetches the now-stale
      // adjacent segments (backend marked computed_at=NULL in the setMaster batch).
      window.dispatchEvent(new CustomEvent(EVENT.segmentUpdated, { detail: { tripId } }));
      await refreshEntryPois();
      showToast(`已將「${alt.name}」設為正選`, 'success');
    } catch (err) {
      // Close modal first so altError 在 alternates 區塊正常顯示，不會被 modal 蓋住
      // (Codex 2nd-pass review UX finding)。
      setAltSwapConfirm(null);
      setAltError(err instanceof Error ? err.message : '設為正選失敗');
    } finally {
      setAltPending(null);
    }
  }, [tripId, entryId, entryPoisVersion, altPending, refreshEntryPois, masterSummary]);

  const handleConfirmRemoveAlternate = useCallback(async (alt: StopPlace) => {
    if (!tripId) return;
    setAltPending(alt.poiId);
    setAltError(null);
    try {
      // apiFetchRaw 不會 throw on 4xx/5xx — 必須自己檢查 res.ok，否則 backend reject 也會
      // 顯示成功 toast（Codex 2nd-pass review CRITICAL）。
      // round 4 fix F3: OCC token travels via query string (DELETE has no body).
      const r = await removeAlternate(tripId, entryId, entryDayNumRef.current, alt.poiId, entryPoisVersion);
      if (!r.ok && r.code === 'STALE_ENTRY') throw await refreshAfterStaleAlternates();
      if (!r.ok) throw new Error(`移除備選失敗 (${r.status})${r.message ? `: ${r.message.slice(0, 120)}` : ''}`);
      setAltRemoveConfirm(null);
      await refreshEntryPois();
      showToast(`已移除備選「${alt.name}」`, 'success');
    } catch (err) {
      setAltError(err instanceof Error ? err.message : '移除備選失敗');
      setAltRemoveConfirm(null);
    } finally {
      setAltPending(null);
    }
  }, [tripId, entryId, entryPoisVersion, refreshEntryPois, refreshAfterStaleAlternates]);

  const handleReorderAlternate = useCallback(async (poiId: number, direction: 'up' | 'down') => {
    if (!tripId || altPending || alternates.length < 2) return;
    const idx = alternates.findIndex((a) => a.poiId === poiId);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= alternates.length) return;
    const newOrder = alternates.map((a) => a.poiId);
    const a = newOrder[idx];
    const b = newOrder[swapIdx];
    if (a == null || b == null) return;
    newOrder[idx] = b;
    newOrder[swapIdx] = a;
    setAltPending(poiId);
    setAltError(null);
    try {
      const r = await reorderAlternates(tripId, entryId, entryDayNumRef.current, newOrder, entryPoisVersion);
      if (!r.ok && r.code === 'STALE_ENTRY') throw await refreshAfterStaleAlternates();
      if (!r.ok) throw new Error(r.message || '排序失敗');
      await refreshEntryPois();
    } catch (err) {
      setAltError(err instanceof Error ? err.message : '排序失敗');
    } finally {
      setAltPending(null);
    }
  }, [tripId, entryId, alternates, altPending, entryPoisVersion, refreshEntryPois, refreshAfterStaleAlternates]);

  const handleDeleteStop = useCallback(async () => {
    setDeleting(true);
    try {
      const r = await deleteEntry(tripId, entryId, entryDayNumRef.current);
      if (!r.ok) throw new Error(`刪除停留點失敗 (${r.status})${r.message ? `: ${r.message.slice(0, 120)}` : ''}`);
      noticeRecompute(r.recompute, STOP_DELETED_RECOMPUTE_FAILED);
      setShowDeleteStopConfirm(false);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : '刪除停留點失敗');
      setShowDeleteStopConfirm(false);
    } finally {
      setDeleting(false);
    }
  }, [tripId, entryId, close]);

  // ⌘S／⌘Enter 立即儲存；確認視窗開著時不介入。
  const confirming = !!altSwapConfirm || !!altRemoveConfirm || showDeleteStopConfirm;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.defaultPrevented || confirming) return;
      if ((e.metaKey || e.ctrlKey) && (e.key === 'Enter' || e.key === 's')) {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, confirming]);

  const [bar, setBar] = useState<StepBar | null>(null);
  const stepDoneRef = useRef(false);
  const reportBar = useCallback((next: StepBar | null) => {
    if (next === null) stepDoneRef.current = false;
    if (!stepDoneRef.current) setBar(next);
  }, []);
  const submitRef = useRef<() => void>(() => {});
  const placesPath = routes.tripStopSheet(tripId, entryId, 'places');
  const changeMode: ChangePlaceMode = query.get('mode') === 'alternate' ? 'alternate' : 'master';
  const changeText = CHANGE_PLACE_TEXT[changeMode];
  const destinations = useTripDestinations(tripId, signedIn && page === 'change-poi');
  const mapCenter = useMemo(() => selectDefaultCenter({
    prevEntry: coordOf(masterSummary) ?? siblingMasterCoords[siblingMasterCoords.length - 1],
    tripDestinations: (destinations ?? []).map(coordOf),
  }), [masterSummary, siblingMasterCoords, destinations]);
  const leaveChangePoi = depth > 1 ? () => stepBack(placesPath) : close;
  const finishStep = (leave: () => void) => {
    stepDoneRef.current = true;
    flushSync(() => setBar(null));
    void refreshEntryPois();
    leave();
  };
  const leavePlaceInfo = () => stepBack(placesPath);

  const infoPoiId = Number(query.get('poi'));
  const infoPlace = [masterSummary, ...alternates].find((place) => place?.poiId === infoPoiId);
  const infoRef = useRef<{ poiId: number; place: StopPlace } | null>(null);
  if (page !== 'place-info') infoRef.current = null;
  else if (infoPlace) infoRef.current = { poiId: infoPoiId, place: infoPlace };
  const editedPlace = infoRef.current?.poiId === infoPoiId ? infoRef.current.place : null;
  const finishPlaceInfo = (change: Partial<StopPlace>) => {
    const apply = (place: StopPlace) => (place.poiId === infoPoiId ? { ...place, ...change } : place);
    setMasterSummary((place) => place && apply(place));
    setAlternates((places) => places.map(apply));
    finishStep(leavePlaceInfo);
  };

  if (!signedIn) return null;
  if (viewOnly) {
    return (
      <FormSheet routed title="編輯停留點" testId="edit-entry-page" onClose={close} autosave={{ pending: false, flush: async () => true, testId: 'edit-entry-done' }}>
        <p className="tp-form-status">你是檢視成員，只能看</p>
      </FormSheet>
    );
  }

  const steps: Record<typeof page, FormSheetStep | null> = {
    edit: null,
    places: {
      title: '管理地點',
      testId: 'edit-entry-places',
      routed: true,
      onBack: () => stepBack(routes.tripStopSheet(tripId, entryId, 'edit')),
      error: altError ?? (placesFailed ? PLACES_FAILED : null),
      errorTestId: altError ? 'edit-entry-alt-error' : 'edit-entry-places-load-error',
      onRetry: altError ? undefined : retryPlaces,
      action: masterSummary
        ? { icon: 'plus', label: '新增備選', onPress: () => push(`${routes.tripStopSheet(tripId, entryId, 'change-poi')}?mode=alternate&tab=search`), testId: 'edit-entry-alt-add' }
        : undefined,
      content: (
        <StopPlaces
          master={masterSummary}
          alternates={alternates}
          pendingPoiId={altPending}
          onChangeMaster={() => push(routes.tripStopSheet(tripId, entryId, 'change-poi'))}
          onSetMaster={setAltSwapConfirm}
          onMove={(poiId, direction) => void handleReorderAlternate(poiId, direction)}
          onEditInfo={(place) => push(`${routes.tripStopSheet(tripId, entryId, 'place-info')}?poi=${place.poiId}`)}
          onRemove={setAltRemoveConfirm}
        />
      ),
    },
    'place-info': {
      title: '編輯地點資訊',
      testId: 'place-info-step',
      routed: true,
      onBack: leavePlaceInfo,
      confirm: { label: '儲存', onPress: () => submitRef.current(), disabled: bar?.disabled ?? true, busy: bar?.busy, testId: 'place-info-submit' },
      dirty: bar?.dirty,
      error: bar?.error,
      errorTestId: 'place-info-error',
      content: editedPlace
        ? <PlaceInfoStep key={infoPoiId} tripId={tripId} entryId={entryId} dayNum={dayNum} place={editedPlace} onBar={reportBar} submitRef={submitRef} onSaved={finishPlaceInfo} />
        : entry || loadError
          ? <p className="tp-form-status" role="alert">{loadError ?? '找不到這個地點，可能已經移除或換成別的地點。'}</p>
          : <p className="tp-form-status" role="status">載入中⋯</p>,
    },
    'change-poi': {
      title: changeText.title,
      testId: 'change-poi-step',
      routed: true,
      onBack: leaveChangePoi,
      confirm: { label: changeText.submit, onPress: () => submitRef.current(), disabled: bar?.disabled ?? true, busy: bar?.busy, testId: 'change-poi-submit' },
      dirty: bar?.dirty,
      error: loadError ? '無法載入這個停留點，請稍後再試。' : bar?.error,
      errorTestId: 'change-poi-error',
      content: (
        <ChangePlaceStep
          key={changeMode}
          tripId={tripId}
          entryId={entryId}
          dayNum={dayNum}
          mode={changeMode}
          initialTab={query.get('tab')}
          ready={!!entry}
          currentName={masterSummary?.name}
          time={[startTime, endTime].filter(Boolean).join('–')}
          center={mapCenter}
          entryPoisVersion={entryPoisVersion}
          onStale={async () => !!await refreshEntryPois()}
          onBar={reportBar}
          submitRef={submitRef}
          onDone={() => finishStep(leaveChangePoi)}
        />
      ),
    },
  };

  const placeDetail = masterSummary && [
    masterSummary.address || POI_TYPE_LABELS[(masterSummary.type ?? 'attraction') as PoiType],
    masterSummary.rating != null && `★ ${masterSummary.rating.toFixed(1)}`,
  ].filter(Boolean).join(' · ');
  const dayLabel = day && `Day ${day.dayNum}${day.date ? ` · ${shortenDateLabel(`${day.date}${day.dayOfWeek ? `（${day.dayOfWeek}）` : ''}`)}` : ''}`;

  return (
    <>
      <ToastContainer />
      <FormSheet
        routed
        title="編輯停留點"
        testId="edit-entry-page"
        onClose={close}
        autosave={{
          get pending() { return !!saveTaskRef.current || formDirty(); },
          flush: allSaved,
          testId: 'edit-entry-done',
        }}
        error={error}
        errorTestId="edit-entry-error"
        step={steps[page]}
      >
        {loadError && <p className="tp-form-status" role="alert">{loadError}</p>}
        {!entry && !loadError && <p className="tp-form-status" role="status">載入中⋯</p>}
        {entry && (
          <>
            <FormGroup>
              <FormRow label={<b>{masterSummary?.name ?? '還沒有選地點'}</b>} detail={dayLabel} testId="edit-entry-heading" />
            </FormGroup>
            <FormGroup title="時間" note={endBeforeStart ? '結束時間要晚於開始時間。' : '停留時間會自動算出。'} noteTone={endBeforeStart ? 'error' : undefined} testId="edit-entry-time-section">
              <FormTimeRow label="開始" ariaLabel="開始時間" value={startTime} onChange={setField('startTime')} clearable testId="edit-entry-start-time" />
              <FormTimeRow label="結束" ariaLabel="結束時間" value={endTime} onChange={setField('endTime')} clearable testId="edit-entry-end-time" />
              <FormRow label="停留" value={stayMinutes === null ? '—' : formatDuration(stayMinutes)} testId="edit-entry-duration" />
            </FormGroup>
            <FormGroup title="說明">
              <FormTextAreaRow label="說明" placeholder="想記下的事" value={description} onChange={setField('description')} maxLength={2000} testId="edit-entry-description-input" />
            </FormGroup>
            <FormGroup title="地點" note={placesFailed ? PLACES_FAILED : undefined} noteTone="error" testId="edit-entry-place">
              {masterSummary && <FormRow label={<b>{masterSummary.name}</b>} detail={placeDetail} />}
              <FormRow label="管理地點" value={alternates.length > 0 ? `備選 ${alternates.length}` : undefined} onPress={() => push(placesPath)} testId="edit-entry-manage-places" />
              {placesFailed && <FormRow label="重新讀取" action onPress={retryPlaces} testId="edit-entry-places-reload" />}
            </FormGroup>
            <FormGroup>
              <FormRow label="刪除停留點" action danger onPress={() => setShowDeleteStopConfirm(true)} disabled={deleting} testId="edit-entry-delete-stop" />
            </FormGroup>
          </>
        )}
      </FormSheet>

      <ConfirmModal
        open={altSwapConfirm != null}
        title={altSwapConfirm ? `將「${altSwapConfirm.name}」設為正選？` : ''}
        message={altSwapConfirm && masterSummary
          ? `原正選「${masterSummary.name}」會變備選，前後行程時間會重新計算。`
          : ''}
        warning={crossRegionWarning ?? undefined}
        confirmLabel="設為正選"
        cancelLabel="取消"
        busy={altPending != null}
        onConfirm={() => altSwapConfirm && void handleSetAsMaster(altSwapConfirm)}
        onCancel={() => setAltSwapConfirm(null)}
      />
      <ConfirmModal
        open={altRemoveConfirm != null}
        title={altRemoveConfirm ? `移除備選「${altRemoveConfirm.name}」？` : ''}
        message={altRemoveConfirm ? `只會從這個停留點移除，景點本身不會被刪除，仍可從搜尋或收藏再次加入。` : ''}
        confirmLabel="移除備選"
        cancelLabel="取消"
        busy={altPending != null}
        onConfirm={() => altRemoveConfirm && void handleConfirmRemoveAlternate(altRemoveConfirm)}
        onCancel={() => setAltRemoveConfirm(null)}
      />
      <ConfirmModal
        open={showDeleteStopConfirm}
        title={masterSummary ? `刪除「${masterSummary.name}」？` : '刪除這個停留點？'}
        message={`${masterSummary ? `將同時刪除：正選景點「${masterSummary.name}」${alternates.length > 0 ? ` + ${alternates.length} 個備選` : ''}。` : ''}前後路線時間也會重算。此操作不可復原。`}
        confirmLabel="刪除停留點"
        cancelLabel="取消"
        busy={deleting}
        onConfirm={() => void handleDeleteStop()}
        onCancel={() => setShowDeleteStopConfirm(false)}
      />
    </>
  );
}
