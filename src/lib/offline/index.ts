import { typedApi, unwrap } from '../api/typed';
import { getNewApiAuth } from '../auth';
import { ApiError } from '../errors';
import { browserLock } from './offlineLock';
import { createOfflineQueue, type OfflineOpSpec, type OfflineQueue, type OfflineRejection, type OfflineSend } from './queueEngine';
import { createIdbQueueStore, type QueuedOp } from './queueStore';
import { createIdbReadCacheStore, createReadCache, type ReadCache } from './readCache';
import { TRIP_OFFLINE_OPS } from './tripOfflineOps';
import { createConflictInbox, type ConflictInbox } from './conflictInbox';
import { createIdbConflictStore, type ConflictRecord } from './conflictStore';
import { EXPENSE_OFFLINE_OPS } from '../expense/ops';

export const APP_OFFLINE_OPS: readonly OfflineOpSpec[] = [...TRIP_OFFLINE_OPS, ...EXPENSE_OFFLINE_OPS];

const syncedListeners = new Set<(op: QueuedOp, response: unknown) => void>();

export function onOfflineSynced(listener: (op: QueuedOp, response: unknown) => void): () => void {
  syncedListeners.add(listener);
  return () => { syncedListeners.delete(listener); };
}

const rejectionListeners = new Set<(rejection: OfflineRejection) => void>();

export function onOfflineRejected(listener: (rejection: OfflineRejection) => void): () => void {
  rejectionListeners.add(listener);
  return () => { rejectionListeners.delete(listener); };
}

type ConflictListener = (op: QueuedOp, conflict: ConflictRecord) => void;
const conflictListeners = new Set<ConflictListener>();

export function onOfflineConflict(listener: ConflictListener): () => void {
  conflictListeners.add(listener);
  return () => { conflictListeners.delete(listener); };
}

type NotAdoptedListener = (conflict: ConflictRecord, fields: string[]) => void;
const notAdoptedListeners = new Set<NotAdoptedListener>();

export function onEarlierEditNotAdopted(listener: NotAdoptedListener): () => void {
  notAdoptedListeners.add(listener);
  return () => { notAdoptedListeners.delete(listener); };
}

type UntypedCaller = (path: string, options?: { body?: unknown }) => Promise<{ ok: boolean }>;
const callers = typedApi as unknown as Record<'get' | 'post' | 'put' | 'patch' | 'delete', UntypedCaller>;

export const sendViaTypedApi: OfflineSend = async (method, path, body) =>
  unwrap(await callers[method.toLowerCase() as Lowercase<typeof method>](path, body === undefined ? {} : { body }));

const sendAsQueueAccount: OfflineSend = async (method, path, body) => {
  const signedIn = getNewApiAuth().getAccount();
  if (signedIn && signedIn !== getOfflineQueue().getSnapshot().accountId) throw new ApiError('AUTH_REQUIRED', 401);
  return sendViaTypedApi(method, path, body);
};

let singleton: OfflineQueue | null = null;
let inbox: ConflictInbox | null = null;
const conflictStore = createIdbConflictStore();

export function getOfflineQueue(): OfflineQueue {
  singleton ??= createOfflineQueue({
    send: sendAsQueueAccount,
    store: createIdbQueueStore(),
    ops: APP_OFFLINE_OPS,
    lock: browserLock(),
    onRejected: (rejection) => { for (const listener of rejectionListeners) listener(rejection); },
    onSynced: (op, response) => { for (const listener of syncedListeners) listener(op, response); },
    conflicts: conflictStore,
    onConflict: (conflict, op) => { for (const listener of conflictListeners) listener(op, conflict); },
    onNotAdopted: (conflict, fields) => { for (const listener of notAdoptedListeners) listener(conflict, fields); },
  });
  return singleton;
}

export const rememberAccountOnly = (id: string): Promise<void> => createIdbQueueStore().setAccountId(id);
export const storedAccountId = (): Promise<string | null> => createIdbQueueStore().getAccountId();

export async function rememberedAccountId(): Promise<string | null> {
  const queue = getOfflineQueue();
  await queue.restore();
  return queue.getSnapshot().accountId;
}

let readCache: ReadCache | null = null;

export function getReadCache(): ReadCache {
  readCache ??= createReadCache({ store: createIdbReadCacheStore(), queue: getOfflineQueue(), ops: APP_OFFLINE_OPS });
  return readCache;
}

export function getConflictInbox(): ConflictInbox {
  inbox ??= createConflictInbox({ store: conflictStore, queue: getOfflineQueue() });
  return inbox;
}
