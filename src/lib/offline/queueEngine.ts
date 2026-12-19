import { ApiError } from '../errors';
import type { ConflictRecord, OfflineConflictStore } from './conflictStore';
import { settleRejection, type ConflictAwareSpec } from './conflicts';
import type { NewQueuedOp, OfflineMethod, OfflineQueueStore, QueuedOp } from './queueStore';

export type OfflineSend = (method: OfflineMethod, path: string, body?: unknown) => Promise<unknown>;

export interface OfflineOpSpec extends ConflictAwareSpec {
  type: string;
}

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

export type OfflineLock = <T>(name: string, fn: () => Promise<T>) => Promise<T>;

export interface OfflineQueueOptions {
  send: OfflineSend;
  store: OfflineQueueStore;
  ops: readonly OfflineOpSpec[];
  onRejected?: (rejection: OfflineRejection) => void;
  lock?: OfflineLock;
  conflicts?: OfflineConflictStore;
  onConflict?: (conflict: ConflictRecord) => void;
}

type Outcome = 'synced' | 'retryLater' | 'rejected';

function classify(op: QueuedOp, error: unknown): Outcome {
  if (!(error instanceof ApiError)) return 'retryLater';
  const { status, code } = error;
  if (status === 0 || status >= 500 || status === 401 || status === 403 || status === 429 || code.startsWith('SYS_')) return 'retryLater';
  if (op.method === 'DELETE' && status === 404) return 'synced';
  return 'rejected';
}

export function createInProcessLock(): OfflineLock {
  const tails = new Map<string, Promise<unknown>>();
  return (name, fn) => {
    const run = (tails.get(name) ?? Promise.resolve()).then(fn, fn);
    const tail = run.catch(() => undefined);
    tails.set(name, tail);
    void tail.then(() => { if (tails.get(name) === tail) tails.delete(name); });
    return run;
  };
}

export function browserLock(): OfflineLock {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return createInProcessLock();
  return (name, fn) => locks.request(name, fn);
}

export function createOfflineQueue({ send, store, ops, onRejected, lock = createInProcessLock(), conflicts, onConflict }: OfflineQueueOptions) {
  const types = new Set(ops.map((op) => op.type));
  const specs = new Map(ops.map((op) => [op.type, op]));
  const listeners = new Set<() => void>();
  let snapshot: OfflineQueueSnapshot = { accountId: null, pending: 0, paused: true };
  let accountConfirmed = false;

  const update = (next: Partial<OfflineQueueSnapshot>) => {
    const merged = { ...snapshot, ...next };
    if (merged.accountId === snapshot.accountId && merged.pending === snapshot.pending && merged.paused === snapshot.paused) return;
    snapshot = merged;
    for (const listener of listeners) listener();
  };

  const countPending = async (accountId: string | null) => (accountId ? (await store.list(accountId)).length : 0);

  const refresh = async () => {
    const accountId = snapshot.accountId;
    const pending = await countPending(accountId);
    if (snapshot.accountId === accountId) update({ pending });
  };

  const flushAccount = async (accountId: string): Promise<FlushResult> => {
    let synced = 0;
    const rejected: OfflineRejection[] = [];
    let stopped = false;
    let batch = await store.list(accountId);
    while (batch.length > 0 && !stopped) {
      for (const op of batch) {
        if (snapshot.paused || snapshot.accountId !== accountId) { stopped = true; break; }
        let outcome: Outcome = 'synced';
        let failure: unknown;
        try {
          await send(op.method, op.path, op.body);
        } catch (e) {
          failure = e;
          outcome = classify(op, e);
          const spec = specs.get(op.type);
          if (outcome === 'rejected' && conflicts && (spec?.keepWhenRejected || spec?.rebase)) {
            const settled = await settleRejection(op, e as ApiError, spec, (o) => send(o.method, o.path, o.body));
            if (settled.outcome === 'conflict') {
              const record = await conflicts.add(accountId, settled.conflict);
              onConflict?.(record);
              await store.remove(accountId, op.seq);
              continue;
            }
            outcome = settled.outcome;
            failure = settled.outcome === 'synced' ? undefined : settled.error;
          }
        }
        if (outcome === 'retryLater') {
          if (failure instanceof ApiError && failure.status === 401) update({ paused: true });
          stopped = true;
          break;
        }
        await store.remove(accountId, op.seq);
        if (outcome === 'synced') {
          synced++;
        } else {
          const rejection = { op, error: failure as ApiError };
          rejected.push(rejection);
          onRejected?.(rejection);
        }
      }
      if (!stopped) batch = await store.list(accountId);
    }
    await refresh();
    return { synced, rejected };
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
    async logout() {
      const accountId = snapshot.accountId ?? (await store.getAccountId());
      accountConfirmed = false;
      if (accountId) await store.clear(accountId);
      if (accountId) await conflicts?.clear(accountId);
      await store.setAccountId(null);
      update({ accountId: null, pending: 0, paused: true });
    },
    async listPending(): Promise<QueuedOp[]> {
      const accountId = snapshot.accountId;
      return accountId ? store.list(accountId) : [];
    },
    async enqueue(op: NewQueuedOp): Promise<QueuedOp> {
      if (!types.has(op.type)) throw new Error(`未註冊的離線操作：${op.type}`);
      const accountId = snapshot.accountId;
      if (!accountId) throw new Error('尚未確認帳號，不能排入離線佇列');
      const queued = await store.append(accountId, op);
      await refresh();
      return queued;
    },
    async flush(): Promise<FlushResult> {
      const accountId = snapshot.accountId;
      if (!accountId) return { synced: 0, rejected: [] };
      return lock(`tripline-offline-queue:${accountId}`, () => flushAccount(accountId));
    },
  };
}

export type OfflineQueue = ReturnType<typeof createOfflineQueue>;
