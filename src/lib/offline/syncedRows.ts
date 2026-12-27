import type { OfflineOpSpec, SyncedRow } from './conflictSpec';
import type { NewQueuedOp, OfflineQueueStore, QueuedOp } from './queueStore';
import { rowPath } from './rowVersion';

function replaceId(path: string, from: number, to: number): string {
  const row = rowPath(path);
  return row.split('/').map((seg) => (seg === String(from) ? String(to) : seg)).join('/') + path.slice(row.length);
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

export function createSyncedRows({ store, specOf }: { store: OfflineQueueStore; specOf: (type: string) => OfflineOpSpec | undefined }) {
  const resolvedIds = new Map<number, number>();
  return {
    resolve<T extends NewQueuedOp>(op: T): T {
      let next = op;
      for (const [from, to] of resolvedIds) next = remapOp(next, from, to);
      return next;
    },
    async apply(accountId: string, op: QueuedOp, response: unknown): Promise<void> {
      const row = specOf(op.type)?.syncedRow?.(op, response);
      if (!row || typeof row.id !== 'number') return;
      const synced = op.tempId != null ? `${op.path}/${row.id}` : op.path;
      if (op.tempId != null) resolvedIds.set(op.tempId, row.id);
      for (const later of await store.list(accountId)) {
        let next = op.tempId != null ? remapOp(later, op.tempId, row.id) : later;
        if (typeof row.version === 'number' && next.path === synced) next = withExpectedVersion(next, row);
        if (next !== later) await store.replace(accountId, next);
      }
    },
  };
}
