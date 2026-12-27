import { ApiError } from '../errors';
import type { ConflictAwareSpec } from './conflictSpec';
import type { NewConflict } from './conflictStore';
import { unsentFields } from './editHistory';
import { asFields, type Fields } from './fieldMerge';
import type { QueuedOp } from './queueStore';
import { withPathVersion } from './rowVersion';
import { sameRow } from './sameRecord';
import { rebaseOnto, staleFields, withoutLanded } from './rebase';

export type RejectionOutcome =
  | { outcome: 'synced'; response?: unknown; wroteToServer: boolean; sent?: QueuedOp }
  | { outcome: 'retryLater'; error: unknown; op: QueuedOp }
  | { outcome: 'requeue'; op: QueuedOp }
  | { outcome: 'conflict'; conflict: NewConflict }
  | { outcome: 'rejected'; error: ApiError };

type Send = (op: Pick<QueuedOp, 'path' | 'body'> & { method: QueuedOp['method'] | 'GET' }) => Promise<unknown>;

function errorBody(error: ApiError): Fields {
  const payload = error.payload as { error?: unknown } | undefined;
  const inner = payload?.error;
  return inner && typeof inner === 'object' ? (inner as Fields) : {};
}

export function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  const { status, code, payload } = error;
  return status === 0 || status >= 500 || status === 401 || (status === 403 && !payload) || status === 429 || code.startsWith('SYS_');
}

export const keepsRejection = (error: ApiError, spec?: ConflictAwareSpec) => !!spec?.keepWhenRejected || error.status === 403;

function rejectedConflict(op: QueuedOp, error: ApiError): NewConflict {
  const reason = errorBody(error).reason;
  return {
    kind: 'rejected',
    type: op.type,
    method: op.method,
    path: op.path,
    body: op.body,
    args: op.args,
    entered: op.entered,
    seenVersions: op.seenVersions,
    typedOn: op.typedOn,
    unseen: op.unseen,
    earlier: op.earlier,
    base: op.base ?? null,
    theirs: null,
    fields: [],
    errorCode: error.code,
    ...(typeof reason === 'string' ? { reason } : {}),
  };
}

function refused(op: QueuedOp, error: ApiError, spec: ConflictAwareSpec): RejectionOutcome {
  if (keepsRejection(error, spec)) return { outcome: 'conflict', conflict: rejectedConflict(op, error) };
  return { outcome: 'rejected', error };
}

const MAX_RESENDS = 3;
export const isStale = (error: ApiError) => error.status === 409 && error.code === 'STALE_ENTRY';

export async function settleRejection(original: QueuedOp, rejection: ApiError, spec: ConflictAwareSpec, send: Send, isMerged = false): Promise<RejectionOutcome> {
  let op = original;
  let error = rejection;
  for (let resends = 0; isStale(error); resends += 1) {
    let theirs = asFields(errorBody(error).current);
    if (!theirs && spec.rebase?.latestFrom) {
      try {
        theirs = spec.rebase.latestFrom(await send({ method: 'GET', path: spec.rebase.latestPath?.(op) ?? op.path }), op);
      } catch (e) {
        if (op.method === 'DELETE' && (e as ApiError).status === 404) return { outcome: 'synced', wroteToServer: true };
        return isRetryable(e) ? { outcome: 'retryLater', error: e, op } : refused(op, e as ApiError, spec);
      }
    }
    const conflict = (kind: NewConflict['kind'], fields: string[]): RejectionOutcome => ({
      outcome: 'conflict',
      conflict: { kind, type: op.type, method: op.method, path: op.path, body: theirs && fields.length > 0 ? withoutLanded(op, theirs, fields).body : op.body, args: op.args, entered: op.entered, seenVersions: op.seenVersions, typedOn: op.typedOn, unseen: op.unseen, earlier: op.earlier, base: op.base ?? null, theirs, fields },
    });
    const isDelete = op.method === 'DELETE';
    if (!theirs || typeof theirs.version !== 'number') return conflict(isDelete ? 'deleteStale' : 'stale', []);
    if (isDelete) {
      if (!op.base || op.unseen?.length || !sameRow(op.base, theirs)) return conflict('deleteStale', []);
      op = { ...op, path: withPathVersion(op.path, theirs.version) };
    } else {
      const fields = staleFields(op, theirs, spec);
      const unsent = unsentFields(op, theirs);
      if (op.method === 'PATCH' && fields.length === 0 && unsent.length === 0) return { outcome: 'synced', wroteToServer: false };
      if (fields.length > 0 || op.method !== 'PATCH' || !op.base || !spec.rebase) return conflict('stale', fields);
      op = { ...op, ...rebaseOnto(op, unsent, theirs) };
      if (isMerged) return { outcome: 'requeue', op };
    }
    if (resends === MAX_RESENDS) return { outcome: 'retryLater', error, op };
    try {
      return { outcome: 'synced', response: await send(op), wroteToServer: true, sent: op };
    } catch (e) {
      if (isDelete && (e as ApiError).status === 404) return { outcome: 'synced', wroteToServer: true };
      if (isRetryable(e)) return { outcome: 'retryLater', error: e, op };
      error = e as ApiError;
    }
  }
  return refused(op, error, spec);
}
