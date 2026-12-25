import type { ConflictAwareSpec } from './conflictSpec';
import type { ConflictRecord } from './conflictStore';
import { changedFields, dropOlder, stampedConflict, unsentFields, type StampedEdit } from './editHistory';
import { pick, sameValue, type Fields } from './fieldMerge';
import type { NewQueuedOp } from './queueStore';
import { asFields, withoutVersion } from './rowVersion';

type Leftover = { keep: ConflictRecord } | { send: NewQueuedOp } | 'empty';
const groupOf = (f: string, spec?: ConflictAwareSpec) => spec?.rebase?.fieldGroups?.find((g) => g.includes(f)) ?? [f];

function leftover(record: ConflictRecord, rest: ConflictRecord & StampedEdit, spec?: ConflictAwareSpec): Leftover {
  const left = changedFields(rest);
  if (left.length === 0) return 'empty';
  const clashing = rest.theirs ? unsentFields(rest, rest.theirs) : left;
  const fields = record.fields.filter((f) => groupOf(f, spec).some((g) => clashing.includes(g)));
  const { type, method, path, args, body, base, entered } = rest;
  if (record.fields.length > 0 && fields.length === 0) return { send: { type, method, path, args, body, base: base ?? undefined, entered } };
  return { keep: { ...rest, fields } };
}

export function withoutSaved(record: ConflictRecord, saved: StampedEdit, spec?: ConflictAwareSpec): Leftover | null {
  const rest = dropOlder(stampedConflict(record), saved);
  if (!rest || rest === 'empty') return rest;
  const settled = Object.keys(withoutVersion(record.body)).filter((f) => !(f in (rest.body as Fields)));
  const theirs = record.theirs && { ...record.theirs, ...pick(withoutVersion(saved.body), settled) };
  return leftover(record, { ...rest, theirs }, spec);
}

export function withoutFixed(record: ConflictRecord, seen: ConflictRecord, spec?: ConflictAwareSpec): Leftover {
  if (record.method !== 'PATCH') return 'empty';
  const now = withoutVersion(record.body);
  const fixed = withoutVersion(seen.body);
  const isFixed = (f: string) => !(f in now) || sameValue(now[f], fixed[f]);
  const left = Object.keys(now).filter((f) => !groupOf(f, spec).every(isFixed));
  return leftover(record, { ...stampedConflict(record), body: pick(asFields(record.body) ?? {}, ['expectedVersion', ...left]) }, spec);
}
