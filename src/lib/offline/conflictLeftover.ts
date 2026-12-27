import type { ConflictAwareSpec } from './conflictSpec';
import type { ConflictRecord } from './conflictStore';
import { baseVersion, changedFields, earlierFields, splitBySave, stampedConflict, unsentFields, type StampedEdit } from './editHistory';
import { asFields, pick, sameValue } from './fieldMerge';
import type { NewQueuedOp } from './queueStore';
import { rebaseOnto } from './rebase';
import { versionOf, withoutVersion } from './rowVersion';

type Leftover = { keep: ConflictRecord } | { send: NewQueuedOp } | 'empty';
const groupOf = (f: string, spec?: ConflictAwareSpec) => spec?.rebase?.fieldGroups?.find((g) => g.includes(f)) ?? [f];

function leftover(record: ConflictRecord, rest: ConflictRecord & StampedEdit, spec?: ConflictAwareSpec): Leftover {
  const left = changedFields(rest);
  if (left.length === 0) return 'empty';
  const unsent = rest.theirs ? unsentFields(rest, rest.theirs) : left;
  const mine = { ...rest.base, ...withoutVersion(rest.body) };
  const typed = asFields(rest.body) ?? {};
  const stillClashes = (unit: readonly string[]) => unit.some((f) => f in typed) && unit.some((f) => !sameValue(mine[f], rest.theirs?.[f]));
  const fields = record.fields.filter((f) => stillClashes(groupOf(f, spec)));
  if (rest.theirs && record.fields.length > 0 && fields.length === 0) {
    if (unsent.length === 0) return 'empty';
    const { type, method, path, args, entered, typedOn } = rest;
    return { send: { type, method, path, args, entered, typedOn, ...rebaseOnto(rest, unsent, rest.theirs) } };
  }
  return { keep: { ...rest, fields } };
}

export function withoutSaved(record: ConflictRecord, saved: StampedEdit, spec?: ConflictAwareSpec, written: readonly string[] = []): Leftover | null {
  const edit = stampedConflict(record);
  const isReplaced = (unit: readonly string[]) => {
    if (!unit.some((f) => written.includes(f)) || !record.theirs || !saved.base || !unit.some((f) => record.fields.includes(f)) || unit.some((f) => saved.unseen?.includes(f) || record.earlier?.includes(f))) return false;
    const [seen, asked] = [baseVersion(saved), versionOf(record.theirs.version)];
    return (seen !== null && asked !== null && seen >= asked) || unit.every((f) => sameValue(saved.base![f], record.theirs![f]));
  };
  const { body, settled, reopened, earlier } = splitBySave(edit, saved, spec?.rebase?.fieldGroups ?? [], isReplaced);
  if (settled.length === 0 && (reopened.length === 0 || !record.theirs)) return null;
  const theirs = record.theirs && { ...record.theirs, ...pick(withoutVersion(saved.body), changedFields(saved)) };
  const marked = { ...edit, body, theirs, earlier: earlierFields(record.earlier?.filter((f) => !settled.includes(f)), earlier) };
  return leftover({ ...record, fields: [...new Set([...record.fields, ...(theirs ? reopened : [])])] }, marked, spec);
}

export function withoutFixed(record: ConflictRecord, seen: ConflictRecord, spec?: ConflictAwareSpec): Leftover {
  const fixed = withoutVersion(seen.body);
  const unfixed = (body: unknown) => {
    const now = withoutVersion(body);
    const isFixed = (f: string) => !(f in now) || sameValue(now[f], fixed[f]);
    const left = Object.keys(now).filter((f) => !groupOf(f, spec).every(isFixed));
    return pick(asFields(body) ?? {}, ['expectedVersion', ...left]);
  };
  if (record.kind === 'deleteStale') {
    const undone = record.undone && { ...record.undone, body: unfixed(record.undone.body) };
    return { keep: { ...record, undone: undone && changedFields(undone).length > 0 ? undone : undefined } };
  }
  if (record.method !== 'PATCH') return 'empty';
  return leftover(record, { ...stampedConflict(record), body: unfixed(record.body) }, spec);
}
