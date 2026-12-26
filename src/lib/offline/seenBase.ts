import type { ConflictRecord } from './conflictStore';
import { baseVersion, changedFields, stampedOp, undoneEdit, unitsOf, withEntered, type FieldGroups, type StampedEdit } from './editHistory';
import { asFields, sameValue, type Fields } from './fieldMerge';
import type { EnteredAt, NewQueuedOp, QueuedOp, SeenVersions } from './queueStore';
import { rowPath, versionOf } from './rowVersion';

interface FieldOnScreen { value: unknown; before: unknown; isUnseen: boolean; isBeforeNewer: boolean; version?: number; enteredAt: number }

function fieldOnScreen(edit: StampedEdit, field: string, version: number | null, isPending: boolean): FieldOnScreen {
  const typedOn = edit.seenVersions[field];
  const isSameScreen = version === null || typedOn === undefined || version === typedOn || (isPending && version < typedOn);
  return {
    value: (edit.body as Fields)[field],
    before: isSameScreen && edit.base ? edit.base[field] : (edit.body as Fields)[field],
    isBeforeNewer: version !== null && typedOn !== undefined && version < typedOn,
    isUnseen: !isSameScreen || !edit.base || !!edit.unseen?.includes(field),
    version: isSameScreen ? typedOn : version,
    enteredAt: edit.entered[field]!,
  };
}

export function seenOnServer<T extends NewQueuedOp>(op: T, queued: readonly QueuedOp[], records: readonly ConflictRecord[], groups: FieldGroups): T & { seenVersions?: SeenVersions; entered?: EnteredAt } {
  if (!op.base) return { ...op, unseen: [] };
  const row = rowPath(op.path);
  const version = baseVersion(op);
  const pending = queued.filter((q) => rowPath(q.path) === row).flatMap((q) => (q.method === 'PATCH' ? [stampedOp(q)] : undoneEdit(q.undone)));
  const asking = records.filter((c) => rowPath(c.path) === row);
  const refused = asking.flatMap((c) => (c.method === 'PATCH' ? [withEntered(c, c.id)] : undoneEdit(c.undone)).map((edit) => ({ edit, record: c })));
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
  const askedFields = new Map(asking.map((record) => {
    const { kind, base: before, theirs } = record;
    const changed = kind === 'deleteStale' && theirs ? Object.keys(op.base!).filter((f) => !sameValue(before?.[f], theirs[f])) : [];
    return [record, [...record.fields, ...unitsOf(changed, groups).flat()]];
  }));
  for (const f of Object.keys(op.base)) {
    const isShown = (edit: StampedEdit) => f in edit.entered && sameValue((edit.body as Fields)[f], op.base![f]);
    const [waiting] = pending.filter(isShown).slice(-1);
    const [kept] = refused.filter(({ edit, record }) => isShown(edit) && !isOnScreen(record, f)).slice(-1);
    const shown = waiting ? fieldOnScreen(waiting, f, version, true) : kept ? fieldOnScreen(kept.edit, f, version, false) : null;
    if (shown) base[f] = shown.before;
    const isStillAsked = typed.includes(f) && !sameValue(body[f], base[f]) && asking.some((record) => askedFields.get(record)!.includes(f) && !isOnScreen(record, f));
    const isBackToUnseen = !!shown?.isBeforeNewer && typed.includes(f) && sameValue(body[f], shown.before);
    if (isStillAsked || isBackToUnseen || shown?.isUnseen) unseen.push(f);
    if (!shown) continue;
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
