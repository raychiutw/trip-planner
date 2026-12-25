import type { ConflictRecord, NewConflict } from './conflictStore';
import { dirtyFields, pick, rebaseMerge, sameValue, type Fields } from './fieldMerge';
import type { EnteredAt, NewQueuedOp, QueuedOp } from './queueStore';
import { asFields, versionOf, withoutVersion } from './rowVersion';

export type Edit = Pick<QueuedOp, 'body'> & { base?: Fields | null };
export type StampedEdit = Edit & { entered: EnteredAt };
type HistoryEdit = StampedEdit & Pick<NewQueuedOp, 'refusedAt'>;

export function withEntered<T extends { body?: unknown; entered?: EnteredAt }>(item: T, fallback: number): T & { entered: EnteredAt } {
  return { ...item, entered: Object.fromEntries(Object.keys(withoutVersion(item.body)).map((f) => [f, item.entered?.[f] ?? fallback])) };
}

export const stampedOp = (op: QueuedOp) => withEntered(op, Date.parse(op.createdAt) || 0);
export const stampedConflict = (c: ConflictRecord) => withEntered(c, c.id);
export const refusalOf = (c: NewConflict) => versionOf(c.theirs?.version) ?? undefined;
export const recordedEdit = (c: ConflictRecord): HistoryEdit => ({ ...stampedConflict(c), refusedAt: refusalOf(c) });
export const undoneEdit = (undone: NewQueuedOp | undefined): HistoryEdit[] => (undone ? [withEntered(undone, 0)] : []);

export function changedFields({ body, base }: Edit): string[] {
  const ours = withoutVersion(body);
  return base ? dirtyFields(base, ours) : Object.keys(ours);
}

export function unsentFields(edit: Edit, theirs: Fields): string[] {
  const ours = withoutVersion(edit.body);
  return changedFields(edit).filter((f) => !sameValue(ours[f], theirs[f]));
}

const seenVersion = (e: HistoryEdit) => versionOf(e.base?.version) ?? versionOf(asFields(e.body)?.expectedVersion);

function sawRefusal(edit: HistoryEdit, previous: HistoryEdit): boolean {
  const seen = seenVersion(edit);
  return previous.refusedAt !== undefined && seen !== null && seen >= previous.refusedAt;
}

function latestOf(edits: readonly HistoryEdit[], field: string): HistoryEdit | undefined {
  return edits.filter((e) => field in e.entered).reduce<HistoryEdit | undefined>((latest, e) => (latest && latest.entered[field]! > e.entered[field]! ? latest : e), undefined);
}

function startOf(edits: readonly HistoryEdit[], edit: HistoryEdit, field: string): Fields {
  const at = edit.entered[field] ?? Math.max(...Object.values(edit.entered));
  const index = edits.indexOf(edit);
  const earlier = edits.filter((e, i) => e !== edit && (e.entered[field]! < at || (e.entered[field] === at && i < index)));
  const previous = latestOf(earlier, field);
  const start = pick(edit.base ?? {}, [field]);
  const follows = !!previous && (!(field in start) || (!sawRefusal(edit, previous) && sameValue(start[field], (previous.body as Fields)[field])));
  return follows ? startOf(earlier, previous, field) : start;
}

export function combineEdits(edits: readonly HistoryEdit[], theirs: Fields | null = null, groups: readonly (readonly string[])[] = []): StampedEdit {
  const body: Fields = {};
  const entered: EnteredAt = {};
  const latest: Record<string, HistoryEdit> = {};
  for (const f of new Set(edits.flatMap((e) => Object.keys(e.entered)))) {
    latest[f] = latestOf(edits, f)!;
    body[f] = (latest[f].body as Fields)[f];
    entered[f] = latest[f].entered[f]!;
  }
  const original = edits.find((e) => e.base)?.base;
  if (!original) return { body, base: null, entered };

  const base = { ...original };
  const restart = (fields: Fields, replaced: readonly string[]) => {
    for (const f of replaced) delete base[f];
    Object.assign(base, fields);
  };
  for (const f of Object.keys(body)) restart(startOf(edits, latest[f]!, f), [f]);
  for (const group of groups) {
    const touched = group.filter((f) => f in body).sort((a, b) => entered[a]! - entered[b]!);
    if (touched.length === 0) continue;
    const starts = touched.map((f) => Object.assign({}, ...group.map((g) => startOf(edits, latest[f]!, g))) as Fields);
    restart(pick(starts[starts.length - 1]!, group.filter((f) => !(f in body))), []);
    const clashes = (from: Fields) => rebaseMerge(from, pick(body, group), theirs!, [group]).length > 0;
    const clashing = theirs && !clashes(base) && starts.find((start) => clashes({ ...base, ...start }));
    if (clashing) restart(clashing, group);
  }
  return { body, base, entered };
}

export function dropOlder<T extends StampedEdit>(edit: T, saved: StampedEdit): T | 'empty' | null {
  const now = withoutVersion(saved.body);
  const ours = asFields(edit.body) ?? {};
  const settled = changedFields(saved).filter((f) => f in ours && edit.entered[f]! < saved.entered[f]!);
  if (settled.length === 0) return null;
  const body = pick(ours, Object.keys(ours).filter((f) => !settled.includes(f)));
  const base = edit.base && { ...edit.base, ...pick(now, settled) };
  return changedFields({ body, base }).length === 0 ? 'empty' : { ...edit, body, base };
}
