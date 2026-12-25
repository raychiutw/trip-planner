import type { MutationResult } from './entryMutations';
import type { SaveFailure } from './cardSaveFailure';
import { dirtyFields, pick, rebaseMerge, type Fields } from './offline/fieldMerge';

export interface Snapshot { fields: Fields; version?: number }

export type SaveOutcome =
  | { ok: true; saved: Snapshot; recompute: Promise<boolean> }
  | { ok: false; failure: SaveFailure; latest?: Snapshot; clashes: string[] };

export type Send = (changes: Fields, all: Fields, seen: Snapshot) => Promise<MutationResult<{ version?: number }>>;

export async function saveOverLatest(seen: Snapshot, mine: Fields, send: Send, readLatest: () => Promise<Snapshot>): Promise<SaveOutcome> {
  const wanted = pick(mine, dirtyFields(seen.fields, mine));
  let from = seen;
  for (let attempt = 0; ; attempt += 1) {
    const latest = attempt > 0 ? from : undefined;
    const changes = pick(wanted, dirtyFields(from.fields, wanted));
    if (Object.keys(changes).length === 0) return { ok: true, saved: from, recompute: Promise.resolve(true) };
    const all = { ...from.fields, ...changes };
    const result = await send(changes, all, from);
    if (result.ok) return { ok: true, saved: { fields: all, version: result.data?.version ?? from.version }, recompute: result.recompute };
    if (result.code !== 'STALE_ENTRY') return { ok: false, failure: result, latest, clashes: [] };
    let theirs: Snapshot;
    try {
      theirs = await readLatest();
    } catch {
      return { ok: false, failure: result, latest, clashes: [] };
    }
    const clashes = rebaseMerge(from.fields, changes, theirs.fields);
    if (clashes.length > 0 || attempt === 1) return { ok: false, failure: result, latest: theirs, clashes };
    from = theirs;
  }
}
