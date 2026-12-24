/**
 * AddStopPage — 新增停留點的視窗：選日期、搜尋／收藏多選、自訂，按一次 ✓ 全部加入（#1916）。
 *
 * Route: `/trip/:tripId/add-stop?day=N&tab=search|favorites|custom`
 * （由 main.tsx 的 SheetRoutes 畫在前一個畫面上方；手機是底部視窗，iPad 與桌機置中）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import FormSheet from '../components/form/FormSheet';
import { FormGroup, FormRow } from '../components/form/FormRows';
import { TripSelect } from '../components/TripSelect';
import PlacePicker, { PickerMessage } from '../components/trip/PlacePicker';
import { useCloseSheet } from '../contexts/SheetRouteContext';
import { useCustomStop } from '../hooks/useCustomStop';
import { canEditTrip, useMyTrips } from '../hooks/useMyTrips';
import { usePlacePicker, type SearchPlace } from '../hooks/usePlacePicker';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useTripDays, useTripDestinations } from '../hooks/useTripRead';
import { typedApi, unwrap } from '../lib/api/typed';
import { createEntries, type CreateEntryBody } from '../lib/entryMutations';
import { selectDefaultCenter, type Coord } from '../lib/locationPicker';
import { buildPoiNote } from '../lib/poiNote';
import { noticeRecompute } from '../lib/recomputeNotice';

interface DayRow {
  id: number;
  dayNum: number;
  date?: string | null;
  dayOfWeek?: string | null;
  timeline?: { master?: { lat?: number | null; lng?: number | null } | null }[];
}

interface PendingStop {
  name: string;
  body: () => CreateEntryBody | Promise<CreateEntryBody>;
  added: () => void;
}

function dayLabel({ dayNum, date, dayOfWeek }: DayRow): string {
  const [, month, day] = (date ?? '').split('-').map(Number);
  return `Day ${dayNum}${month && day ? ` · ${month}/${day}` : ''}${dayOfWeek ? `（${dayOfWeek}）` : ''}`;
}

function coordOf(place: { lat?: number | null; lng?: number | null } | null | undefined): Coord | null {
  return place?.lat != null && place.lng != null ? { lat: place.lat, lng: place.lng } : null;
}

function lastStopOf(day: DayRow | undefined): Coord | null {
  return (day?.timeline ?? []).reduce<Coord | null>((last, { master }) => coordOf(master) ?? last, null);
}

export default function AddStopPage() {
  const auth = useRequireAuth();
  const { tripId } = useParams<{ tripId: string }>();
  const [params] = useSearchParams();
  const close = useCloseSheet();

  const signedIn = !!auth.user;
  const { trips, status: tripsStatus } = useMyTrips(auth.user?.id);
  const trip = trips?.find((it) => it.tripId === tripId);
  const roleUnknown = !trips && tripsStatus === 'loading';
  const viewOnly = !!trip && !canEditTrip(trip, auth.user?.id);
  const picker = usePlacePicker({ signedIn, initialTab: params.get('tab') });
  const { tab, setTab, places, favorites, typeOf } = picker;
  const [pickedDay, setPickedDay] = useState(() => Number(params.get('day')));
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const custom = useCustomStop();

  const days = useTripDays<DayRow>(tripId, { all: true, enabled: signedIn });
  const destinations = useTripDestinations(tripId, signedIn);

  const day = days.data?.find(({ dayNum }) => dayNum === pickedDay) ?? days.data?.[0];
  const center = useMemo(
    () => selectDefaultCenter({ prevEntry: lastStopOf(day), tripDestinations: (destinations ?? []).map(coordOf) }),
    [day, destinations],
  );

  const customReady = custom.dirty && !custom.problem;
  const count = places.length + favorites.length + (customReady ? 1 : 0);
  const busy = progress !== null;

  useEffect(() => { setError(null); }, [tab]);

  const details = useRef(new Map<string, { hours?: string | null; priceLevel?: string | null }>());
  const noteFor = async (place: SearchPlace) => {
    if (!details.current.has(place.place_id)) {
      try {
        details.current.set(place.place_id, unwrap(await typedApi.get('/api/places/resolve', { query: { placeId: place.place_id } })) as { hours?: string | null; priceLevel?: string | null });
      } catch { return buildPoiNote({ address: place.address }); }
    }
    const found = details.current.get(place.place_id);
    return buildPoiNote({ hoursRaw: found?.hours, priceLevel: found?.priceLevel, address: place.address });
  };

  const submit = async () => {
    if (!tripId || !day) return;
    const pending: PendingStop[] = [
      ...places.map((place) => ({
        name: place.name,
        body: async () => ({ name: place.name, note: await noteFor(place), lat: place.lat, lng: place.lng, source: 'google' as const, place_id: place.place_id, poi_type: typeOf(place) }),
        added: () => picker.removePlace(place),
      })),
      ...favorites.map((favorite) => ({
        name: favorite.name,
        body: () => ({ name: favorite.name, note: favorite.address ?? undefined, lat: favorite.poiLat ?? undefined, lng: favorite.poiLng ?? undefined, source: 'favorite' as const, poi_type: typeOf(favorite) }),
        added: () => picker.removeFavorite(favorite),
      })),
      ...(customReady ? [{ name: custom.name.trim(), body: custom.toBody, added: custom.clear }] : []),
    ];
    const total = pending.length;
    let done = 0;
    setError(null);
    setProgress({ done, total });
    const { failure, recompute } = await createEntries(tripId, day.dayNum, pending.map(({ body }) => body), (index) => {
      pending[index]!.added();
      setProgress({ done: ++done, total });
    });
    noticeRecompute(recompute);
    setProgress(null);
    if (!failure) { close(); return; }
    const kept = [total > (customReady ? 1 : 0) && '選的地點', customReady && '填的內容'].filter(Boolean).join('和');
    setError(done === 0 ? `加入失敗，請稍後再試。你${kept}都還在。`
      : `已加入 ${done} 個，${pending.slice(done).map(({ name }) => `「${name}」`).join('、')}沒有加入。`);
  };

  if (!auth.user) return null;
  if (roleUnknown || viewOnly) {
    return (
      <FormSheet routed title="新增停留點" testId="add-stop-page" onClose={close}>
        <p className="tp-form-status" role={viewOnly ? undefined : 'status'}>{viewOnly ? '你是檢視成員，只能看' : '載入中⋯'}</p>
      </FormSheet>
    );
  }

  const customNotice = custom.dirty && (
    <div className="tp-add-stop-message" data-testid="add-stop-custom-notice">
      {custom.problem
        ? <p role="status">自訂停留點還沒填完：{custom.problem}。補完或清除後才能加入。</p>
        : tab !== 'custom' && <p role="status">自訂停留點「{custom.name.trim()}」也會一起加入。</p>}
      <div className="tp-add-stop-actions">
        {tab !== 'custom' && <button type="button" className="tp-btn tp-btn-inline" onClick={() => setTab('custom')}>{custom.problem ? '繼續填寫' : '編輯'}</button>}
        <button type="button" className="tp-btn tp-btn-inline" onClick={custom.clear}>清除自訂內容</button>
      </div>
    </div>
  );

  return (
    <FormSheet
      routed
      title={count ? `新增 ${count} 個停留點` : '新增停留點'}
      testId="add-stop-page"
      onClose={close}
      dirty={count > 0 || custom.dirty}
      error={error}
      errorTestId="add-stop-error"
      onRetry={() => void submit()}
      submit={{ label: '加入', onSubmit: () => void submit(), busy, disabled: !day || count === 0 || (custom.dirty && !customReady), testId: 'add-stop-confirm' }}
    >
      {progress && <PickerMessage>正在加入第 {Math.min(progress.done + 1, progress.total)}／{progress.total} 筆…</PickerMessage>}
      {days.status === 'error' && <PickerMessage onRetry={days.retry}>日期載入失敗，請檢查網路後再試</PickerMessage>}
      {days.status === 'loading' && <PickerMessage>載入日期…</PickerMessage>}
      {days.data?.length === 0 && <PickerMessage>此行程尚無日期，請先回行程頁建立日期。</PickerMessage>}
      {day && (
        <div inert={busy}>
          <FormGroup>
            <FormRow label="加到" testId="add-stop-day" accessory={
              <TripSelect variant="value" ariaLabel="加到" value={day.dayNum} options={days.data!.map((it) => ({ value: it.dayNum, label: dayLabel(it) }))} onChange={setPickedDay} />
            } />
          </FormGroup>
          <PlacePicker picker={picker} custom={custom} center={center} label="停留點來源" testId="add-stop" notice={customNotice} />
        </div>
      )}
    </FormSheet>
  );
}
