import { ApiError } from '../errors';
import type { ConflictAwareSpec } from './conflictSpec';
import type { NewConflict } from './conflictStore';
import { unsentFields } from './editHistory';
import { asFields, type Fields } from './fieldMerge';
import type { QueuedOp } from './queueStore';
import { withPathVersion } from './rowVersion';
import { sameRow } from './sameRecord';
import { rebaseOnto, staleFields } from './rebase';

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
const isStale = (error: ApiError) => error.status === 409 && error.code === 'STALE_ENTRY';

export async function settleRejection(op: QueuedOp, rejection: ApiError, spec: ConflictAwareSpec, send: Send): Promise<RejectionOutcome> {
  let error = rejection;
  for (let resends = 0; isStale(error); resends += 1) {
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
      conflict: { kind, type: op.type, method: op.method, path: op.path, body: op.body, args: op.args, entered: op.entered, base: op.base ?? null, theirs, fields },
    });
    const isDelete = op.method === 'DELETE';
    if (!theirs || typeof theirs.version !== 'number') return conflict(isDelete ? 'deleteStale' : 'stale', []);
    let resend: QueuedOp;
    if (isDelete) {
      if (!op.base || !sameRow(op.base, theirs)) return conflict('deleteStale', []);
      resend = { ...op, path: withPathVersion(op.path, theirs.version) };
    } else {
      const fields = staleFields(op, theirs, spec);
      const unsent = unsentFields(op, theirs);
      if (op.method === 'PATCH' && fields.length === 0 && unsent.length === 0) return { outcome: 'synced' };
      if (fields.length > 0 || op.method !== 'PATCH' || !op.base || !spec.rebase) return conflict('stale', fields);
      resend = { ...op, ...rebaseOnto(op, unsent, theirs) };
    }
    if (resends === MAX_RESENDS) return { outcome: 'retryLater', error };
    try {
      await send(resend);
      return { outcome: 'synced' };
    } catch (e) {
      if (isDelete && (e as ApiError).status === 404) return { outcome: 'synced' };
      if (isRetryable(e)) return { outcome: 'retryLater', error: e };
      error = e as ApiError;
    }
  }
  return refused(op, error, spec);
}
