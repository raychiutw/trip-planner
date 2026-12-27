import { changedFields, lastEntered, withEntered } from './editHistory';
import type { OfflineRecords } from './offlineRecords';
import { asFields } from './fieldMerge';
import type { NewQueuedOp, QueuedOp, SavedFields } from './queueStore';
import { rowPath } from './rowVersion';
import { inCurrentFormat, seenOnServer, startFromMySaves } from './seenBase';

interface EditStamperOptions extends OfflineRecords {
  resolvePath: (op: NewQueuedOp) => string;
}

export function createEditStamper({ store, conflicts, specOf, resolvePath }: EditStamperOptions) {
  let last = 0;
  const groupsOf = (type: string) => specOf(type)?.rebase?.fieldGroups ?? [];
  const kept = (accountId: string) => Promise.all([store.list(accountId), conflicts?.list(accountId) ?? []]);

  const waitingCreate = (queued: readonly QueuedOp[], row: string): SavedFields => {
    const [create] = queued.filter((q) => q.method === 'PUT' && rowPath(q.path) === row).slice(-1);
    return Object.fromEntries(Object.entries(asFields(create?.body) ?? {}).map(([f, value]) => [f, { value, version: 1 }]));
  };

  const nextStamp = (keptUntil: number) => {
    last = Math.max(Date.now(), last + 1);
    if (keptUntil >= last) last = keptUntil + 1;
    return last;
  };

  return {
    withLastStamp: <T extends NewQueuedOp>(op: T) => withEntered(op, last),
    async stampNew<T extends NewQueuedOp>(accountId: string | null, op: T): Promise<T> {
      if (!['PATCH', 'DELETE'].includes(op.method) || op.entered) return op;
      const [queued, records] = accountId ? await kept(accountId).catch(() => [[], []] as [[], []]) : [[], []];
      const path = resolvePath(op);
      const shown = accountId
        ? { ...seenOnServer({ ...op, path }, inCurrentFormat(queued, records, groupsOf), records, groupsOf(op.type)), path: op.path }
        : op;
      if (op.method === 'DELETE') return { ...shown, entered: {} };
      const saved = accountId ? await store.savedFields(accountId, rowPath(path)).catch(() => ({})) : {};
      const seen = startFromMySaves(shown, changedFields(op), { ...saved, ...waitingCreate(queued, rowPath(path)) }, groupsOf(op.type));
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
