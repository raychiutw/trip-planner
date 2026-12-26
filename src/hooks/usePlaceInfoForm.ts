import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { updateEntryPoi } from '../lib/entryMutations';
import { dirtyFields, pick, rebaseMerge } from '../lib/offline/fieldMerge';
import type { StopPlace } from '../components/trip/StopPlaces';
import { fetchStop, type StopVersion } from './useStopForm';

export interface PlaceInfo {
  type: string;
  reservation: string;
  note: string;
}

type PlaceRow = Pick<StopPlace, 'poiId' | 'type' | 'reservation' | 'note' | 'version'>;
type PlacesOfStop = StopVersion & { master?: Partial<PlaceRow> | null; alternates?: Partial<PlaceRow>[] };

interface State {
  form: PlaceInfo;
  base: PlaceInfo;
  version: number | undefined;
  conflicts: (keyof PlaceInfo)[];
}

const FIELDS: Record<keyof PlaceInfo, { label: string; column: string }> = {
  type: { label: '分類', column: 'poi_type' },
  reservation: { label: '訂位資訊', column: 'reservation' },
  note: { label: '備註', column: 'note' },
};
const FIELD_KEYS = Object.keys(FIELDS) as (keyof PlaceInfo)[];
const SAVE_FAILED = '儲存失敗，輸入內容已保留，請重試';
const GONE = '找不到這個地點，可能已經移除或換成別的地點；你的修改仍保留。';

const infoOf = (place: Partial<PlaceRow>): PlaceInfo => ({ type: place.type ?? 'attraction', reservation: place.reservation ?? '', note: place.note ?? '' });
const trimmed = ({ type, reservation, note }: PlaceInfo) => ({ type, reservation: reservation.trim(), note: note.trim() });
const changesOf = ({ form, base }: Pick<State, 'form' | 'base'>) => dirtyFields(trimmed(base), trimmed(form)) as (keyof PlaceInfo)[];

export function usePlaceInfoForm({ tripId, entryId, dayNum, place, onSaved, onStale }: {
  tripId: string;
  entryId: number;
  dayNum: number | null;
  place: StopPlace;
  onSaved: (change: Partial<StopPlace>) => void;
  onStale: () => void;
}) {
  const [state, setState] = useState<State>(() => ({ form: infoOf(place), base: infoOf(place), version: place.version, conflicts: [] }));
  const stateRef = useRef(state);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [gone, setGone] = useState(false);

  const update = useCallback((next: State) => {
    const changes = changesOf(next);
    stateRef.current = { ...next, conflicts: next.conflicts.filter((field) => changes.includes(field)) };
    setState(stateRef.current);
  }, []);

  const accept = useCallback((latest: Partial<PlaceRow>) => {
    const { form, base, version, conflicts } = stateRef.current;
    if (latest.version === version || (latest.version ?? Infinity) < (version ?? 0)) return;
    const theirs = infoOf(latest);
    const clashing = new Set<string>([...conflicts, ...rebaseMerge(trimmed(base), trimmed(form), trimmed(theirs))]);
    update({
      form: { ...theirs, ...pick({ ...form }, changesOf({ form, base })) },
      base: theirs,
      version: latest.version,
      conflicts: FIELD_KEYS.filter((field) => clashing.has(field)),
    });
  }, [update]);
  useLayoutEffect(() => accept(place), [accept, place]);

  const setField = <K extends keyof PlaceInfo>(field: K, value: PlaceInfo[K]) => {
    setFailure(null);
    update({ ...stateRef.current, form: { ...stateRef.current.form, [field]: value } });
  };

  const send = async (): Promise<string | null> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { form, version } = stateRef.current;
      const changes = changesOf(stateRef.current);
      const now = trimmed(form);
      if (changes.length === 0) {
        onSaved({ ...now, version });
        return null;
      }
      const body = Object.fromEntries(changes.map((field) => [FIELDS[field].column, now[field]]));
      const saved = await updateEntryPoi<{ poiId?: number; version?: number }>(tripId, entryId, dayNum, place.poiId, { ...body, ...(version !== undefined && { expectedVersion: version }) });
      if (saved.ok) {
        onSaved({ ...now, poiId: saved.data?.poiId ?? place.poiId, version: saved.data?.version });
        return null;
      }
      const stale = saved.code === 'STALE_ENTRY';
      if (!stale && saved.status !== 404) return SAVE_FAILED;
      const stop = await fetchStop<PlacesOfStop>(tripId, entryId).catch(() => null);
      if (!stop) return SAVE_FAILED;
      const latest = [stop.master, ...(stop.alternates ?? [])].find((row) => row?.poiId === place.poiId);
      if (!latest) {
        setGone(true);
        onStale();
        return GONE;
      }
      accept(latest);
      if (stateRef.current.conflicts.length > 0) {
        onStale();
        return null;
      }
    }
    return SAVE_FAILED;
  };

  const save = async ({ keepMine = false } = {}) => {
    if (busyRef.current || gone) return;
    if (keepMine) update({ ...stateRef.current, conflicts: [] });
    if (stateRef.current.conflicts.length > 0) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    setFailure(await send());
    busyRef.current = false;
    setBusy(false);
  };

  return {
    form: state.form,
    setField,
    save,
    busy,
    failure,
    dirty: changesOf(state).length > 0,
    canSave: changesOf(state).length > 0 && !gone,
    conflictLabels: state.conflicts.map((field) => FIELDS[field].label),
  };
}
