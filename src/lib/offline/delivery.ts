import { ApiError } from '../errors';
import { combineConflict, mergeWithLater } from './combineConflict';
import type { ConflictAwareSpec } from './conflictSpec';
import type { ConflictRecord, NewConflict, OfflineConflictStore } from './conflictStore';
import type { OfflineRecords } from './offlineRecords';
import type { NewQueuedOp, OfflineMethod, QueuedOp } from './queueStore';
import { withStaleVersionIfUnseen } from './rebase';
import type { SavedEdits } from './savedEdits';
import { isRetryable, isStale, keepsRejection, settleRejection } from './settleRejection';

export type OfflineSend = (method: OfflineMethod | 'GET', path: string, body?: unknown) => Promise<unknown>;

export type Delivery =
  | { outcome: 'synced'; op: QueuedOp; saved: NewQueuedOp; response?: unknown; wroteToServer: boolean; sent?: QueuedOp }
  | { outcome: 'rejected'; op: QueuedOp; error: ApiError }
  | { outcome: 'retryLater'; error: unknown }
  | { outcome: 'requeued' }
  | { outcome: 'stopped' };

export interface DeliverySession {
  accountId: string;
  hasLoggedOut: () => boolean;
  canSend: () => boolean;
}

interface DeliveryOptions extends OfflineRecords {
  send: OfflineSend;
  onConflict: (conflict: ConflictRecord, op: QueuedOp) => void;
  settleDropped: SavedEdits['settleDropped'];
}

export function createDelivery({ send, store, conflicts, specOf, onConflict, settleDropped }: DeliveryOptions) {
  const keepConflict = async (accountId: string, records: OfflineConflictStore, op: QueuedOp, conflict: NewConflict, spec: ConflictAwareSpec): Promise<Delivery> => {
    const combined = combineConflict(op, conflict, await store.list(accountId), await records.list(accountId), (type) => specOf(type) ?? spec);
    const kept = combined.conflict;
    const replaced = combined.replaced.map((c) => c.id);
    const reused = kept && combined.replaced[combined.replaced.length - 1];
    const record = reused ? { ...reused, ...kept, earlier: kept.earlier } : kept ? await records.apply(accountId, { add: kept }) : null;
    if (reused) await records.apply(accountId, { put: record!, remove: replaced.filter((id) => id !== reused.id) });
    await store.apply(accountId, {
      put: combined.requeue,
      append: kept?.kind === 'rejected' ? op.undone : undefined,
      remove: [op, ...combined.absorbed].map((o) => o.seq).filter((seq) => seq !== combined.requeue?.seq),
    });
    if (!kept && replaced.length > 0) await records.apply(accountId, { remove: replaced });
    if (record) onConflict(record, op);
    if (record || combined.requeue) return { outcome: 'requeued' };
    return { outcome: 'synced', op, saved: combined.saved ? { ...op, ...combined.saved, base: combined.saved.base ?? undefined } : op, wroteToServer: false };
  };

  const settleRefusal = async ({ accountId, hasLoggedOut, canSend }: DeliverySession, sent: QueuedOp, error: ApiError): Promise<Delivery> => {
    const spec = specOf(sent.type);
    const merged = spec?.rebase && isStale(error) ? mergeWithLater(sent, await store.list(accountId), spec) : null;
    if (merged) await store.apply(accountId, merged);
    const op = merged?.put ?? sent;
    if (!conflicts || !spec || !(spec.rebase || keepsRejection(error, spec))) return { outcome: 'rejected', op, error };
    const settled = await settleRejection(op, error, spec, async (o) => {
      if (!canSend()) throw new ApiError('NET_ABORTED', 0);
      return send(o.method, o.path, o.body);
    }, !!merged);
    if (hasLoggedOut()) return { outcome: 'stopped' };
    switch (settled.outcome) {
      case 'requeue':
        await settleDropped(accountId, op, settled.op);
        await store.replace(accountId, settled.op);
        return { outcome: 'requeued' };
      case 'conflict':
        await settleDropped(accountId, op, settled.conflict);
        return keepConflict(accountId, conflicts, op, settled.conflict, spec);
      case 'synced':
        return { outcome: 'synced', op, saved: op, response: settled.response, wroteToServer: settled.wroteToServer, sent: settled.sent };
      case 'retryLater':
        if (settled.op !== op) {
          await settleDropped(accountId, op, settled.op);
          await store.replace(accountId, settled.op);
        }
        return { outcome: 'retryLater', error: settled.error };
      case 'rejected':
        return { outcome: 'rejected', op, error: settled.error };
    }
  };

  return async (session: DeliverySession, op: QueuedOp): Promise<Delivery> => {
    let delivery: Delivery;
    try {
      const { path, body } = withStaleVersionIfUnseen(op, specOf(op.type));
      delivery = { outcome: 'synced', op, saved: op, response: await send(op.method, path, body), wroteToServer: true };
    } catch (error) {
      if (session.hasLoggedOut()) return { outcome: 'stopped' };
      if (isRetryable(error)) return { outcome: 'retryLater', error };
      if (op.method === 'DELETE' && (error as ApiError).status === 404) return { outcome: 'synced', op, saved: op, wroteToServer: true };
      delivery = await settleRefusal(session, op, error as ApiError);
    }
    return session.hasLoggedOut() ? { outcome: 'stopped' } : delivery;
  };
}
