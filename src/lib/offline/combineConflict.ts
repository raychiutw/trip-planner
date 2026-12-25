import type { ConflictAwareSpec } from './conflictSpec';
import type { ConflictRecord, NewConflict } from './conflictStore';
import { combineEdits, recordedEdit, refusalOf, stampedOp, undoneEdit, unsentFields, withEntered, type StampedEdit } from './editHistory';
import { pick, type Fields } from './fieldMerge';
import type { NewQueuedOp, QueuedOp } from './queueStore';
import { rebaseOnto, staleFields } from './rebase';
import { rowPath } from './rowVersion';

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
const editOp = ({ type, method, path, args }: Pick<NewQueuedOp, 'type' | 'method' | 'path' | 'args'>, { body, base, entered }: StampedEdit): NewQueuedOp => ({ type, method, path, args, body, base: base ?? undefined, entered });

interface LaterEdits {
  absorbed: QueuedOp[];
  deletion: QueuedOp | null;
}

function laterEdits(op: QueuedOp, queued: readonly QueuedOp[]): LaterEdits {
  const absorbed: QueuedOp[] = [];
  const patchType = op.type.replace(/\.put$/, '.patch');
  for (const later of queued) {
    if (later.seq <= op.seq || rowPath(later.path) !== op.path) continue;
    if (later.method === 'DELETE') return { absorbed, deletion: later };
    if (later.method !== 'PATCH' || later.type !== patchType) break;
    absorbed.push(later);
  }
  return { absorbed, deletion: null };
}

function combineIntoDeletion(op: QueuedOp, conflict: NewConflict, sameRow: readonly ConflictRecord[]): CombinedConflict {
  const replaced = sameRow.filter(canCombine);
  const [last] = replaced.slice(-1);
  if (!last) return { absorbed: [], replaced, conflict: { ...conflict, undone: op.undone } };
  const edit = combineEdits([...replaced.map(recordedEdit), ...undoneEdit(op.undone)]);
  const undone = { ...editOp(last, { ...edit, body: { ...(last.body as Fields), ...(edit.body as Fields) } }), refusedAt: refusalOf(last) };
  return { absorbed: [], replaced, conflict: { ...conflict, undone } };
}

function combineIntoCreate<T extends NewConflict>(create: T, edits: readonly StampedEdit[]): T {
  return edits.length === 0 ? create : { ...create, body: combineEdits([withEntered(create, 0), ...edits]).body };
}

function combineEditConflict(op: QueuedOp, conflict: NewConflict, { absorbed, deletion }: LaterEdits, sameRow: readonly ConflictRecord[], spec: ConflictAwareSpec): CombinedConflict {
  const replaced = sameRow.filter((c) => c.type === op.type && canCombine(c));
  if (!deletion && absorbed.length === 0 && replaced.length === 0) return { absorbed, replaced, conflict };

  const { theirs = null } = conflict;
  const merged = combineEdits([...undoneEdit(deletion?.undone), ...replaced.map(recordedEdit), withEntered(conflict, 0), ...absorbed.map(stampedOp)], theirs, spec.rebase?.fieldGroups);
  const edit = { ...merged, body: { ...(op.body as Fields), ...(merged.body as Fields) } };
  if (deletion) {
    const base = edit.base && { ...(deletion.base ?? edit.base), ...pick(edit.base, Object.keys(edit.entered)) };
    return { absorbed, replaced, requeue: { ...deletion, base: base ?? deletion.base, undone: { ...editOp(op, edit), refusedAt: refusalOf(conflict) } } };
  }
  const combined = { ...conflict, ...edit };
  if (conflict.kind !== 'stale' || !theirs || typeof theirs.version !== 'number') return { absorbed, replaced, conflict: combined };
  const fields = staleFields(edit, theirs, spec);
  if (fields.length > 0) return { absorbed, replaced, conflict: { ...combined, fields } };
  const unsent = unsentFields(edit, theirs);
  if (unsent.length === 0) return { absorbed, replaced, saved: edit };
  return { absorbed, replaced, requeue: { ...(absorbed[absorbed.length - 1] ?? op), ...rebaseOnto(edit, unsent, theirs), entered: edit.entered } };
}

export function combineConflict(op: QueuedOp, conflict: NewConflict, queued: readonly QueuedOp[], existing: readonly ConflictRecord[], spec: ConflictAwareSpec): CombinedConflict {
  const sameRow = existing.filter((c) => rowPath(c.path) === rowPath(op.path));
  if (conflict.kind === 'deleteStale') return combineIntoDeletion(op, conflict, sameRow);
  if (!isRefusedCreate(conflict) && !canCombine(conflict)) return { absorbed: [], replaced: [], conflict };

  const later = laterEdits(op, queued);
  const { absorbed } = later;
  const edits = absorbed.map(stampedOp);
  if (isRefusedCreate(conflict)) return { absorbed, replaced: [], conflict: combineIntoCreate(conflict, edits) };
  const refusedCreate = isGone(conflict) ? sameRow.find(isRefusedCreate) : undefined;
  if (refusedCreate) return { absorbed, replaced: [refusedCreate], conflict: combineIntoCreate(refusedCreate, [withEntered(conflict, 0), ...edits]) };
  return combineEditConflict(op, conflict, later, sameRow, spec);
}
