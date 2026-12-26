import type { SaveFailure } from './cardSaveFailure';
import { pick } from './offline/fieldMerge';

export type CardValues = {
  time: { start: string; end: string };
  note: { note: string };
};
export type CardField = keyof CardValues;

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
  failure: SaveFailure;
  dismissNotice: () => void;
}

const edits = new Map<string, UnsavedEdit>();
const savedTurns = new Map<string, Record<string, number>>();
const takenTurns = new Map<string, Record<string, number>>();
const listeners = new Set<() => void>();
let owner: string | null | undefined;
let session = 0;
let lastTurn = 0;

const keyOf = ({ tripId, entryId, field, poiId }: EditTarget) => `${field}:${entryId}:${poiId ?? ''}:${tripId}`;
const notify = () => listeners.forEach((listener) => listener());

function clear(): void {
  session += 1;
  for (const edit of edits.values()) edit.dismissNotice();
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
  if (!edits.delete(key)) return;
  takenTurns.set(key, withLatest(takenTurns.get(key), edit.turns));
  edit.dismissNotice();
  notify();
}

export const unsavedEdits = {
  session: () => session,
  setOwner(next: string | null): void {
    if (owner !== undefined && owner !== next) clear();
    owner = next;
  },
  clear,
  nextTurn: () => (lastTurn += 1),
  keep({ base, mine, turns, failure, ...target }: Omit<UnsavedEdit, 'dismissNotice'>, announce: () => () => void): void {
    const key = keyOf(target);
    const kept = edits.get(key);
    const isOutdated = (f: string) => turns[f]! <= Math.max(kept?.turns[f] ?? 0, savedTurns.get(key)?.[f] ?? 0) || turns[f]! < (takenTurns.get(key)?.[f] ?? 0);
    const fields = Object.keys(mine).filter((f) => !isOutdated(f));
    if (fields.length === 0) return;
    kept?.dismissNotice();
    edits.set(key, {
      ...target,
      failure,
      base: { ...kept?.base, ...pick(base, fields) },
      mine: { ...kept?.mine, ...pick(mine, fields) },
      turns: { ...kept?.turns, ...pick(turns, fields) },
      dismissNotice: announce(),
    });
    notify();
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
  first: (): UnsavedEdit | undefined => edits.values().next().value,
  ofTrip: (tripId: string) => [...edits.values()].filter((edit) => edit.tripId === tripId),
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
