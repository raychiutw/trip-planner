import { getOfflineQueue } from '.';
import type { OfflineQueue } from './queueEngine';
import type { NewQueuedOp, QueuedOp } from './queueStore';
import { isNetworkFailure } from './readCache';
import { hasTempId } from './tripOfflineOps';

export type SendOrQueueResult<R> = { queued: false; result: R } | { queued: true; op: QueuedOp };

export function resolveTempId(id: number, queue: OfflineQueue = getOfflineQueue()): number {
  return Number(queue.resolveTempIds(`/${id}`).slice(1));
}

export async function sendOrQueue<R>(
  op: NewQueuedOp,
  direct: () => Promise<R>,
  stamped: Promise<NewQueuedOp> | null = null,
  queue: OfflineQueue = getOfflineQueue(),
): Promise<SendOrQueueResult<R>> {
  const { accountId } = queue.getSnapshot();
  const path = queue.resolveTempIds(op.path);
  if (!hasTempId(path) && queue.getSnapshot().pending === 0) {
    try {
      return { queued: false, result: await direct() };
    } catch (error) {
      if (!isNetworkFailure(error) || !accountId || queue.getSnapshot().accountId !== accountId) throw error;
    }
  }
  const queued = await queue.enqueue({ ...(await stamped ?? op), path }, accountId);
  if (typeof navigator === 'undefined' || navigator.onLine) void queue.flush().catch(() => undefined);
  return { queued: true, op: queued };
}
