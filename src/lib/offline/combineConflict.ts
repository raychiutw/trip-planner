import { refixedBody } from './conflictLeftover';
import type { ConflictAwareSpec } from './conflictSpec';
import type { ConflictRecord, NewConflict } from './conflictStore';
import { changedFields, combineEdits, earlierFields, stampedConflict, stampedOp, undoneEdit, unitsOf, unsentFields, withEntered, type StampedEdit } from './editHistory';
import { asFields, dirtyFields, pick, type Fields } from './fieldMerge';
import type { EnteredAt, NewQueuedOp, QueuedOp } from './queueStore';
import { rebaseOnto, staleFields, withoutLanded } from './rebase';
import { rowPath } from './rowVersion';

type SpecOf = (type: string) => ConflictAwareSpec;

interface CombinedConflict {
  absorbed: QueuedOp[];
  replaced: ConflictRecord[];
  conflict?: NewConflict;
  requeue?: QueuedOp;
  saved?: StampedEdit;
}

const isGone = (c: NewConflict) => c.kind === 'rejected' && c.errorCode === 'DATA_NOT_FOUND';
const canCombine = (c: NewConflict) => c.method === 'PATCH' && (c.kind === 'stale' || isGone(c));
const isRefusedCreate = (c: NewConflict) => c.kind === 'rejected' && c.method === 'PUT';
type Target = Pick<NewQueuedOp, 'type' | 'method' | 'path' | 'args'>;
const editOp = ({ type, method, path, args }: Target, { body, base, entered, seenVersions, typedOn, unseen, earlier }: StampedEdit): NewQueuedOp => ({ type, method, path, args, body, base: base ?? undefined, entered, seenVersions, typedOn, unseen, earlier });

const bodyOf = (sent: Pick<NewQueuedOp, 'body'>, edit: StampedEdit): Fields => ({ ...pick(asFields(sent.body) ?? {}, ['expectedVersion']), ...(edit.body as Fields) });

function keptUndone(op: Target, edit: StampedEdit, theirs: Fields | null | undefined, spec: ConflictAwareSpec): NewQueuedOp | undefined {
  if (!theirs) return editOp(op, edit);
  const clashing = staleFields(edit, theirs, spec);
  const kept = withoutLanded(edit, theirs, clashing);
  return changedFields(kept).length === 0 ? undefined : editOp(op, { ...kept, unseen: [...(kept.unseen ?? []), ...clashing] });
}

interface LaterEdits {
  absorbed: QueuedOp[];
  deletion: QueuedOp | null;
}

function laterEdits(op: QueuedOp, queued: readonly QueuedOp[], editType = op.type): LaterEdits {
  const absorbed: QueuedOp[] = [];
  for (const later of queued) {
    if (later.seq <= op.seq || rowPath(later.path) !== op.path) continue;
    if (later.method === 'DELETE') return { absorbed, deletion: later };
    if (later.method !== 'PATCH' || later.type !== editType) break;
    absorbed.push(later);
  }
  return { absorbed, deletion: null };
}

function combineRefixedCreate(create: NewConflict, notFound: readonly ConflictRecord[], spec: ConflictAwareSpec): NewConflict {
  const [last] = notFound.slice(-1);
  const opened = create.base ?? last?.base;
  if (!opened) return create;
  const fixed = asFields(create.body) ?? {};
  const missed = notFound.map(stampedConflict);
  const body = refixedBody(fixed, opened, missed, spec);
  return { ...create, body, entered: pick(Object.assign({}, ...missed.map((e) => e.entered)) as EnteredAt, dirtyFields(fixed, body)) };
}

function stillEarlier(edits: readonly Pick<NewQueuedOp, 'earlier' | 'entered'>[], spec: ConflictAwareSpec): string[] | undefined {
  return edits.reduce<string[] | undefined>((marked, { earlier, entered = {} }) => {
    const typedAgain = unitsOf(Object.keys(entered), spec.rebase?.fieldGroups ?? []).flat();
    return earlierFields(marked?.filter((f) => !typedAgain.includes(f)), earlier);
  }, undefined);
}

function combineIntoDeletion(op: QueuedOp, conflict: NewConflict, sameRow: readonly ConflictRecord[], specOf: SpecOf): CombinedConflict {
  const replaced = sameRow.filter((c) => c.kind === 'deleteStale' || canCombine(c));
  const [last] = replaced.flatMap((c) => (c.kind === 'deleteStale' ? c.undone ?? [] : c)).slice(-1);
  if (!last) return { absorbed: [], replaced, conflict: { ...conflict, undone: op.undone } };
  const kept = replaced.flatMap((c) => (c.kind === 'deleteStale' ? undoneEdit(c.undone) : [stampedConflict(c)]));
  const edits = [...kept, ...undoneEdit(op.undone)];
  const edit = combineEdits(edits, specOf(last.type).rebase);
  const pending = { ...edit, body: bodyOf(last, edit), earlier: stillEarlier(edits, specOf(last.type)) };
  return { absorbed: [], replaced, conflict: { ...conflict, undone: keptUndone(last, pending, conflict.theirs, specOf(last.type)) } };
}

function combineIntoCreate<T extends NewConflict>(create: T, edits: readonly StampedEdit[], spec: ConflictAwareSpec): T {
  if (edits.length === 0) return create;
  const whole = asFields(create.body) ?? {};
  const typedAt = { ...Object.fromEntries(Object.keys(whole).map((f) => [f, 0])), ...create.entered };
  const { body, base, entered } = combineEdits([withEntered({ body: { ...whole, expectedVersion: 0 }, entered: typedAt }, 0), ...edits], spec.rebase);
  const units = unitsOf(Object.keys(body as Fields), spec.rebase?.fieldGroups ?? []).flat();
  return { ...create, body: { ...whole, ...pick(base ?? {}, units), ...(body as Fields) }, entered: Object.fromEntries(Object.entries(entered).filter(([, at]) => at > 0)) };
}

function combineEditConflict(op: QueuedOp, conflict: NewConflict, { absorbed, deletion }: LaterEdits, sameRow: readonly ConflictRecord[], spec: ConflictAwareSpec): CombinedConflict {
  const replaced = sameRow.filter((c) => c.type === op.type && canCombine(c));
  if (!deletion && absorbed.length === 0 && replaced.length === 0) return { absorbed, replaced, conflict };

  const { theirs = null } = conflict;
  const edits = [...undoneEdit(deletion?.undone), ...replaced.map(stampedConflict), withEntered(conflict, 0), ...absorbed.map(stampedOp)];
  const merged = combineEdits(edits, spec.rebase);
  const edit = { ...merged, body: bodyOf(conflict, merged), earlier: stillEarlier(edits, spec) };
  if (deletion) {
    return { absorbed, replaced, requeue: { ...deletion, base: deletion.base || edit.base ? { ...edit.base, ...deletion.base } : undefined, undone: keptUndone(op, edit, theirs, spec) } };
  }
  const combined = { ...conflict, ...edit };
  if (conflict.kind !== 'stale' || !theirs || typeof theirs.version !== 'number') return { absorbed, replaced, conflict: combined };
  const fields = staleFields(edit, theirs, spec);
  if (fields.length > 0) return { absorbed, replaced, conflict: { ...withoutLanded(combined, theirs, fields), fields } };
  const unsent = unsentFields(edit, theirs);
  if (unsent.length === 0) return { absorbed, replaced, saved: edit };
  return { absorbed, replaced, requeue: { ...(absorbed[absorbed.length - 1] ?? op), ...rebaseOnto(edit, unsent, theirs), entered: edit.entered } };
}

export function mergeWithLater(op: QueuedOp, queued: readonly QueuedOp[], spec: ConflictAwareSpec): { put: QueuedOp; remove: number[] } | null {
  const { absorbed } = laterEdits(op, queued, spec.editType);
  const [last] = absorbed.slice(-1);
  if (op.method !== 'PATCH' || !last) return null;
  const merged = combineEdits([op, ...absorbed].map(stampedOp), spec.rebase);
  const put = { ...last, ...merged, base: merged.base ?? undefined, body: bodyOf(op, merged), earlier: stillEarlier([op, ...absorbed].map(stampedOp), spec) };
  return { put, remove: [op, ...absorbed.slice(0, -1)].map((o) => o.seq) };
}

export function combineConflict(op: QueuedOp, conflict: NewConflict, queued: readonly QueuedOp[], existing: readonly ConflictRecord[], specOf: SpecOf): CombinedConflict {
  const spec = specOf(op.type);
  const sameRow = existing.filter((c) => rowPath(c.path) === rowPath(op.path));
  if (conflict.kind === 'deleteStale') return combineIntoDeletion(op, conflict, sameRow, specOf);
  if (!isRefusedCreate(conflict) && !canCombine(conflict)) return { absorbed: [], replaced: [], conflict };

  const later = laterEdits(op, queued, spec.editType);
  const { absorbed } = later;
  const edits = absorbed.map(stampedOp);
  if (isRefusedCreate(conflict)) {
    const replaced = sameRow.filter((c) => c.type === spec.editType && canCombine(c) && isGone(c));
    return { absorbed, replaced, conflict: combineIntoCreate(replaced.length > 0 ? combineRefixedCreate(conflict, replaced, specOf(spec.editType!)) : conflict, edits, specOf(spec.editType ?? op.type)) };
  }
  const refusedCreate = isGone(conflict) ? sameRow.find(isRefusedCreate) : undefined;
  if (refusedCreate) return { absorbed, replaced: [refusedCreate], conflict: combineIntoCreate(refusedCreate, [withEntered(conflict, 0), ...edits], spec) };
  return combineEditConflict(op, conflict, later, sameRow, spec);
}
