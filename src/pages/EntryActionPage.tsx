/**
 * EntryActionPage — 把停留點移動或複製到某一天的表單，按「移動」或「複製」才送出。
 *
 * Routes: `/trip/:tripId/stop/:entryId/move`、`/trip/:tripId/stop/:entryId/copy`
 * （由 appRoutes.tsx 的 SheetRoutes 畫出：手機是底部視窗，720 以上在右欄）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { canEditTrip, useMyTrips } from '../hooks/useMyTrips';
import { useTripSegments } from '../hooks/useTripSegments';
import { useCloseSheet } from '../contexts/SheetRouteContext';
import { routes } from '../lib/routes';
import { typedApi, unwrap } from '../lib/api/typed';
import { copyEntry, moveEntry } from '../lib/entryMutations';
import { recomputeFailedMessage } from '../lib/travelRecompute';
import { ENTRY_ACTION_TIME_SLOTS, dayNumFromId, entrySlot, shortenDateLabel, type EntryActionTimeSlot } from '../lib/entryAction';
import { getTotalKm } from '../components/trip/DaySection';
import FormSheet from '../components/form/FormSheet';
import { FormChoiceRow, FormGroup, FormTimeRow } from '../components/form/FormRows';
import ToastContainer, { showToast } from '../components/shared/Toast';

interface DaysApiRow {
  id: number;
  dayNum: number;
  date?: string | null;
  dayOfWeek?: string | null;
  timeline?: { id: number; startTime?: string | null }[];
}

interface EntryApiRow {
  dayId?: number | null;
  startTime?: string | null;
  master?: { name?: string | null } | null;
}

// v2.31.16: ?all=1 才會回 timeline，否則沒法算 entryCount。
const fetchDays = (tripId: string) =>
  typedApi.get('/api/trips/{id}/days', { path: { id: tripId }, query: { all: '1' } }).then(unwrap) as unknown as Promise<DaysApiRow[]>;

type EntryAction = 'copy' | 'move';

const ACTIONS: readonly EntryAction[] = ['move', 'copy'];
const VERB: Record<EntryAction, string> = { move: '移動', copy: '複製' };

interface EntryActionPageProps {
  /** Route component decides which action — `/copy` or `/move`. */
  action: EntryAction;
}

export default function EntryActionPage({ action }: EntryActionPageProps) {
  const { tripId, entryId } = useParams<{ tripId: string; entryId: string }>();
  return <EntryActionForm key={`${tripId}:${entryId}`} action={action} />;
}

function EntryActionForm({ action }: EntryActionPageProps) {
  const auth = useRequireAuth();
  const { tripId, entryId } = useParams<{ tripId: string; entryId: string }>();
  const entryIdNum = entryId ? parseInt(entryId, 10) : null;
  const navigate = useNavigate();
  const { state } = useLocation();
  const close = useCloseSheet();
  const { segmentMap } = useTripSegments(tripId);
  const { trips, status: tripsStatus } = useMyTrips(auth.user?.id);
  const trip = trips?.find((it) => it.tripId === tripId);
  const viewOnly = !!trip && !canEditTrip(trip, auth.user?.id);
  const roleUnknown = !trips && tripsStatus === 'loading';

  const [days, setDays] = useState<DaysApiRow[] | null>(null);
  const [currentDayId, setCurrentDayId] = useState<number | null>(null);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [pickedDayId, setPickedDayId] = useState<number | null>(null);
  const [timeSlot, setTimeSlot] = useState<EntryActionTimeSlot>('same');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [retryRecompute, setRetryRecompute] = useState<(() => Promise<boolean>) | null>(null);
  const submittingRef = useRef(false);
  const openRef = useRef(true);
  useEffect(() => {
    openRef.current = true;
    return () => { openRef.current = false; };
  }, []);

  const selectedDayId = action === 'move' && pickedDayId === currentDayId ? null : pickedDayId;
  const locked = submitting || !!retryRecompute;

  useEffect(() => {
    if (!auth.user || !tripId || !entryIdNum) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [daysData, entryData] = await Promise.all([
          fetchDays(tripId),
          typedApi.get('/api/trips/{id}/entries/{eid}', { path: { id: tripId, eid: String(entryIdNum) } }).then(unwrap) as unknown as Promise<EntryApiRow>,
        ]);
        if (cancelled) return;
        setDays(daysData ?? []);
        setCurrentDayId(entryData?.dayId ?? null);
        setStartTime(entryData?.startTime ?? null);
        setName(entryData?.master?.name?.trim() ?? '');
      } catch (err) {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : '載入失敗');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [auth.user, tripId, entryIdNum, loadAttempt]);

  const dayOptions = useMemo(() => (days ?? []).map((d) => {
    const stopCount = Array.isArray(d.timeline) ? d.timeline.length : 0;
    const km = getTotalKm(d.timeline ?? [], segmentMap);
    return {
      dayId: d.id,
      dayNum: d.dayNum,
      label: shortenDateLabel(`${d.date ?? ''}${d.dayOfWeek ? `（${d.dayOfWeek}）` : ''}`),
      stopCount,
      detail: stopCount === 0 ? '還沒有停留點' : `${stopCount} 個停留點${km ? ` · ${km} km` : ''}`,
    };
  }), [days, segmentMap]);

  async function handleConfirm() {
    if (!tripId || entryIdNum == null || selectedDayId == null || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    const targetDayNum = dayNumFromId(dayOptions, selectedDayId);
    const travelFailed = () => setSubmitError(recomputeFailedMessage('停留點已儲存，但交通更新失敗，請重試更新交通'));
    try {
      if (retryRecompute) {
        const updated = await retryRecompute();
        if (!openRef.current) return;
        if (!updated) { travelFailed(); return; }
      } else {
        const slot = ENTRY_ACTION_TIME_SLOTS.find((s) => s.key === timeSlot);
        const time = timeSlot === 'custom' ? { start: customStart, end: customEnd } : slot && 'time' in slot ? slot.time : undefined;
        if (time && (!time.start || !time.end || time.start >= time.end)) {
          setSubmitError('請選擇開始與結束時間，結束要晚於開始。');
          return;
        }
        // #1261：複製只重算目標天；移動兩天各一次 —— 都在 module。
        const others = (days?.find((d) => d.id === selectedDayId)?.timeline ?? []).filter((e) => action === 'copy' || e.id !== entryIdNum);
        const slotInDay = entrySlot(others, time?.start ?? startTime);
        const r = action === 'copy'
          ? await copyEntry(tripId, entryIdNum, { targetDayId: selectedDayId, targetDayNum, time, ...slotInDay })
          : await moveEntry(tripId, entryIdNum, { fromDayNum: dayNumFromId(dayOptions, currentDayId), toDayNum: targetDayNum, toDayId: selectedDayId, time, ...slotInDay });
        if (!openRef.current) return;
        if (!r.ok) {
          setSubmitError(r.message || `${VERB[action]}失敗`);
          const latest = await fetchDays(tripId).catch(() => null);
          if (latest && openRef.current) setDays(latest);
          return;
        }
        if (action === 'copy' && !(r.data as { reordered: boolean }).reordered) {
          showToast(`已複製到 Day ${targetDayNum}，順序沒有更新，請自行調整`, 'info');
          close();
          return;
        }
        setRetryRecompute(() => r.retryRecompute);
        const updated = await r.recompute;
        if (!openRef.current) return;
        if (!updated) { travelFailed(); return; }
      }
      showToast(`已${VERB[action]}到 Day ${targetDayNum}`, 'success');
      close();
    } catch (err) {
      if (openRef.current) setSubmitError(err instanceof Error ? err.message : '操作失敗');
    } finally {
      submittingRef.current = false;
      if (openRef.current) setSubmitting(false);
    }
  }

  if (!auth.user) return null;
  if (viewOnly) {
    return (
      <FormSheet routed title={`${VERB[action]}停留點`} testId="entry-action-page" onClose={close}>
        <p className="tp-form-status">你是檢視成員，只能看</p>
      </FormSheet>
    );
  }
  const valid = !!tripId && !!entryIdNum;
  const ready = valid && !loading && !loadError && !roleUnknown;

  return (
    <>
      <ToastContainer />
      <FormSheet
        routed
        title={`${VERB[action]}停留點`}
        testId="entry-action-page"
        onClose={close}
        dirty={!retryRecompute && (pickedDayId !== null || timeSlot !== 'same')}
        error={submitError}
        errorTestId="entry-action-error"
        submit={{
          label: retryRecompute ? '重試更新交通' : VERB[action],
          text: true,
          onSubmit: () => void handleConfirm(),
          disabled: !ready || selectedDayId == null,
          busy: submitting,
          testId: 'entry-action-confirm',
        }}
      >
        {!valid && <p className="tp-form-status">找不到這個停留點</p>}
        {valid && (loading || (roleUnknown && !loadError)) && <p className="tp-form-status" role="status" data-testid="entry-action-loading">載入中⋯</p>}
        {loadError && (
          <div className="tp-form-status" role="alert">
            {loadError}
            <button type="button" className="tp-btn" onClick={() => setLoadAttempt((n) => n + 1)}>重試載入</button>
          </div>
        )}
        {ready && (
          <>
            <div className="tp-segment" role="group" aria-label="移動或複製">
              {ACTIONS.map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={a === action}
                  disabled={locked}
                  onClick={() => { if (a !== action) navigate(routes.tripStopAction(tripId, entryIdNum, a), { replace: true, state }); }}
                >
                  {VERB[a]}
                </button>
              ))}
            </div>

            <FormGroup title={`${name}要${VERB[action]}到`}>
              {dayOptions.map((d) => {
                const isCurrent = d.dayId === currentDayId;
                return (
                  <FormChoiceRow
                    key={d.dayId}
                    name="entry-action-day"
                    label={<><b>Day {d.dayNum}</b> {d.label}</>}
                    detail={d.detail}
                    value={isCurrent ? '目前這天' : undefined}
                    checked={d.dayId === selectedDayId}
                    onSelect={() => setPickedDayId(d.dayId)}
                    disabled={locked || (action === 'move' && isCurrent)}
                    testId={`entry-action-day-${d.dayNum}`}
                  />
                );
              })}
            </FormGroup>

            <FormGroup title="時段" testId="entry-action-timeslot">
              {ENTRY_ACTION_TIME_SLOTS.map((s) => (
                <FormChoiceRow
                  key={s.key}
                  name="entry-action-slot"
                  label={s.label}
                  checked={s.key === timeSlot}
                  onSelect={() => setTimeSlot(s.key)}
                  disabled={locked}
                  testId={`entry-action-slot-${s.key}`}
                />
              ))}
              {timeSlot === 'custom' && <FormTimeRow label="開始" ariaLabel="開始時間" value={customStart} onChange={setCustomStart} disabled={locked} testId="entry-action-custom-start" />}
              {timeSlot === 'custom' && <FormTimeRow label="結束" ariaLabel="結束時間" value={customEnd} onChange={setCustomEnd} disabled={locked} testId="entry-action-custom-end" />}
            </FormGroup>
          </>
        )}
      </FormSheet>
    </>
  );
}
