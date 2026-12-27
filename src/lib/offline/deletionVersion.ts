import type { NewQueuedOp, QueuedOp } from './queueStore';
import { bodyVersion, pathVersion, rowPath, withPathVersion } from './rowVersion';

export function deleteFromFirstSeenVersion(op: NewQueuedOp, queued: readonly QueuedOp[]): NewQueuedOp {
  const seen = pathVersion(op.path);
  if (op.method !== 'DELETE' || seen === null) return op;
  const edited = queued.filter((q) => q.method === 'PATCH' && q.path === rowPath(op.path)).map((q) => bodyVersion(q.body) ?? seen);
  const first = Math.min(seen, ...edited);
  return first === seen ? op : { ...op, path: withPathVersion(op.path, first) };
}
