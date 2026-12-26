import type { ConflictRecord } from './conflictStore';
import { baseVersion, changedFields, stampedOp, unitsOf, withEntered, type FieldGroups, type StampedEdit } from './editHistory';
import { asFields, sameValue, type Fields } from './fieldMerge';
import type { EnteredAt, NewQueuedOp, QueuedOp, SeenVersions } from './queueStore';
import { rowPath, versionOf } from './rowVersion';

interface Shown { value: unknown; before: unknown; isUnseen: boolean; version?: number; enteredAt: number }

function shownFrom(edit: StampedEdit, field: string, version: number | null, isPending: boolean): Shown {
  const typedOn = edit.seenVersions[field];
  const isSameScreen = version === null || typedOn === undefined || version === typedOn || (isPending && version < typedOn);
  return {
    value: (edit.body as Fields)[field],
    before: isSameScreen && edit.base ? edit.base[field] : (edit.body as Fields)[field],
    isUnseen: !isSameScreen || !edit.base || !!edit.unseen?.includes(field),
    version: isSameScreen ? typedOn : version,
    enteredAt: edit.entered[field]!,
  };
}

export function seenOnServer<T extends NewQueuedOp>(op: T, queued: readonly QueuedOp[], records: readonly ConflictRecord[], groups: FieldGroups): T & { seenVersions?: SeenVersions; entered?: EnteredAt } {
  if (!op.base) return { ...op, unseen: [] };
  const row = rowPath(op.path);
  const version = baseVersion(op);
  const pending = queued.filter((q) => q.method === 'PATCH' && q.path === row).map(stampedOp);
  const refused = records.filter((c) => c.method === 'PATCH' && c.path === row);
  const body = { ...asFields(op.body) };
  const base = { ...op.base };
  const entered: EnteredAt = {};
  const unseen: string[] = [];
  const seenVersions: SeenVersions = {};
  const typed = changedFields(op);
  const typedUnits = unitsOf(typed, groups);
  const isOnScreen = (record: ConflictRecord, f: string) => {
    const known = record.theirs ?? record.base;
    const kept = versionOf(record.theirs?.version) ?? baseVersion(record);
    return version !== null && kept !== null && (version > kept || (version === kept && sameValue(known?.[f], op.base![f])));
  };
  for (const f of Object.keys(op.base)) {
    const isShown = (edit: StampedEdit) => f in edit.entered && sameValue((edit.body as Fields)[f], op.base![f]);
    const [waiting] = pending.filter((e) => f in e.entered).slice(-1);
    const [record] = refused.filter((c) => isShown(withEntered(c, c.id)) && !isOnScreen(c, f)).slice(-1);
    const shown = waiting && isShown(waiting) ? shownFrom(waiting, f, version, true) : !waiting && record ? shownFrom(withEntered(record, record.id), f, version, false) : null;
    if (!shown) continue;
    base[f] = shown.before;
    if (shown.isUnseen) unseen.push(f);
    const isUntypedInGroup = !typed.includes(f) && (f in body || typedUnits.some((unit) => unit.includes(f)));
    if (isUntypedInGroup) {
      body[f] = shown.value;
      entered[f] = shown.enteredAt;
    }
    if ((isUntypedInGroup || typed.includes(f)) && shown.version !== undefined) seenVersions[f] = shown.version;
  }
  return { ...op, base, unseen, ...(op.body !== undefined && { body }), entered: { ...entered, ...op.entered }, seenVersions: { ...seenVersions, ...op.seenVersions } };
}

export function inCurrentFormat(queued: readonly QueuedOp[], records: readonly ConflictRecord[], groupsOf: (type: string) => FieldGroups): QueuedOp[] {
  const adopted: QueuedOp[] = [];
  for (const op of queued) {
    if (op.unseen || (op.method !== 'PATCH' && op.method !== 'DELETE')) {
      adopted.push(op);
      continue;
    }
    const { entered } = stampedOp(op);
    const seen: QueuedOp = seenOnServer<QueuedOp>({ ...op, entered: undefined }, adopted, records, groupsOf(op.type));
    adopted.push({ ...seen, entered: { ...seen.entered, ...entered } });
  }
  return adopted;
}
