import { asFields } from './fieldMerge';
import type { NewQueuedOp, QueuedOp } from './queueStore';
import { rowPath, versionOf, withPathVersion } from './rowVersion';

export function deleteFromFirstSeenVersion(op: NewQueuedOp, queued: readonly QueuedOp[]): NewQueuedOp {
  const seen = Number(new URLSearchParams(op.path.split('?')[1]).get('expectedVersion'));
  if (op.method !== 'DELETE' || !seen) return op;
  const edited = queued.filter((q) => q.method === 'PATCH' && q.path === rowPath(op.path)).map((q) => versionOf(asFields(q.body)?.expectedVersion) ?? seen);
  const first = Math.min(seen, ...edited);
  return first === seen ? op : { ...op, path: withPathVersion(op.path, first) };
}
