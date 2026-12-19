import { typedApi, unwrap } from '../api/typed';
import { browserLock, createOfflineQueue, type OfflineOpSpec, type OfflineQueue, type OfflineRejection, type OfflineSend } from './queueEngine';
import { createIdbQueueStore } from './queueStore';
import { createConflictInbox, type ConflictInbox } from './conflictInbox';
import { createIdbConflictStore } from './conflictStore';
import { EXPENSE_OFFLINE_OPS } from '../expense/ops';

export const APP_OFFLINE_OPS: readonly OfflineOpSpec[] = [...EXPENSE_OFFLINE_OPS];

const rejectionListeners = new Set<(rejection: OfflineRejection) => void>();

export function onOfflineRejected(listener: (rejection: OfflineRejection) => void): () => void {
  rejectionListeners.add(listener);
  return () => { rejectionListeners.delete(listener); };
}

type UntypedCaller = (path: string, options?: { body?: unknown }) => Promise<{ ok: boolean }>;
const callers = typedApi as unknown as Record<'post' | 'put' | 'patch' | 'delete', UntypedCaller>;

export const sendViaTypedApi: OfflineSend = async (method, path, body) =>
  unwrap(await callers[method.toLowerCase() as Lowercase<typeof method>](path, body === undefined ? {} : { body }));

let singleton: OfflineQueue | null = null;
let inbox: ConflictInbox | null = null;
const conflictStore = createIdbConflictStore();

export function getOfflineQueue(): OfflineQueue {
  singleton ??= createOfflineQueue({
    send: sendViaTypedApi,
    store: createIdbQueueStore(),
    ops: APP_OFFLINE_OPS,
    lock: browserLock(),
    onRejected: (rejection) => { for (const listener of rejectionListeners) listener(rejection); },
    conflicts: conflictStore,
    onConflict: () => { void getConflictInbox().refresh().catch(() => undefined); },
  });
  return singleton;
}

export function getConflictInbox(): ConflictInbox {
  inbox ??= createConflictInbox({ store: conflictStore, queue: getOfflineQueue() });
  return inbox;
}
