import { useCallback, useRef, useState } from 'react';
import { typedApi, unwrap } from '../lib/api/typed';
import { updateEntry } from '../lib/entryMutations';
import { getReadCache } from '../lib/offline';
import { pick } from '../lib/offline/conflicts';
import { dirtyFields, rebaseMerge, type Fields } from '../lib/offline/fieldMerge';
import { entryKey, stopBase } from '../lib/offline/tripOfflineOps';
import { noticeRecompute } from '../lib/recomputeNotice';

export interface StopForm {
  startTime: string;
  endTime: string;
  description: string;
}

export interface StopVersion extends Partial<Record<keyof StopForm, string | null>> {
  version?: number;
  master?: { name?: string | null } | null;
}

interface State {
  title: string | undefined;
  form: StopForm;
  base: StopForm;
  version: number | undefined;
  conflicts: (keyof StopForm)[];
}

const FIELDS: Record<keyof StopForm, { label: string; column: string }> = {
  startTime: { label: '開始時間', column: 'start_time' },
  endTime: { label: '結束時間', column: 'end_time' },
  description: { label: '說明', column: 'description' },
};
const FIELD_KEYS = Object.keys(FIELDS) as (keyof StopForm)[];
const EMPTY: StopForm = { startTime: '', endTime: '', description: '' };
const SAVE_FAILED = '停留點沒有存到，輸入的內容還在。可以再試一次。';

const changesOf = ({ form, base }: Pick<State, 'form' | 'base'>) => dirtyFields({ ...base }, { ...form }) as (keyof StopForm)[];
const endsBeforeStart = ({ startTime, endTime }: StopForm) => !!startTime && !!endTime && startTime >= endTime;

const formFields = (columns: Fields): Partial<StopForm> => Object.fromEntries(
  FIELD_KEYS.filter((field) => FIELDS[field].column in columns).map((field) => [field, String(columns[FIELDS[field].column] ?? '')]),
);

const fetchStop = async <T extends StopVersion>(tripId: string, entryId: number) =>
  unwrap(await typedApi.get('/api/trips/{id}/entries/{eid}', { path: { id: tripId, eid: String(entryId) } })) as unknown as T;

export function readStop<T extends StopVersion>(tripId: string, entryId: number): Promise<T> {
  return getReadCache().read(entryKey(tripId, entryId), () => fetchStop<T>(tripId, entryId));
}

export function useStopForm(tripId: string, entryId: number, dayNum: number | null) {
  const [state, setState] = useState<State>({ title: undefined, form: EMPTY, base: EMPTY, version: undefined, conflicts: [] });
  const stateRef = useRef(state);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [failure, setFailure] = useState<{ message: string; retry: boolean } | null>(null);
  const [deleted, setDeleted] = useState(false);

  const update = useCallback((next: State) => {
    const conflicts = next.conflicts.filter((field) => next.form[field] !== next.base[field]);
    stateRef.current = { ...next, conflicts };
    setState(stateRef.current);
  }, []);

  const setField = (field: keyof StopForm) => (value: string) => {
    const now = stateRef.current;
    update({ ...now, form: { ...now.form, [field]: value } });
  };

  const restore = useCallback((body: Fields, original?: Fields | null) => {
    const now = stateRef.current;
    const ours = formFields(body);
    const before = original ? formFields(original) : {};
    const mine = pick(ours, dirtyFields(before, ours));
    update({
      ...now,
      form: { ...now.form, ...mine },
      conflicts: [...now.conflicts, ...rebaseMerge(before, mine, { ...now.base }) as (keyof StopForm)[]],
    });
  }, [update]);

  const accept = useCallback((stop: StopVersion) => {
    const { form, base, conflicts } = stateRef.current;
    const theirs: StopForm = { startTime: stop.startTime ?? '', endTime: stop.endTime ?? '', description: stop.description ?? '' };
    const clashing = new Set<string>([...conflicts, ...rebaseMerge({ ...base }, { ...form }, { ...theirs })]);
    update({
      title: stop.master?.name ?? undefined,
      form: { ...theirs, ...pick({ ...form }, changesOf({ form, base })) },
      base: theirs,
      version: stop.version,
      conflicts: FIELD_KEYS.filter((field) => clashing.has(field)),
    });
  }, [update]);

  const send = async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { title, form, base, version } = stateRef.current;
      const changes = changesOf({ form, base });
      if (changes.length === 0) return true;
      const body = Object.fromEntries(changes.map((field) => [FIELDS[field].column, form[field].trim() ? form[field] : null]));
      const result = await updateEntry(tripId, entryId, dayNum, { ...body, ...(version !== undefined && { expectedVersion: version }) }, { queueWhenOffline: true, base: stopBase({ title, ...base }) });
      if (result.ok) {
        noticeRecompute(result.recompute);
        return true;
      }
      if (result.status === 404) {
        setDeleted(true);
        setFailure({ message: '此停留點已被刪除，無法再儲存；你的修改仍保留。', retry: false });
        return false;
      }
      if (result.code !== 'STALE_ENTRY') break;
      try {
        accept(await fetchStop(tripId, entryId));
      } catch {
        setFailure({ message: '無法載入最新版本；你的修改仍保留。', retry: true });
        return false;
      }
      if (stateRef.current.conflicts.length > 0) return false;
      if (endsBeforeStart(stateRef.current.form)) {
        setFailure({ message: '已載入最新資料；你的修改已保留。', retry: false });
        return false;
      }
    }
    setFailure({ message: SAVE_FAILED, retry: true });
    return false;
  };

  const save = async ({ keepMine = false } = {}): Promise<boolean> => {
    if (savingRef.current || deleted || endsBeforeStart(stateRef.current.form)) return false;
    if (keepMine) update({ ...stateRef.current, conflicts: [] });
    if (stateRef.current.conflicts.length > 0) return false;
    savingRef.current = true;
    setSaving(true);
    setFailure(null);
    try {
      return await send();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return {
    form: state.form,
    saved: state.base,
    setField,
    accept,
    restore,
    save,
    saving,
    failure,
    deleted,
    dirty: changesOf(state).length > 0,
    endBeforeStart: endsBeforeStart(state.form),
    conflictLabels: state.conflicts.map((field) => FIELDS[field].label).join('、'),
  };
}
