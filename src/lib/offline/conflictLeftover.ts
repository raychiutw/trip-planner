import type { ConflictAwareSpec } from './conflictSpec';
import type { ConflictRecord } from './conflictStore';
import { baseVersion, changedFields, combineEdits, earlierFields, splitBySave, stampedConflict, unitsOf, unsentFields, withEntered, type StampedEdit } from './editHistory';
import { asFields, dirtyFields, pick, sameValue, type Fields } from './fieldMerge';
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

export function refixedBody(fixed: Fields, opened: Fields, missed: readonly StampedEdit[], spec?: ConflictAwareSpec): Fields {
  const typedLast = Math.max(0, ...missed.flatMap((e) => Object.values(e.entered))) + 1;
  const refixed = withEntered({ body: pick(fixed, dirtyFields(opened, fixed)), base: opened }, typedLast);
  const { body, base } = combineEdits([...missed, refixed], spec?.rebase);
  const units = unitsOf(Object.keys(body as Fields), spec?.rebase?.fieldGroups ?? []).flat();
  return { ...fixed, ...pick(base ?? {}, units), ...(body as Fields) };
}

export function withoutFixedCreate(record: ConflictRecord, seen: ConflictRecord, refixed: Fields | undefined, editType: string, spec?: ConflictAwareSpec): Leftover {
  const opened = asFields(seen.body) ?? {};
  const now = asFields(record.body) ?? {};
  const missed = withEntered({ body: pick(now, dirtyFields(opened, now)), base: { ...opened, version: 0 } }, 0);
  const fixed = refixed ?? opened;
  const wanted = refixedBody(fixed, opened, [missed], spec);
  const left = dirtyFields(fixed, wanted);
  if (left.length === 0) return 'empty';
  const unseen = unitsOf(left, spec?.rebase?.fieldGroups ?? []).filter((unit) => unit.some((f) => left.includes(f) && !(f in (record.entered ?? {})))).flat();
  const { path, args } = record;
  return { send: { type: editType, method: 'PATCH', path, args, body: { ...pick(wanted, left), expectedVersion: 0 }, base: { ...fixed, version: 0 }, entered: Object.fromEntries(left.map((f) => [f, record.entered?.[f] ?? 0])), unseen, earlier: earlierFields(unseen) } };
}

export function withoutGivenUp(undone: NewQueuedOp, givenUp: ConflictRecord, fields: readonly string[], spec?: ConflictAwareSpec): NewQueuedOp | undefined {
  const edit = withEntered(undone, 0);
  const { entered } = stampedConflict(givenUp);
  const typed = changedFields(edit);
  const units = unitsOf(fields, spec?.rebase?.fieldGroups ?? []).map((unit) => unit.filter((f) => typed.includes(f)));
  const isRetyped = (f: string) => (entered[f] ?? -Infinity) >= (edit.entered[f] ?? 0);
  const dropped = units.filter((unit) => unit.every(isRetyped)).flat();
  const asked = givenUp.kind === 'rejected' ? [] : units.flat().filter((f) => !dropped.includes(f));
  const left = typed.filter((f) => !dropped.includes(f));
  if (left.length === 0) return undefined;
  return { ...edit, body: pick(asFields(undone.body) ?? {}, ['expectedVersion', ...left]), entered: pick(edit.entered, left), unseen: [...new Set([...(undone.unseen ?? []).filter((f) => !dropped.includes(f)), ...asked])] };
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
