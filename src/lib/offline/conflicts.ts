import { ApiError } from '../errors';
import type { NewConflict } from './conflictStore';
import { dirtyFields, rebaseMerge, sameValue, type Fields } from './fieldMerge';
import type { QueuedOp } from './queueStore';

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

function staleFields(op: QueuedOp, theirs: Fields, spec: ConflictAwareSpec): string[] {
  const ours = withoutVersion(op.body);
  if (!op.base) return Object.keys(ours).filter((f) => !sameValue(ours[f], theirs[f]));
  return rebaseMerge(op.base, ours, theirs, spec.rebase?.fieldGroups ?? []);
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
    if (fields.length > 0 || retried || op.method !== 'PATCH' || !op.base || !spec.rebase) return conflict('stale', fields);
    const ours = withoutVersion(op.body);
    const dirty = dirtyFields(op.base, ours).filter((f) => !sameValue(ours[f], theirs[f]));
    if (dirty.length === 0) return { outcome: 'synced' };
    const rebased: QueuedOp = { ...op, body: { ...pick(ours, dirty), expectedVersion: theirs.version }, base: theirs };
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
