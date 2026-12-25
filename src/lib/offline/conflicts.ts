import { ApiError } from '../errors';
import type { ConflictRecord, NewConflict } from './conflictStore';
import { dirtyFields, rebaseMerge, sameValue, type Fields } from './fieldMerge';
import type { NewQueuedOp, QueuedOp } from './queueStore';

export interface OfflineRebaseSpec {
  fieldGroups?: readonly (readonly string[])[];
  latestFrom?: (response: unknown) => Fields | null;
}

export interface ConflictAwareSpec {
  keepWhenRejected?: boolean;
  rebase?: OfflineRebaseSpec;
}

export type RejectionOutcome =
  | { outcome: 'synced' }
  | { outcome: 'retryLater'; error: unknown }
  | { outcome: 'conflict'; conflict: NewConflict }
  | { outcome: 'rejected'; error: ApiError };

type Send = (op: Pick<QueuedOp, 'path' | 'body'> & { method: QueuedOp['method'] | 'GET' }) => Promise<unknown>;

function errorBody(error: ApiError): Fields {
  const payload = error.payload as { error?: unknown } | undefined;
  const inner = payload?.error;
  return inner && typeof inner === 'object' ? (inner as Fields) : {};
}

function asFields(value: unknown): Fields | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : null;
}

export function withoutVersion(body: unknown): Fields {
  const { expectedVersion: _v, ...rest } = asFields(body) ?? {};
  return rest;
}

export function pick(fields: Fields, keys: readonly string[]): Fields {
  return Object.fromEntries(keys.filter((k) => k in fields).map((k) => [k, fields[k]]));
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  const { status, code } = error;
  return status === 0 || status >= 500 || status === 401 || status === 403 || status === 429 || code.startsWith('SYS_');
}

type Edit = Pick<QueuedOp, 'body'> & { base?: Fields | null };

function unsentFields({ body, base }: Edit, theirs: Fields): string[] {
  const ours = withoutVersion(body);
  return (base ? dirtyFields(base, ours) : Object.keys(ours)).filter((f) => !sameValue(ours[f], theirs[f]));
}

function staleFields(op: Edit, theirs: Fields, spec: ConflictAwareSpec): string[] {
  const ours = withoutVersion(op.body);
  if (!op.base) return Object.keys(ours).filter((f) => !sameValue(ours[f], theirs[f]));
  return rebaseMerge(op.base, ours, theirs, spec.rebase?.fieldGroups ?? []);
}

function rebaseOnto({ body }: Edit, fields: string[], theirs: Fields): Pick<QueuedOp, 'body' | 'base'> {
  return { body: { ...pick(withoutVersion(body), fields), expectedVersion: theirs.version }, base: theirs };
}

const rowPath = (path: string) => path.split('?')[0]!;
const isGone = (c: NewConflict) => c.kind === 'rejected' && c.errorCode === 'DATA_NOT_FOUND';
const canCombine = (c: NewConflict) => c.method === 'PATCH' && (c.kind === 'stale' || isGone(c));

function combineEdits(first: Edit, next: Edit): Edit {
  const before = withoutVersion(first.body);
  const after = withoutVersion(next.body);
  const body = { ...(first.body as Fields), ...after };
  if (!first.base) return { body, base: null };
  const base = { ...first.base };
  for (const f of Object.keys(after)) {
    if (next.base && f in next.base && !(f in before && sameValue(next.base[f], before[f]))) base[f] = next.base[f];
  }
  return { body, base };
}

export interface CombinedConflict {
  absorbed: QueuedOp[];
  replaced: ConflictRecord[];
  conflict?: NewConflict;
  requeue?: QueuedOp;
}

export function combineConflict(op: QueuedOp, conflict: NewConflict, queued: readonly QueuedOp[], existing: readonly ConflictRecord[], spec: ConflictAwareSpec): CombinedConflict {
  if (!canCombine(conflict)) return { absorbed: [], replaced: [], conflict };
  const absorbed: QueuedOp[] = [];
  const replaced = existing.filter((c) => c.type === op.type && c.path === op.path && canCombine(c));
  let deletion: QueuedOp | null = null;
  for (const later of queued) {
    if (later.seq <= op.seq || rowPath(later.path) !== op.path) continue;
    if (later.method === 'DELETE') { deletion = later; break; }
    if (later.method !== 'PATCH' || later.type !== op.type) break;
    absorbed.push(later);
  }
  if (!deletion && absorbed.length === 0 && replaced.length === 0) return { absorbed, replaced, conflict };

  const edits: Edit[] = [...replaced, conflict, ...absorbed];
  const edit = edits.reduce(combineEdits);
  if (deletion) {
    const base = edit.base ?? undefined;
    const undone: NewQueuedOp = { type: op.type, method: op.method, path: op.path, args: op.args, body: edit.body, base };
    return { absorbed, replaced, requeue: { ...deletion, base: base ?? deletion.base, undone } };
  }
  const { theirs } = conflict;
  const combined = { ...conflict, ...edit };
  if (conflict.kind !== 'stale' || !theirs || typeof theirs.version !== 'number') return { absorbed, replaced, conflict: combined };
  const fields = staleFields(edit, theirs, spec);
  if (fields.length > 0) return { absorbed, replaced, conflict: { ...combined, fields } };
  const unsent = unsentFields(edit, theirs);
  if (unsent.length === 0) return { absorbed, replaced };
  return { absorbed, replaced, requeue: { ...(absorbed[absorbed.length - 1] ?? op), ...rebaseOnto(edit, unsent, theirs) } };
}

export type AfterSaved = { keep: ConflictRecord } | { send: NewQueuedOp } | 'done';

export function withoutSaved(record: ConflictRecord, saved: Edit & Pick<QueuedOp, 'method' | 'path'>, spec?: ConflictAwareSpec): AfterSaved | null {
  if (saved.method !== 'PATCH' || record.method !== 'PATCH' || record.path !== saved.path) return null;
  const now = withoutVersion(saved.body);
  const ours = asFields(record.body) ?? {};
  const settled = (saved.base ? dirtyFields(saved.base, now) : Object.keys(now)).filter((f) => f in ours);
  if (settled.length === 0) return null;

  const latest = pick(now, settled);
  const body = pick(ours, Object.keys(ours).filter((f) => !settled.includes(f)));
  const base = record.base && { ...record.base, ...latest };
  const theirs = record.theirs && { ...record.theirs, ...latest };
  const left = base ? dirtyFields(base, withoutVersion(body)) : Object.keys(withoutVersion(body));
  if (left.length === 0) return 'done';
  const groupOf = (f: string) => spec?.rebase?.fieldGroups?.find((g) => g.includes(f)) ?? [f];
  const fields = record.fields.filter((f) => groupOf(f).some((g) => left.includes(g)));
  if (record.fields.length > 0 && fields.length === 0) {
    return { send: { type: record.type, method: record.method, path: record.path, args: record.args, body, base: base ?? undefined } };
  }
  return { keep: { ...record, body, base, theirs, fields } };
}

function rejectedConflict(op: QueuedOp, error: ApiError): NewConflict {
  const reason = errorBody(error).reason;
  return {
    kind: 'rejected',
    type: op.type,
    method: op.method,
    path: op.path,
    body: op.body,
    args: op.args,
    base: op.base ?? null,
    theirs: null,
    fields: [],
    errorCode: error.code,
    ...(typeof reason === 'string' ? { reason } : {}),
  };
}

function refused(op: QueuedOp, error: ApiError, spec: ConflictAwareSpec): RejectionOutcome {
  if (spec.keepWhenRejected) return { outcome: 'conflict', conflict: rejectedConflict(op, error) };
  return { outcome: 'rejected', error };
}

export async function settleRejection(op: QueuedOp, error: ApiError, spec: ConflictAwareSpec, send: Send, retried = false): Promise<RejectionOutcome> {
  if (error.status === 409 && error.code === 'STALE_ENTRY') {
    let theirs = asFields(errorBody(error).current);
    if (!theirs && spec.rebase?.latestFrom) {
      try {
        theirs = spec.rebase.latestFrom(await send({ method: 'GET', path: op.path }));
      } catch (e) {
        return isRetryable(e) ? { outcome: 'retryLater', error: e } : refused(op, e as ApiError, spec);
      }
    }
    const conflict = (kind: NewConflict['kind'], fields: string[]): RejectionOutcome => ({
      outcome: 'conflict',
      conflict: { kind, type: op.type, method: op.method, path: op.path, body: op.body, args: op.args, base: op.base ?? null, theirs, fields },
    });
    if (op.method === 'DELETE') return conflict('deleteStale', []);
    if (!theirs || typeof theirs.version !== 'number') return conflict('stale', []);
    const fields = staleFields(op, theirs, spec);
    const unsent = unsentFields(op, theirs);
    if (op.method === 'PATCH' && fields.length === 0 && unsent.length === 0) return { outcome: 'synced' };
    if (fields.length > 0 || retried || op.method !== 'PATCH' || !op.base || !spec.rebase) return conflict('stale', fields);
    const rebased: QueuedOp = { ...op, ...rebaseOnto(op, unsent, theirs) };
    try {
      await send(rebased);
      return { outcome: 'synced' };
    } catch (e) {
      if (isRetryable(e)) return { outcome: 'retryLater', error: e };
      return settleRejection(rebased, e as ApiError, spec, send, true).then((r) =>
        r.outcome === 'conflict' ? { outcome: 'conflict', conflict: { ...r.conflict, body: op.body, base: op.base ?? null } } : r,
      );
    }
  }
  return refused(op, error, spec);
}
