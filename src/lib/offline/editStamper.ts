import type { ConflictAwareSpec } from './conflictSpec';
import type { OfflineConflictStore } from './conflictStore';
import { changedFields, lastEntered, withEntered } from './editHistory';
import type { NewQueuedOp, OfflineQueueStore } from './queueStore';
import { inCurrentFormat, seenOnServer } from './seenBase';

interface EditStamperOptions {
  store: OfflineQueueStore;
  conflicts?: OfflineConflictStore;
  specOf: (type: string) => ConflictAwareSpec | undefined;
  resolvePath: (op: NewQueuedOp) => string;
}

export function createEditStamper({ store, conflicts, specOf, resolvePath }: EditStamperOptions) {
  let last = 0;
  const groupsOf = (type: string) => specOf(type)?.rebase?.fieldGroups ?? [];
  const kept = (accountId: string) => Promise.all([store.list(accountId), conflicts?.list(accountId) ?? []]);

  const nextStamp = (keptUntil: number) => {
    last = Math.max(Date.now(), last + 1);
    if (keptUntil >= last) last = keptUntil + 1;
    return last;
  };

  return {
    stamped: <T extends NewQueuedOp>(op: T) => withEntered(op, last),
    async stamp<T extends NewQueuedOp>(accountId: string | null, op: T): Promise<T> {
      if (!['PATCH', 'DELETE'].includes(op.method) || op.entered) return op;
      const [queued, records] = accountId ? await kept(accountId).catch(() => [[], []] as [[], []]) : [[], []];
      const seen = accountId
        ? { ...seenOnServer({ ...op, path: resolvePath(op) }, inCurrentFormat(queued, records, groupsOf), records, groupsOf(op.type)), path: op.path }
        : op;
      if (op.method === 'DELETE') return { ...seen, entered: {} };
      const entered = nextStamp(lastEntered(queued, records));
      return withEntered({ ...seen, entered: { ...seen.entered, ...Object.fromEntries(changedFields(op).map((f) => [f, entered])) } }, entered);
    },
    async adoptOlderFormat(accountId: string): Promise<void> {
      const [queued, records] = await kept(accountId);
      const adopted = inCurrentFormat(queued, records, groupsOf);
      for (const op of adopted.filter((next, i) => next !== queued[i])) await store.replace(accountId, op);
    },
  };
}
