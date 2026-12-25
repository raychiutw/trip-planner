import { ApiError } from '../errors';
import { combineConflict } from './combineConflict';
import { withoutSaved } from './conflictLeftover';
import type { ConflictAwareSpec } from './conflictSpec';
import type { ConflictRecord, OfflineConflictStore } from './conflictStore';
import { deleteFromFirstSeenVersion } from './deletionVersion';
import { dropOlder, stampedConflict, stampedOp, withEntered } from './editHistory';
import type { NewQueuedOp, OfflineMethod, OfflineQueueStore, QueuedOp } from './queueStore';
import { rowPath } from './rowVersion';
import { isRetryable, keepsRejection, settleRejection } from './settleRejection';

export type OfflineSend = (method: OfflineMethod | 'GET', path: string, body?: unknown) => Promise<unknown>;

export interface SyncedRow {
  id: number;
  version?: number;
  previousVersion?: number;
}

export interface OfflineOpSpec extends ConflictAwareSpec {
  type: string;
  syncedRow?: (op: QueuedOp, response: unknown) => SyncedRow | null | undefined;
  cacheKeys?: (op: QueuedOp) => string[];
  patch?: (cached: unknown, op: QueuedOp, key: string) => unknown;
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
  onSynced?: (op: QueuedOp, response: unknown) => void;
  lock?: OfflineLock;
  conflicts?: OfflineConflictStore;
  onConflict?: (conflict: ConflictRecord, op: QueuedOp) => void;
}

type Outcome = 'synced' | 'retryLater' | 'rejected';

function classify(op: QueuedOp, error: unknown): Outcome {
  if (!(error instanceof ApiError) || isRetryable(error)) return 'retryLater';
  if (op.method === 'DELETE' && error.status === 404) return 'synced';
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

function replaceId(path: string, from: number, to: number): string {
  return path.split('/').map((seg) => (seg === String(from) ? String(to) : seg)).join('/');
}

function remapOp<T extends NewQueuedOp>(op: T, from: number, to: number): T {
  const path = replaceId(op.path, from, to);
  const args = op.args && Object.values(op.args).includes(from)
    ? Object.fromEntries(Object.entries(op.args).map(([k, v]) => [k, v === from ? to : v]))
    : op.args;
  return path === op.path && args === op.args ? op : { ...op, path, args };
}

function withExpectedVersion(op: QueuedOp, { version, previousVersion }: SyncedRow): QueuedOp {
  const body = op.body as Record<string, unknown> | undefined;
  if (version === undefined || !body || typeof body !== 'object' || typeof body.expectedVersion !== 'number' || body.expectedVersion === version) return op;
  if (previousVersion !== undefined && body.expectedVersion !== previousVersion) return op;
  return { ...op, body: { ...body, expectedVersion: version } };
}

export function createOfflineQueue({ send, store, ops, onRejected, onSynced, lock = createInProcessLock(), conflicts, onConflict }: OfflineQueueOptions) {
  const types = new Set(ops.map((op) => op.type));
  const specs = new Map(ops.map((op) => [op.type, op]));
  const resolvedIds = new Map<number, number>();
  const listeners = new Set<() => void>();
  let snapshot: OfflineQueueSnapshot = { accountId: null, pending: 0, paused: true };
  let accountConfirmed = false;
  const logouts = new Map<string, number>();
  let lastEntered = 0;

  const update = (next: Partial<OfflineQueueSnapshot>) => {
    const merged = { ...snapshot, ...next };
    if (merged.accountId === snapshot.accountId && merged.pending === snapshot.pending && merged.paused === snapshot.paused) return;
    snapshot = merged;
    for (const listener of listeners) listener();
  };

  const countPending = async (accountId: string | null) => (accountId ? (await store.list(accountId)).length : 0);

  const lastKept = async (accountId: string): Promise<number> => {
    const [queued, records] = await Promise.all([store.list(accountId), conflicts?.list(accountId) ?? []]);
    const kept = [...queued.map(stampedOp), ...records.map(stampedConflict)];
    const undone = kept.flatMap((k) => (k.undone ? [withEntered(k.undone, 0)] : []));
    return Math.max(0, ...[...kept, ...undone].flatMap((k) => Object.values(k.entered)));
  };

  const stamp = async <T extends NewQueuedOp>(op: T): Promise<T> => {
    if (op.method !== 'PATCH' || op.entered) return op;
    let entered = lastEntered = Math.max(Date.now(), lastEntered + 1);
    const accountId = snapshot.accountId;
    const kept = accountId ? await lastKept(accountId).catch(() => 0) : 0;
    if (kept >= entered) entered = lastEntered = Math.max(lastEntered, kept) + 1;
    return withEntered(op, entered);
  };

  const refresh = async () => {
    const accountId = snapshot.accountId;
    const pending = await countPending(accountId);
    if (snapshot.accountId === accountId) update({ pending });
  };

  const resolveOp = <T extends NewQueuedOp>(op: T): T => {
    let next = op;
    for (const [from, to] of resolvedIds) next = remapOp(next, from, to);
    return next;
  };

  const applySyncedRow = async (accountId: string, op: QueuedOp, response: unknown) => {
    const row = specs.get(op.type)?.syncedRow?.(op, response);
    if (!row || typeof row.id !== 'number') return;
    const rowPath = op.tempId != null ? `${op.path}/${row.id}` : op.path;
    if (op.tempId != null) resolvedIds.set(op.tempId, row.id);
    for (const later of await store.list(accountId)) {
      let next = op.tempId != null ? remapOp(later, op.tempId, row.id) : later;
      if (typeof row.version === 'number' && next.path === rowPath) next = withExpectedVersion(next, row);
      if (next !== later) await store.replace(accountId, next);
    }
  };

  const settleSaved = async (accountId: string, saved: NewQueuedOp, seq?: number): Promise<boolean> => {
    if (saved.method !== 'PATCH') return false;
    const done = withEntered(saved, lastEntered);
    const undoneLeft = (undone?: NewQueuedOp) => {
      const rest = undone && dropOlder(withEntered(undone, 0), done);
      return rest === 'empty' ? undefined : rest ? { ...rest, base: rest.base ?? undefined } : undone;
    };
    for (const later of await store.list(accountId)) {
      if (later.seq === seq || rowPath(later.path) !== saved.path) continue;
      const rest = later.method === 'PATCH' ? dropOlder(stampedOp(later), done) : null;
      if (rest === 'empty') await store.remove(accountId, later.seq);
      else if (rest) await store.replace(accountId, rest);
      else if (undoneLeft(later.undone) !== later.undone) await store.replace(accountId, { ...later, undone: undoneLeft(later.undone) });
    }
    let sending = false;
    for (const record of (await conflicts?.list(accountId)) ?? []) {
      if (rowPath(record.path) !== saved.path) continue;
      if (undoneLeft(record.undone) !== record.undone) await conflicts?.apply(accountId, { put: { ...record, undone: undoneLeft(record.undone) } });
      const after = record.method === 'PATCH' ? withoutSaved(record, done, specs.get(record.type)) : null;
      if (!after) continue;
      if (after !== 'empty' && 'keep' in after) {
        await conflicts?.apply(accountId, { put: after.keep });
        continue;
      }
      if (after !== 'empty') {
        await store.append(accountId, after.send);
        sending = true;
      }
      await conflicts?.remove(accountId, record.id);
    }
    return sending;
  };

  const dropConflicts = async (accountId: string, path: string) => {
    const gone = ((await conflicts?.list(accountId)) ?? []).filter((c) => rowPath(c.path) === rowPath(path));
    if (gone.length > 0) await conflicts?.apply(accountId, { remove: gone.map((c) => c.id) });
  };

  const flushAccount = async (accountId: string): Promise<FlushResult> => {
    const startedAt = logouts.get(accountId);
    try {
      return await sendQueued(accountId);
    } finally {
      if (logouts.get(accountId) !== startedAt && snapshot.accountId !== accountId) {
        await store.clear(accountId);
        await conflicts?.clear(accountId);
      }
    }
  };

  const sendQueued = async (accountId: string): Promise<FlushResult> => {
    const isCurrent = () => snapshot.accountId === accountId;
    const resend: OfflineSend = async (method, path, body) => {
      if (!isCurrent() || snapshot.paused) throw new ApiError('NET_ABORTED', 0);
      return send(method, path, body);
    };
    let synced = 0;
    const rejected: OfflineRejection[] = [];
    for (;;) {
      const [next] = await store.list(accountId);
      const op = next?.method === 'PATCH' ? stampedOp(next) : next;
      if (!op || snapshot.paused || !isCurrent()) break;
      let outcome: Outcome = 'synced';
      let saved: NewQueuedOp = op;
      let failure: unknown;
      let response: unknown;
      try {
        response = await send(op.method, op.path, op.body);
      } catch (e) {
        failure = e;
        outcome = classify(op, e);
        const spec = specs.get(op.type);
        if (outcome === 'rejected' && conflicts && spec && (spec.rebase || keepsRejection(e as ApiError, spec))) {
          const settled = await settleRejection(op, e as ApiError, spec, (o) => resend(o.method, o.path, o.body));
          if (settled.outcome === 'conflict') {
            const combined = combineConflict(op, settled.conflict, await store.list(accountId), await conflicts.list(accountId), spec);
            const kept = combined.conflict;
            const replaced = combined.replaced.map((c) => c.id);
            const reused = kept && combined.replaced[combined.replaced.length - 1];
            const record = reused ? { ...reused, ...kept } : kept ? await conflicts.apply(accountId, { add: kept }) : null;
            if (reused) await conflicts.apply(accountId, { put: record!, remove: replaced.filter((id) => id !== reused.id) });
            await store.apply(accountId, {
              put: combined.requeue,
              append: kept?.kind === 'rejected' ? op.undone : undefined,
              remove: [op, ...combined.absorbed].map((o) => o.seq).filter((seq) => seq !== combined.requeue?.seq),
            });
            if (!kept && replaced.length > 0) await conflicts.apply(accountId, { remove: replaced });
            if (record && isCurrent()) onConflict?.(record, op);
            if (record || combined.requeue) continue;
            outcome = 'synced';
            failure = undefined;
            if (combined.saved) saved = { ...op, ...combined.saved, base: combined.saved.base ?? undefined };
          } else {
            outcome = settled.outcome;
            failure = settled.outcome === 'synced' ? undefined : settled.error;
          }
        }
      }
      if (outcome === 'retryLater') {
        if (failure instanceof ApiError && failure.status === 401 && isCurrent()) update({ paused: true });
        break;
      }
      if (outcome === 'synced') await settleSaved(accountId, saved, op.seq).catch(() => undefined);
      if (outcome === 'synced' && op.method === 'DELETE') await dropConflicts(accountId, op.path).catch(() => undefined);
      await store.remove(accountId, op.seq);
      if (outcome === 'synced') {
        synced++;
        await applySyncedRow(accountId, op, response);
        if (isCurrent()) onSynced?.(op, response);
      } else {
        const rejection = { op, error: failure as ApiError };
        rejected.push(rejection);
        if (isCurrent()) onRejected?.(rejection);
      }
    }
    await refresh();
    return { synced, rejected };
  };

  const lockQueue = <T>(accountId: string, fn: () => Promise<T>) => lock(`tripline-offline-queue:${accountId}`, fn);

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
      const current = snapshot.accountId;
      if (current) logouts.set(current, (logouts.get(current) ?? 0) + 1);
      accountConfirmed = false;
      update({ accountId: null, pending: 0, paused: true });
      const accountId = current ?? (await store.getAccountId());
      if (accountId) await store.clear(accountId);
      if (accountId) await conflicts?.clear(accountId);
      if (snapshot.accountId === null) await store.setAccountId(null);
    },
    async listPending(): Promise<QueuedOp[]> {
      const accountId = snapshot.accountId;
      return accountId ? store.list(accountId) : [];
    },
    stamp,
    specOf: (type: string): ConflictAwareSpec | undefined => specs.get(type),
    async enqueue(op: NewQueuedOp, madeBy = snapshot.accountId): Promise<QueuedOp> {
      if (!types.has(op.type)) throw new Error(`未註冊的離線操作：${op.type}`);
      const accountId = snapshot.accountId;
      if (!accountId) throw new Error('尚未確認帳號，不能排入離線佇列');
      const next = deleteFromFirstSeenVersion(resolveOp(await stamp(op)), await store.list(accountId));
      if (madeBy !== accountId || snapshot.accountId !== accountId) throw new Error('帳號已經換了，這筆不排入離線佇列');
      const queued = await store.append(accountId, next);
      await refresh();
      return queued;
    },
    resolveTempIds(path: string): string {
      return resolveOp({ type: '', method: 'POST', path }).path;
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
        if (await settleSaved(accountId, resolveOp(saved))) await flushAccount(accountId);
      });
    },
  };
}

export type OfflineQueue = ReturnType<typeof createOfflineQueue>;
