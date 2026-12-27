import type { OfflineRebaseSpec } from './conflictSpec';
import type { ConflictRecord } from './conflictStore';
import { asFields, dirtyFields, pick, sameValue, type Fields } from './fieldMerge';
import type { EnteredAt, NewQueuedOp, QueuedOp, SeenVersions } from './queueStore';
import { bodyVersion, versionOf, withoutVersion } from './rowVersion';

export type FieldGroups = readonly (readonly string[])[];
export type Edit = Pick<QueuedOp, 'body' | 'unseen' | 'earlier'> & { base?: Fields | null };
interface Stamps { entered: EnteredAt; seenVersions: SeenVersions; typedOn: SeenVersions }
export type StampedEdit = Edit & Stamps;

export const baseVersion = ({ base, body }: Edit) => versionOf(base?.version) ?? bodyVersion(body);

export function withEntered<T extends Edit & Partial<Stamps>>(item: T, fallback: number): T & Stamps {
  const changed = changedFields(item);
  const entered = item.entered ? pick(item.entered, item.unseen ? Object.keys(withoutVersion(item.body)) : changed) : Object.fromEntries(changed.map((f) => [f, fallback]));
  const typed = Object.keys(entered);
  const version = baseVersion(item);
  const seenVersions = { ...(version !== null && Object.fromEntries(typed.map((f) => [f, version]))), ...pick(item.seenVersions ?? {}, typed) };
  return { ...item, entered, seenVersions, typedOn: { ...seenVersions, ...pick(item.typedOn ?? {}, typed) } };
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

interface GroupMerge { from: Record<string, StampedEdit>; base: Fields; isMixed: boolean }

const typedValue = (e: StampedEdit, f: string) => (e.body as Fields)[f];

function mergeGroup(edits: readonly StampedEdit[], group: readonly string[], screens: readonly StampedEdit[], { mustShareScreen = [], fits = () => true }: OfflineRebaseSpec): GroupMerge | null {
  const touched = group.filter((f) => edits.some((e) => f in e.entered));
  const from = Object.fromEntries(touched.map((f) => [f, latestOf(edits, [f])]));
  const latest = latestOf(edits, group);
  const typedTogether = touched.every((f) => f in latest.entered && sameValue(typedValue(from[f]!, f), typedValue(latest, f)));
  const untypedFrom = typedTogether ? latest : from[touched[0]!]!;
  const base: Fields = pick(edits.find((e) => e.base)?.base ?? {}, group);
  for (const f of group) Object.assign(base, pick((from[f] ?? untypedFrom).base ?? {}, [f]));
  if (typedTogether) return { from, base, isMixed: false };

  const body = Object.fromEntries(touched.map((f) => [f, typedValue(from[f]!, f)]));
  const isValid = (before: Fields) => {
    const merged = { ...before, ...body };
    const matchesOneScreen = (fields: readonly string[]) => screens.some((e) => {
      const screen: Fields = { ...e.base, ...(e.body as Fields) };
      return fields.every((f) => (f in screen ? sameValue(merged[f], screen[f]) : !touched.includes(f)));
    });
    return fits(merged) && mustShareScreen.every((fields) => !fields.some((f) => touched.includes(f)) || matchesOneScreen(fields));
  };
  const screenBases = [latest, ...Object.values(from)].map((e) => ({ ...base, ...pick(e.base ?? {}, group) }));
  const valid = [base, ...screenBases].find(isValid);
  return valid ? { from, base: valid, isMixed: true } : null;
}

function mergeFittingLatest(edits: readonly StampedEdit[], group: readonly string[], spec: OfflineRebaseSpec): GroupMerge {
  const latest = latestOf(edits, group);
  const last = lastEnteredIn(latest, group);
  const versionsOf = (e: StampedEdit, f: string) => [e.typedOn[f], e.seenVersions[f]];
  const lastVersions = group.filter((f) => latest.entered[f] === last).flatMap((f) => versionsOf(latest, f));
  const only = (e: StampedEdit, fields: readonly string[]): StampedEdit => ({ ...e, body: pick(e.body as Fields, fields), entered: pick(e.entered, fields) });
  const isRetyped = (f: string) => {
    const shared = [f, ...(spec.mustShareScreen ?? []).filter((fields) => fields.includes(f)).flat()];
    return shared.some((g) => lastEnteredIn(latestOf(edits, [g]), [g]) > Math.max(latest.entered[f]!, latest.entered[g] ?? -Infinity));
  };
  const isTypedLast = (f: string) => [f, ...(spec.mustShareScreen ?? []).filter((fields) => fields.includes(f)).flat()].some((g) => latest.entered[g] === last);
  const retyped = group.filter((f) => f in latest.entered && (isRetyped(f) || !isTypedLast(f)));
  const current = only(latest, group.filter((f) => f in latest.entered && !retyped.includes(f)));
  const superseded = only(latest, retyped);
  const older = [...edits.filter((e) => e !== latest), superseded].flatMap((edit) => {
    const typed = group.filter((f) => f in edit.entered);
    return [...new Set(typed.map((f) => edit.entered[f]!))].map((enteredAt) => {
      const together = typed.filter((f) => edit.entered[f] === enteredAt);
      const sharing = (spec.mustShareScreen ?? []).filter((fields) => fields.some((f) => together.includes(f))).flat();
      const fields = typed.filter((f) => together.includes(f) || sharing.includes(f));
      const isOnSameVersion = edit === superseded || together.every((f) => versionsOf(edit, f).some((version) => lastVersions.includes(version)));
      return { edit: only(edit, fields), enteredAt, isOnSameVersion };
    });
  }).filter((o) => o.isOnSameVersion).sort((a, b) => b.enteredAt - a.enteredAt);

  let kept = [current];
  let merged = mergeGroup(kept, group, edits, spec)!;
  for (let i = 0; i < older.length;) {
    const { edit } = older[i]!;
    const next = mergeGroup([edit, ...kept], group, edits, spec);
    if (!next) {
      i += 1;
      continue;
    }
    kept = [edit, ...kept];
    merged = next;
    older.splice(i, 1);
    i = 0;
  }
  const isShown = (f: string, e: StampedEdit) => sameValue(typedValue(e, f), f in merged.from ? typedValue(merged.from[f]!, f) : merged.base[f]);
  const shown = group.filter((f) => edits.some((e) => f in e.entered)).map((f) => [f, latestOf(edits, [f])] as const).filter(([f, e]) => isShown(f, e));
  return { ...merged, isMixed: true, from: { ...merged.from, ...Object.fromEntries(shown) } };
}

const undoesNewerEdit = (edits: readonly StampedEdit[], latest: StampedEdit, f: string) => {
  const value = typedValue(latest, f);
  return !!latest.base && sameValue(value, latest.base[f])
    && edits.some((e) => e !== latest && !!e.base && f in e.entered && !sameValue(e.base[f], value) && (e.seenVersions[f] ?? 0) > (latest.seenVersions[f] ?? 0));
};

export function combineEdits(edits: readonly StampedEdit[], spec: OfflineRebaseSpec = {}): StampedEdit {
  const typed = [...new Set(edits.flatMap((e) => Object.keys(e.entered)))];
  const original = edits.find((e) => e.base)?.base;
  const combined = { body: {} as Fields, base: { ...original } as Fields, entered: {} as EnteredAt, seenVersions: {} as SeenVersions, typedOn: {} as SeenVersions, unseen: [] as string[] };
  for (const group of unitsOf(typed, spec.fieldGroups ?? [])) {
    const { from, base, isMixed } = mergeGroup(edits, group, edits, spec) ?? mergeFittingLatest(edits, group, spec);
    Object.assign(combined.base, base);
    for (const [f, latest] of Object.entries(from)) {
      combined.body[f] = typedValue(latest, f);
      combined.entered[f] = latest.entered[f]!;
      Object.assign(combined.seenVersions, pick(latest.seenVersions, [f]));
      Object.assign(combined.typedOn, pick(latest.typedOn, [f]));
      if (isMixed || !latest.base || latest.unseen?.includes(f) || undoesNewerEdit(edits, latest, f)) combined.unseen.push(f);
    }
  }
  return { ...combined, base: original ? combined.base : null };
}

export function earlierFields(...marked: readonly (readonly string[] | undefined)[]): string[] | undefined {
  const fields = [...new Set(marked.flatMap((m) => m ?? []))];
  return fields.length > 0 ? fields : undefined;
}

export function splitBySave(edit: StampedEdit, saved: StampedEdit, groups: FieldGroups, isReplaced: (unit: readonly string[]) => boolean = () => false): { body: Fields; settled: string[]; reopened: string[]; earlier: string[] } {
  const ours = asFields(edit.body) ?? {};
  const done = Object.keys(saved.entered);
  const settled: string[] = [];
  const reopened: string[] = [];
  const earlier: string[] = [];
  for (const unit of unitsOf(done, groups)) {
    const mine = unit.filter((f) => f in edit.entered);
    if (mine.length === 0) continue;
    const savedHere = unit.filter((f) => done.includes(f));
    const savedAt = Math.max(...savedHere.map((f) => saved.entered[f]!));
    const isOlder = (f: string) => done.includes(f) && edit.entered[f]! <= saved.entered[f]!;
    const isCoveredByGroup = (f: string) => edit.entered[f]! <= savedAt && !!saved.base && sameValue(ours[f], saved.base[f]);
    const isTypedAfter = mine.some((f) => edit.entered[f]! > savedAt);
    if (mine.some(isOlder) && mine.every((f) => isOlder(f) || isCoveredByGroup(f))) settled.push(...mine);
    else if (!isTypedAfter && isReplaced(unit)) settled.push(...mine);
    else if (unit.length > 1) {
      const isOnTop = (f: string) => edit.entered[f]! > saved.entered[f]! || sameValue(f in ours ? ours[f] : edit.base?.[f], (saved.body as Fields)[f]);
      if (!isTypedAfter || !savedHere.every(isOnTop)) reopened.push(...unit);
      if (!isTypedAfter) earlier.push(...unit);
    }
  }
  return { body: pick(ours, Object.keys(ours).filter((f) => !settled.includes(f))), settled, reopened, earlier };
}
