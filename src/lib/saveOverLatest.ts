import type { SaveFailure } from './cardSaveFailure';
import { dirtyFields, pick, rebaseMerge, type Fields } from './offline/fieldMerge';

export interface Snapshot<T extends Fields> { fields: T; version?: number }

export type SaveOutcome<T extends Fields> =
  | { ok: true; saved: Snapshot<T>; recompute: Promise<boolean> }
  | { ok: false; failure: SaveFailure; latest?: Snapshot<T>; clashes: (keyof T)[] };

export type SendResult = { ok: true; data?: { version?: number }; recompute: Promise<boolean> } | { ok: false; failure: SaveFailure };

export type Send<T extends Fields> = (changes: Partial<T>, all: T, seen: Snapshot<T>) => Promise<SendResult>;

const changedFrom = <T extends Fields>(before: T, mine: Partial<T>) => pick<unknown>(mine, dirtyFields(before, mine)) as Partial<T>;

export async function saveOverLatest<T extends Fields>(seen: Snapshot<T>, mine: Partial<T>, send: Send<T>, readLatest: () => Promise<Snapshot<T>>): Promise<SaveOutcome<T>> {
  const wanted = changedFrom(seen.fields, mine);
  let from = seen;
  for (let attempt = 0; ; attempt += 1) {
    const latest = attempt > 0 ? from : undefined;
    const changes = changedFrom(from.fields, wanted);
    if (Object.keys(changes).length === 0) return { ok: true, saved: from, recompute: Promise.resolve(true) };
    const all = { ...from.fields, ...changes };
    const result = await send(changes, all, from);
    if (result.ok) return { ok: true, saved: { fields: all, version: result.data?.version ?? from.version }, recompute: result.recompute };
    const { failure } = result;
    if (failure.kind !== 'stale') return { ok: false, failure, latest, clashes: [] };
    let theirs: Snapshot<T>;
    try {
      theirs = await readLatest();
    } catch {
      return { ok: false, failure, latest, clashes: [] };
    }
    const clashes = rebaseMerge(from.fields, changes, theirs.fields);
    if (clashes.length > 0 || attempt === 1) return { ok: false, failure, latest: theirs, clashes };
    from = theirs;
  }
}
