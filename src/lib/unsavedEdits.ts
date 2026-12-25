import type { SaveFailure } from './cardSaveFailure';
import { pick, type Fields } from './offline/fieldMerge';
import { routes } from './routes';

export type CardField = 'time' | 'note';

export interface EditTarget {
  tripId: string;
  entryId: number;
  field: CardField;
  poiId?: number | null;
}

export interface UnsavedEdit extends EditTarget {
  base: Fields;
  mine: Fields;
  failure: SaveFailure;
  turns: Record<string, number>;
  dismissNotice: () => void;
}

const edits = new Map<string, UnsavedEdit>();
const savedTurns = new Map<string, Record<string, number>>();
const listeners = new Set<() => void>();
let owner: string | null | undefined;
let session = 0;
let lastTurn = 0;

const keyOf = ({ tripId, entryId, field, poiId }: EditTarget) => `${field}:${entryId}:${poiId ?? ''}:${tripId}`;
const turnsOf = (fields: readonly string[], turn: number) => Object.fromEntries(fields.map((f) => [f, turn]));
const notify = () => listeners.forEach((listener) => listener());

function clear(): void {
  session += 1;
  for (const edit of edits.values()) edit.dismissNotice();
  edits.clear();
  savedTurns.clear();
  notify();
}

function take(edit: UnsavedEdit): void {
  if (!edits.delete(keyOf(edit))) return;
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
  keep({ base, mine, failure, ...target }: Omit<UnsavedEdit, 'turns' | 'dismissNotice'>, turn: number, announce: () => () => void): void {
    const key = keyOf(target);
    const kept = edits.get(key);
    const fields = Object.keys(mine).filter((f) => turn > Math.max(kept?.turns[f] ?? 0, savedTurns.get(key)?.[f] ?? 0));
    if (fields.length === 0) return;
    kept?.dismissNotice();
    edits.set(key, {
      ...target,
      failure,
      base: { ...kept?.base, ...pick(base, fields) },
      mine: { ...kept?.mine, ...pick(mine, fields) },
      turns: { ...kept?.turns, ...turnsOf(fields, turn) },
      dismissNotice: announce(),
    });
    notify();
  },
  saved(target: EditTarget, fields: readonly string[], turn: number): void {
    const key = keyOf(target);
    savedTurns.set(key, { ...savedTurns.get(key), ...turnsOf(fields, turn) });
    const kept = edits.get(key);
    if (!kept) return;
    const left = Object.keys(kept.mine).filter((f) => !fields.includes(f) || kept.turns[f]! > turn);
    if (left.length === 0) {
      take(kept);
      return;
    }
    edits.set(key, { ...kept, mine: pick(kept.mine, left) });
    notify();
  },
  peek: (target: EditTarget) => edits.get(keyOf(target)),
  take,
  ofReplacedPoi: ({ tripId, entryId, field, poiId }: EditTarget) => (poiId == null ? undefined
    : [...edits.values()].find((edit) => edit.tripId === tripId && edit.entryId === entryId && edit.field === field && edit.poiId !== poiId)),
  any: () => edits.size > 0,
  first: (): UnsavedEdit | undefined => edits.values().next().value,
  placeOf: ({ tripId, entryId }: EditTarget): [string, { state: { scrollAnchor: string } }] => [
    `${routes.tripsSelected(tripId)}&focus=${entryId}`,
    { state: { scrollAnchor: `entry-${entryId}` } },
  ],
  ofTrip: (tripId: string) => [...edits.values()].filter((edit) => edit.tripId === tripId),
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
