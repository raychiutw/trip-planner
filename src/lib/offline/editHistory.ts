import type { OfflineRebaseSpec } from './conflictSpec';
import type { ConflictRecord } from './conflictStore';
import { asFields, dirtyFields, pick, sameValue, type Fields } from './fieldMerge';
import type { EnteredAt, NewQueuedOp, QueuedOp, SeenVersions } from './queueStore';
import { bodyVersion, versionOf, withoutVersion } from './rowVersion';

export type FieldGroups = readonly (readonly string[])[];
export type Edit = Pick<QueuedOp, 'body' | 'unseen'> & { base?: Fields | null };
interface Stamps { entered: EnteredAt; seenVersions: SeenVersions }
export type StampedEdit = Edit & Stamps;

export const baseVersion = ({ base, body }: Edit) => versionOf(base?.version) ?? bodyVersion(body);

export function withEntered<T extends Edit & Partial<Stamps>>(item: T, fallback: number): T & Stamps {
  const changed = changedFields(item);
  const entered = item.entered ? pick(item.entered, item.unseen ? Object.keys(withoutVersion(item.body)) : changed) : Object.fromEntries(changed.map((f) => [f, fallback]));
  const typed = Object.keys(entered);
  const version = baseVersion(item);
  return {
    ...item,
    entered,
    seenVersions: { ...(version !== null && Object.fromEntries(typed.map((f) => [f, version]))), ...pick(item.seenVersions ?? {}, typed) },
  };
}

export const stampedOp = (op: QueuedOp) => withEntered(op, Date.parse(op.createdAt) || 0);
export const stampedConflict = (c: ConflictRecord) => ({ ...withEntered(c, c.id), unseen: [...(c.unseen ?? []), ...c.fields] });
export const undoneEdit = (undone: NewQueuedOp | undefined): StampedEdit[] => (undone ? [withEntered(undone, 0)] : []);

export function lastEntered(queued: readonly QueuedOp[], records: readonly ConflictRecord[]): number {
  const kept = [...queued.map(stampedOp), ...records.map(stampedConflict)];
  return Math.max(0, ...kept.flatMap((k) => [k, ...undoneEdit(k.undone)]).flatMap((k) => Object.values(k.entered)));
}

export function changedFields({ body, base, unseen = [] }: Edit): string[] {
  const ours = withoutVersion(body);
  const dirty = base && dirtyFields(base, ours);
  return Object.keys(ours).filter((f) => !dirty || dirty.includes(f) || unseen.includes(f));
}

export function unsentFields(edit: Edit, theirs: Fields): string[] {
  const ours = withoutVersion(edit.body);
  return changedFields(edit).filter((f) => !sameValue(ours[f], theirs[f]));
}

export const unitsOf = (fields: readonly string[], groups: FieldGroups): readonly (readonly string[])[] =>
  [...groups.filter((g) => g.some((f) => fields.includes(f))), ...fields.filter((f) => !groups.some((g) => g.includes(f))).map((f) => [f])];

const lastEnteredIn = (e: StampedEdit, fields: readonly string[]) => Math.max(...fields.map((f) => e.entered[f] ?? -Infinity));

function latestOf(edits: readonly StampedEdit[], fields: readonly string[]): StampedEdit {
  const enteredAt = (e: StampedEdit) => lastEnteredIn(e, fields);
  return edits.reduce((latest, e) => (enteredAt(latest) > enteredAt(e) ? latest : e));
}

export function combineEdits(edits: readonly StampedEdit[], spec: OfflineRebaseSpec = {}): StampedEdit {
  const { fieldGroups = [], mustShareScreen = [], fits = () => true } = spec;
  const typed = [...new Set(edits.flatMap((e) => Object.keys(e.entered)))];
  const body: Fields = {};
  const entered: EnteredAt = {};
  const seenVersions: SeenVersions = {};
  const original = edits.find((e) => e.base)?.base;
  const base: Fields = { ...original };
  const unseen: string[] = [];
  const take = (f: string, latest: StampedEdit) => {
    body[f] = (latest.body as Fields)[f];
    entered[f] = latest.entered[f]!;
    if (latest.seenVersions[f] !== undefined) seenVersions[f] = latest.seenVersions[f];
    if (latest.base && f in latest.base) base[f] = latest.base[f];
    if (!latest.base || latest.unseen?.includes(f)) unseen.push(f);
  };
  const matchesOneScreen = (fields: readonly string[]) => {
    const enteredAt = lastEnteredIn(latestOf(edits, fields), fields);
    return edits.filter((e) => lastEnteredIn(e, fields) === enteredAt).some((e) => {
      const screen: Fields = { ...e.base, ...(e.body as Fields) };
      return fields.every((f) => !(f in screen) || sameValue(f in body ? body[f] : base[f], screen[f]));
    });
  };
  for (const f of typed) take(f, latestOf(edits, [f]));
  for (const group of unitsOf(typed, fieldGroups)) {
    const touched = group.filter((f) => f in body);
    const latest = latestOf(edits, group);
    const typedTogether = touched.every((f) => f in latest.entered && sameValue(body[f], (latest.body as Fields)[f]));
    const untypedFrom = typedTogether ? latest : latestOf(edits, touched.slice(0, 1));
    for (const f of group.filter((g) => !(g in body) && untypedFrom.base && g in untypedFrom.base)) base[f] = untypedFrom.base![f];
    if (typedTogether) continue;
    const isValid = () => fits({ ...base, ...body }) && mustShareScreen.every((fields) => !fields.some((f) => touched.includes(f)) || matchesOneScreen(fields));
    if (!isValid()) Object.assign(base, pick(latest.base ?? {}, group));
    if (!isValid()) {
      const onSameVersion = edits.filter((e) => baseVersion(e) === baseVersion(latest));
      const kept = onSameVersion.length < edits.length ? combineEdits(onSameVersion, spec) : latest;
      Object.assign(base, pick(kept.base ?? {}, group));
      const onScreen = { ...base, ...(kept.body as Fields) };
      for (const f of touched.filter((g) => !sameValue(body[g], onScreen[g]))) {
        if (f in kept.entered) {
          take(f, kept);
          continue;
        }
        delete body[f];
        delete entered[f];
        delete seenVersions[f];
      }
    }
    unseen.push(...touched.filter((f) => f in body));
  }
  return { body, base: original ? base : null, entered, seenVersions, unseen };
}

export function splitBySave(edit: StampedEdit, saved: StampedEdit, groups: FieldGroups): { body: Fields; settled: string[]; reopened: string[] } {
  const ours = asFields(edit.body) ?? {};
  const done = Object.keys(saved.entered);
  const settled: string[] = [];
  const reopened: string[] = [];
  for (const unit of unitsOf(done, groups)) {
    const mine = unit.filter((f) => f in edit.entered);
    if (mine.length === 0) continue;
    const savedHere = unit.filter((f) => done.includes(f));
    const savedAt = Math.max(...savedHere.map((f) => saved.entered[f]!));
    const isOlder = (f: string) => done.includes(f) && edit.entered[f]! <= saved.entered[f]!;
    const isCoveredByGroup = (f: string) => edit.entered[f]! <= savedAt && !!saved.base && sameValue(ours[f], saved.base[f]);
    if (mine.some(isOlder) && mine.every((f) => isOlder(f) || isCoveredByGroup(f))) settled.push(...mine);
    else if (unit.length > 1) {
      const isTypedAfter = Math.max(...mine.map((f) => edit.entered[f]!)) > savedAt;
      const isOnTop = (f: string) => edit.entered[f]! > saved.entered[f]! || sameValue(f in ours ? ours[f] : edit.base?.[f], (saved.body as Fields)[f]);
      if (!isTypedAfter || !savedHere.every(isOnTop)) reopened.push(...unit);
    }
  }
  return { body: pick(ours, Object.keys(ours).filter((f) => !settled.includes(f))), settled, reopened };
}
