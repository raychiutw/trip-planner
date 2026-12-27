import { ApiError } from '../errors';
import type { ConflictAwareSpec, OfflineOpSpec } from './conflictSpec';
import type { ConflictRecord, OfflineConflictStore } from './conflictStore';
import { deleteFromFirstSeenVersion } from './deletionVersion';
import { createDelivery, type OfflineSend } from './delivery';
import { stampedOp } from './editHistory';
import { createEditStamper } from './editStamper';
import { asFields } from './fieldMerge';
import { createInProcessLock, type OfflineLock } from './offlineLock';
import type { NewQueuedOp, OfflineQueueStore, QueuedOp } from './queueStore';
import { rowPath, versionOf } from './rowVersion';
import { createSavedEdits } from './savedEdits';
import { createSyncedRows } from './syncedRows';

export type { OfflineOpSpec, SyncedRow } from './conflictSpec';
export type { OfflineSend } from './delivery';

export interface OfflineQueueSnapshot {
  accountId: string | null;
  pending: number;
  paused: boolean;
}

export interface OfflineRejection {
  op: QueuedOp;
  error: ApiError;
}

export interface FlushResult {
  synced: number;
  rejected: OfflineRejection[];
}

export interface OfflineQueueOptions {
  send: OfflineSend;
  store: OfflineQueueStore;
  ops: readonly OfflineOpSpec[];
  onRejected?: (rejection: OfflineRejection) => void;
  onSynced?: (op: QueuedOp, response: unknown) => void;
  lock?: OfflineLock;
  conflicts?: OfflineConflictStore;
  onConflict?: (conflict: ConflictRecord, op: QueuedOp) => void;
  onNotAdopted?: (conflict: ConflictRecord, fields: string[]) => void;
}

export function createOfflineQueue({ send, store, ops, onRejected, onSynced, lock = createInProcessLock(), conflicts, onConflict, onNotAdopted }: OfflineQueueOptions) {
  const specs = new Map(ops.map((op) => [op.type, op]));
  const specOf = (type: string) => specs.get(type);
  const listeners = new Set<() => void>();
  let snapshot: OfflineQueueSnapshot = { accountId: null, pending: 0, paused: true };
  let accountConfirmed = false;
  const logouts = new Map<string, number>();

  const records = { store, conflicts, specOf };
  const syncedRows = createSyncedRows({ store, specOf });
  const stamper = createEditStamper({ ...records, resolvePath: (op) => syncedRows.resolve(op).path });
  const savedEdits = createSavedEdits({ ...records, onNotAdopted: (conflict, fields) => { if (snapshot.accountId === conflict.accountId) onNotAdopted?.(conflict, fields); } });

  const update = (next: Partial<OfflineQueueSnapshot>) => {
    const merged = { ...snapshot, ...next };
    if (merged.accountId === snapshot.accountId && merged.pending === snapshot.pending && merged.paused === snapshot.paused) return;
    snapshot = merged;
    for (const listener of listeners) listener();
  };

  const countPending = async (accountId: string | null) => (accountId ? (await store.list(accountId)).length : 0);

  const stamp = <T extends NewQueuedOp>(op: T) => stamper.stampNew(snapshot.accountId, op);

  const refresh = async () => {
    const accountId = snapshot.accountId;
    const pending = await countPending(accountId);
    if (snapshot.accountId === accountId) update({ pending });
  };

  const flushAccount = async (accountId: string): Promise<FlushResult> => {
    const startedAt = logouts.get(accountId);
    return sendQueued(accountId, () => logouts.get(accountId) !== startedAt);
  };

  const sendQueued = async (accountId: string, hasLoggedOut: () => boolean): Promise<FlushResult> => {
    const isCurrent = () => snapshot.accountId === accountId && !hasLoggedOut();
    const canSend = () => isCurrent() && !snapshot.paused;
    const deliver = createDelivery({ ...records, send, settleDropped: savedEdits.settleDropped, onConflict: (conflict, op) => { if (isCurrent()) onConflict?.(conflict, op); } });
    await stamper.adoptOlderFormat(accountId);
    let synced = 0;
    const rejected: OfflineRejection[] = [];
    for (;;) {
      const [next] = await store.list(accountId);
      if (!next || !canSend()) break;
      const delivery = await deliver({ accountId, hasLoggedOut, canSend }, next.method === 'PATCH' ? stampedOp(next) : next);
      if (delivery.outcome === 'stopped') break;
      if (delivery.outcome === 'requeued') continue;
      if (delivery.outcome === 'retryLater') {
        if (delivery.error instanceof ApiError && delivery.error.status === 401 && isCurrent()) update({ paused: true });
        break;
      }
      const { op } = delivery;
      if (delivery.outcome === 'rejected') {
        await store.remove(accountId, op.seq);
        const rejection = { op, error: delivery.error };
        rejected.push(rejection);
        if (isCurrent()) onRejected?.(rejection);
        continue;
      }
      const { saved, response, wroteToServer, sent } = delivery;
      await savedEdits.settleSaved(accountId, stamper.withLastStamp(saved), { seq: op.seq, wroteToServer, sent, version: versionOf(asFields(response)?.version) }).catch(() => undefined);
      if (op.method === 'DELETE') await savedEdits.dropConflicts(accountId, op.path).catch(() => undefined);
      if (op.method === 'PUT') await savedEdits.markEarlier(accountId, op.path, op.body).catch(() => undefined);
      if (op.method === 'DELETE' || op.method === 'PUT') await store.rememberSaved(accountId, rowPath(op.path), null).catch(() => undefined);
      await store.remove(accountId, op.seq);
      synced++;
      await syncedRows.apply(accountId, op, response);
      if (isCurrent()) onSynced?.(op, response);
    }
    await refresh();
    return { synced, rejected };
  };

  let loggingOut: Promise<void> = Promise.resolve();
  const clearAccount = async () => {
    const current = snapshot.accountId;
    if (current) logouts.set(current, (logouts.get(current) ?? 0) + 1);
    accountConfirmed = false;
    update({ accountId: null, pending: 0, paused: true });
    const accountId = current ?? (await store.getAccountId());
    if (accountId) await store.clear(accountId);
    if (accountId) await conflicts?.clear(accountId);
    if (snapshot.accountId === null) await store.setAccountId(null);
  };

  const lockQueue = <T>(accountId: string, fn: () => Promise<T>) => {
    const startedAt = logouts.get(accountId);
    return lock(`tripline-offline-queue:${accountId}`, async () => {
      try {
        return await fn();
      } finally {
        const hasLoggedOut = logouts.get(accountId) !== startedAt;
        if (hasLoggedOut) await loggingOut.catch(() => undefined);
        if (hasLoggedOut && snapshot.accountId !== accountId && (await store.getAccountId()) !== accountId) {
          await store.clear(accountId);
          await conflicts?.clear(accountId);
        }
      }
    });
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async restore() {
      const accountId = await store.getAccountId();
      const pending = await countPending(accountId);
      if (accountConfirmed) return;
      update({ accountId, pending, paused: true });
    },
    async setAccount(accountId: string | null) {
      if (accountId === null) {
        update({ paused: true });
        return;
      }
      accountConfirmed = true;
      await store.setAccountId(accountId);
      update({ accountId, pending: await countPending(accountId), paused: false });
    },
    async releaseAccount() {
      accountConfirmed = true;
      update({ accountId: null, pending: 0, paused: true });
      await store.setAccountId(null);
    },
    logout() {
      loggingOut = clearAccount();
      return loggingOut;
    },
    async listPending(): Promise<QueuedOp[]> {
      const accountId = snapshot.accountId;
      return accountId ? store.list(accountId) : [];
    },
    stamp,
    specOf: (type: string): ConflictAwareSpec | undefined => specOf(type),
    async enqueue(op: NewQueuedOp, madeBy = snapshot.accountId): Promise<QueuedOp> {
      if (!specs.has(op.type)) throw new Error(`未註冊的離線操作：${op.type}`);
      const accountId = snapshot.accountId;
      if (!accountId) throw new Error('尚未確認帳號，不能排入離線佇列');
      const next = deleteFromFirstSeenVersion(syncedRows.resolve(await stamp(op)), await store.list(accountId));
      if (madeBy !== accountId || snapshot.accountId !== accountId) throw new Error('帳號已經換了，這筆不排入離線佇列');
      const queued = await store.append(accountId, next);
      await refresh();
      return queued;
    },
    resolveTempIds(path: string): string {
      return syncedRows.resolve({ type: '', method: 'POST', path }).path;
    },
    async flush(): Promise<FlushResult> {
      const accountId = snapshot.accountId;
      if (!accountId) return { synced: 0, rejected: [] };
      return lockQueue(accountId, () => flushAccount(accountId));
    },
    async exclusive<T>(fn: () => Promise<T>): Promise<T> {
      const accountId = snapshot.accountId;
      return accountId ? lockQueue(accountId, fn) : fn();
    },
    async markSaved(op: NewQueuedOp, savedBy = snapshot.accountId): Promise<void> {
      const saved = await stamp(op);
      const accountId = snapshot.accountId;
      if (!accountId || accountId !== savedBy) return;
      await lockQueue(accountId, async () => {
        await stamper.adoptOlderFormat(accountId);
        if (op.method === 'DELETE') {
          await savedEdits.dropConflicts(accountId, saved.path);
          await store.rememberSaved(accountId, rowPath(saved.path), null);
          return;
        }
        if (await savedEdits.settleSaved(accountId, stamper.withLastStamp(syncedRows.resolve(saved)))) await flushAccount(accountId);
      });
    },
  };
}

export type OfflineQueue = ReturnType<typeof createOfflineQueue>;
