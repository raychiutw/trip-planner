import type { SaveFailure } from './cardSaveFailure';
import { pick } from './offline/fieldMerge';

export type CardValues = {
  time: { start: string; end: string };
  note: { note: string };
};
export type CardField = keyof CardValues;
export const CARD_FIELD_LABELS: Record<CardField, string> = { time: '時間', note: '備註' };

export interface EditTarget<F extends CardField = CardField> {
  tripId: string;
  entryId: number;
  field: F;
  poiId?: number | null;
}

export interface EditDraft<F extends CardField = CardField> {
  base: Partial<CardValues[F]>;
  mine: Partial<CardValues[F]>;
  turns: Record<string, number>;
}

export interface UnsavedEdit<F extends CardField = CardField> extends EditTarget<F>, EditDraft<F> {
  name?: string;
  failure: SaveFailure;
}

type Announce = (edit: UnsavedEdit) => () => void;

interface KeptEdit extends UnsavedEdit {
  announce: Announce;
  dismissNotice: () => void;
}

const edits = new Map<string, KeptEdit>();
const savedTurns = new Map<string, Record<string, number>>();
const takenTurns = new Map<string, Record<string, number>>();
const presenters = new Set<(edit: UnsavedEdit) => boolean>();
const listeners = new Set<() => void>();
let owner: string | null | undefined;
let lastTurn = 0;
let clearedTurn = 0;
let timesCleared = 0;
const clearTasks = new Set<() => void>();

const keyOf = ({ tripId, entryId, field, poiId }: EditTarget) => `${field}:${entryId}:${poiId ?? ''}:${tripId}`;
const isPresented = (edit: UnsavedEdit) => [...presenters].some((covers) => covers(edit));
const notify = () => listeners.forEach((listener) => listener());

function clear(): void {
  clearedTurn = lastTurn;
  timesCleared += 1;
  for (const edit of edits.values()) edit.dismissNotice();
  clearTasks.forEach((task) => task());
  clearTasks.clear();
  edits.clear();
  savedTurns.clear();
  takenTurns.clear();
  notify();
}

function withLatest(before: Record<string, number> = {}, turns: Record<string, number>): Record<string, number> {
  return { ...before, ...Object.fromEntries(Object.entries(turns).map(([f, turn]) => [f, Math.max(turn, before[f] ?? 0)])) };
}

function take(edit: UnsavedEdit): void {
  const key = keyOf(edit);
  const kept = edits.get(key);
  if (!kept) return;
  edits.delete(key);
  takenTurns.set(key, withLatest(takenTurns.get(key), edit.turns));
  kept.dismissNotice();
  notify();
}

export const unsavedEdits = {
  isFromBeforeClear: (turns: Record<string, number>) => Object.values(turns).every((turn) => turn <= clearedTurn),
  hasAnyFromBeforeClear: (turns: Record<string, number>) => Object.values(turns).some((turn) => turn <= clearedTurn),
  timesCleared: () => timesCleared,
  onClear: (task: () => void): void => { clearTasks.add(task); },
  setOwner(next: string | null): void {
    if (owner !== undefined && owner !== next) clear();
    owner = next;
  },
  clear,
  nextTurn: () => (lastTurn += 1),
  keep({ base, mine, turns, failure, ...target }: UnsavedEdit, announce: Announce): void {
    const key = keyOf(target);
    const kept = edits.get(key);
    const isOutdated = (f: string) => turns[f]! <= clearedTurn || turns[f]! <= Math.max(kept?.turns[f] ?? 0, savedTurns.get(key)?.[f] ?? 0) || turns[f]! < (takenTurns.get(key)?.[f] ?? 0);
    const fields = Object.keys(mine).filter((f) => !isOutdated(f));
    if (fields.length === 0) return;
    kept?.dismissNotice();
    const edit = {
      ...target,
      failure,
      base: { ...kept?.base, ...pick(base, fields) },
      mine: { ...kept?.mine, ...pick(mine, fields) },
      turns: { ...kept?.turns, ...pick(turns, fields) },
    };
    edits.set(key, { ...edit, announce, dismissNotice: isPresented(edit) ? () => undefined : announce(edit) });
    notify();
  },
  rewrite<F extends CardField>(edit: UnsavedEdit<F>, mine: Partial<CardValues[F]>): void {
    const key = keyOf(edit);
    const kept = edits.get(key);
    if (!kept) return;
    lastTurn += 1;
    edits.set(key, { ...kept, mine: { ...kept.mine, ...mine }, turns: { ...kept.turns, ...Object.fromEntries(Object.keys(mine).map((f) => [f, lastTurn])) } });
    notify();
  },
  present(covers: (edit: UnsavedEdit) => boolean, failure?: SaveFailure): (returningTo?: Pick<EditTarget, 'tripId' | 'entryId'>) => void {
    presenters.add(covers);
    for (const edit of edits.values()) if (covers(edit)) edit.dismissNotice();
    return (returningTo) => {
      presenters.delete(covers);
      const isReturning = (edit: UnsavedEdit) => edit.tripId === returningTo?.tripId && edit.entryId === returningTo.entryId;
      for (const [key, edit] of edits) {
        if (covers(edit) && !isPresented(edit) && !isReturning(edit)) edits.set(key, { ...edit, dismissNotice: edit.announce(failure ? { ...edit, failure } : edit) });
      }
      notify();
    };
  },
  saved(target: EditTarget, turns: Record<string, number>): void {
    const key = keyOf(target);
    savedTurns.set(key, withLatest(savedTurns.get(key), turns));
    const kept = edits.get(key);
    if (!kept) return;
    const left = Object.keys(kept.mine).filter((f) => !(f in turns) || kept.turns[f]! > turns[f]!);
    if (left.length === 0) {
      take(kept);
      return;
    }
    edits.set(key, { ...kept, mine: pick(kept.mine, left) });
    notify();
  },
  peek: <F extends CardField>(target: EditTarget<F>) => edits.get(keyOf(target)) as UnsavedEdit<F> | undefined,
  take,
  ofReplacedPoi: <F extends CardField>({ tripId, entryId, field, poiId }: EditTarget<F>) => (poiId == null ? undefined
    : [...edits.values()].find((edit) => edit.tripId === tripId && edit.entryId === entryId && edit.field === field && edit.poiId !== poiId) as UnsavedEdit<F> | undefined),
  any: () => edits.size > 0,
  count: () => edits.size,
  first: (): UnsavedEdit | undefined => edits.values().next().value,
  ofTrip: (tripId: string) => [...edits.values()].filter((edit) => edit.tripId === tripId),
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
