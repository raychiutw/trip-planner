import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { updateEntryPoi } from '../lib/entryMutations';
import { ApiError } from '../lib/errors';
import { dirtyFields, pick, rebaseMerge } from '../lib/offline/fieldMerge';
import type { StopPlace } from '../components/trip/StopPlaces';
import { fetchStop, type StopVersion } from './useStopForm';

export interface PlaceInfo {
  type: string;
  reservation: string;
  note: string;
}

type PlaceRow = Pick<StopPlace, 'poiId' | 'name' | 'type' | 'reservation' | 'note' | 'version'>;
type PlacesOfStop = StopVersion & { master?: Partial<PlaceRow> | null; alternates?: Partial<PlaceRow>[]; entryPoisVersion?: string | number | null };

export interface PlaceList {
  version: string | null;
  rows: (Partial<PlaceRow> | null | undefined)[];
}

interface State {
  form: PlaceInfo;
  base: PlaceInfo;
  version: number | undefined;
  conflicts: (keyof PlaceInfo)[];
  poiId: number;
  seenIn: PlaceList;
}

const FIELDS: Record<keyof PlaceInfo, { label: string; column: string }> = {
  type: { label: '分類', column: 'poi_type' },
  reservation: { label: '訂位資訊', column: 'reservation' },
  note: { label: '備註', column: 'note' },
};
const FIELD_KEYS = Object.keys(FIELDS) as (keyof PlaceInfo)[];
const SAVE_FAILED = '儲存失敗，輸入內容已保留，請重試';
const PLACE_GONE = '找不到這個地點，可能已經移除或換成別的地點；你的修改仍保留。';
const STOP_GONE = '此停留點已被刪除，無法再儲存；你的修改仍保留。';

const infoOf = (place: Partial<PlaceRow>): PlaceInfo => ({ type: place.type ?? 'attraction', reservation: place.reservation ?? '', note: place.note ?? '' });
const trimmed = ({ type, reservation, note }: PlaceInfo) => ({ type, reservation: reservation.trim(), note: note.trim() });
const changesOf = ({ form, base }: Pick<State, 'form' | 'base'>) => dirtyFields(trimmed(base), trimmed(form)) as (keyof PlaceInfo)[];

const listOf = (stop: PlacesOfStop): PlaceList => ({
  version: stop.entryPoisVersion == null ? null : String(stop.entryPoisVersion),
  rows: [stop.master, ...(stop.alternates ?? [])],
});

function retypedRow({ poiId, version, seenIn }: State, latest: PlaceList): Partial<PlaceRow> | undefined {
  if (version === undefined || seenIn.version === null || seenIn.version !== latest.version) return undefined;
  const at = seenIn.rows.findIndex((row) => row?.poiId === poiId);
  const row = latest.rows[at];
  const known = seenIn.rows.some((seen) => seen?.poiId === row?.poiId);
  return row?.poiId !== undefined && !known && row.name === seenIn.rows[at]?.name && (row.version ?? -1) > version ? row : undefined;
}

export function usePlaceInfoForm({ tripId, entryId, dayNum, place, places, onSaved, onStale }: {
  tripId: string;
  entryId: number;
  dayNum: number | null;
  place: StopPlace;
  places: PlaceList;
  onSaved: (change: Partial<StopPlace>) => void;
  onStale: () => void;
}) {
  const [state, setState] = useState<State>(() => ({ form: infoOf(place), base: infoOf(place), version: place.version, conflicts: [], poiId: place.poiId, seenIn: places }));
  const stateRef = useRef(state);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);

  const update = useCallback((next: State) => {
    const changes = changesOf(next);
    stateRef.current = { ...next, conflicts: next.conflicts.filter((field) => changes.includes(field)) };
    setState(stateRef.current);
  }, []);

  const accept = useCallback((latest: Partial<PlaceRow>, seenIn: PlaceList) => {
    const { form, base, conflicts, poiId } = stateRef.current;
    const theirs = infoOf(latest);
    const clashing = new Set<string>([...conflicts, ...rebaseMerge(trimmed(base), trimmed(form), trimmed(theirs))]);
    update({
      form: { ...theirs, ...pick({ ...form }, changesOf({ form, base })) },
      base: theirs,
      version: latest.version,
      conflicts: FIELD_KEYS.filter((field) => clashing.has(field)),
      poiId: latest.poiId ?? poiId,
      seenIn,
    });
  }, [update]);
  useLayoutEffect(() => {
    if (place.version !== undefined && place.version > (stateRef.current.version ?? -1)) accept(place, places);
  }, [accept, place, places]);

  const setField = <K extends keyof PlaceInfo>(field: K, value: PlaceInfo[K]) => {
    setFailure(null);
    update({ ...stateRef.current, form: { ...stateRef.current.form, [field]: value } });
  };

  const readLatest = async (): Promise<boolean> => {
    let latest: Partial<PlaceRow> | null | undefined;
    let list: PlaceList;
    try {
      const stop = await fetchStop<PlacesOfStop>(tripId, entryId);
      list = listOf(stop);
      latest = list.rows.find((row) => row?.poiId === stateRef.current.poiId) ?? retypedRow(stateRef.current, list);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setGone(STOP_GONE);
      else setFailure(SAVE_FAILED);
      return false;
    }
    if (latest) accept(latest, list);
    else setGone(PLACE_GONE);
    if (latest && stateRef.current.conflicts.length === 0) return true;
    onStale();
    return false;
  };

  const send = async (): Promise<void> => {
    if (stateRef.current.version === undefined && !await readLatest()) return;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { form, version, poiId } = stateRef.current;
      const changes = changesOf(stateRef.current);
      const now = trimmed(form);
      if (changes.length === 0) {
        onSaved({ ...now, poiId, version });
        return;
      }
      const body = Object.fromEntries(changes.map((field) => [FIELDS[field].column, now[field]]));
      const saved = await updateEntryPoi<{ poiId?: number; version?: number }>(tripId, entryId, dayNum, poiId, { ...body, ...(version !== undefined && { expectedVersion: version }) });
      if (saved.ok) {
        onSaved({ ...now, poiId: saved.data?.poiId ?? poiId, version: saved.data?.version });
        return;
      }
      if (saved.code !== 'STALE_ENTRY' && saved.status !== 404) break;
      if (!await readLatest()) return;
    }
    setFailure(SAVE_FAILED);
  };

  const save = async ({ keepMine = false } = {}) => {
    if (busyRef.current || gone) return;
    if (keepMine) update({ ...stateRef.current, conflicts: [] });
    if (stateRef.current.conflicts.length > 0) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    await send();
    busyRef.current = false;
    setBusy(false);
  };

  return {
    form: state.form,
    setField,
    save,
    busy,
    failure: gone ?? failure,
    dirty: changesOf(state).length > 0,
    canSave: changesOf(state).length > 0 && !gone,
    conflictLabels: state.conflicts.map((field) => FIELDS[field].label),
  };
}
