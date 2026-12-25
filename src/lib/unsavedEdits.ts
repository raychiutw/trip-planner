import type { Fields } from './offline/fieldMerge';

export type CardField = 'time' | 'note';

export interface UnsavedEdit {
  tripId: string;
  entryId: number;
  field: CardField;
  poiId?: number | null;
  base: Fields;
  mine: Fields;
  error: string;
  dismissNotice?: () => void;
}

const edits = new Map<string, UnsavedEdit>();
const listeners = new Set<() => void>();
let owner: string | null | undefined;
let session = 0;

const keyOf = ({ tripId, entryId, field }: Pick<UnsavedEdit, 'tripId' | 'entryId' | 'field'>) => `${field}:${entryId}:${tripId}`;
const notify = () => listeners.forEach((listener) => listener());

function clear(): void {
  session += 1;
  for (const edit of edits.values()) edit.dismissNotice?.();
  edits.clear();
  notify();
}

export const unsavedEdits = {
  session: () => session,
  setOwner(next: string | null): void {
    if (owner !== undefined && owner !== next) clear();
    owner = next;
  },
  clear,
  keep(edit: UnsavedEdit): void {
    edits.set(keyOf(edit), edit);
    notify();
  },
  peek: (key: Pick<UnsavedEdit, 'tripId' | 'entryId' | 'field'>) => edits.get(keyOf(key)),
  take(edit: UnsavedEdit): void {
    if (!edits.delete(keyOf(edit))) return;
    edit.dismissNotice?.();
    notify();
  },
  ofTrip: (tripId: string) => [...edits.values()].filter((edit) => edit.tripId === tripId),
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
