import type { ConflictRecord, OfflineConflictStore } from './conflictStore';
import { pick, rowPath, sameContent, stampedConflict, withoutFixed, withoutVersion } from './conflicts';
import { dirtyFields } from './fieldMerge';
import type { OfflineQueue } from './queueEngine';
import type { NewQueuedOp } from './queueStore';

export type ConflictChoice = 'mine' | 'theirs' | 'discard';

export type ConflictOutcome = 'applied' | 'changed';

export interface ConflictInboxSnapshot {
  accountId: string | null;
  items: ConflictRecord[];
}

type QueueLike = Pick<OfflineQueue, 'getSnapshot' | 'subscribe' | 'enqueue' | 'flush' | 'exclusive' | 'specOf'>;

export function myChangedFields(c: ConflictRecord): string[] {
  const ours = withoutVersion(c.body);
  return c.base ? dirtyFields(c.base, ours) : Object.keys(ours);
}

export function autoMergedFields(c: ConflictRecord): string[] {
  return myChangedFields(c).filter((f) => !c.fields.includes(f));
}

function withExpectedVersion(path: string, version: number): string {
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('expectedVersion', String(version));
  return `${base}?${params.toString()}`;
}

function followUp(c: ConflictRecord, choice: ConflictChoice): NewQueuedOp | null {
  if (choice === 'discard') return null;
  if (c.kind === 'rejected') throw new Error('被拒絕的變更只能修正或捨棄');
  const version = typeof c.theirs?.version === 'number' ? c.theirs.version : null;
  if (c.kind === 'deleteStale') {
    if (choice === 'theirs') return c.undone ?? null;
    return { type: c.type, method: 'DELETE', path: version === null ? c.path : withExpectedVersion(c.path, version), ...(c.theirs ? { base: c.theirs } : {}), ...(c.undone && { undone: c.undone }) };
  }
  const keys = choice === 'mine' ? myChangedFields(c) : autoMergedFields(c);
  if (keys.length === 0) return null;
  const target = { type: c.type, method: c.method, path: c.path, entered: stampedConflict(c).entered, ...(c.args && { args: c.args }) };
  if (version === null) return choice === 'mine' ? { ...target, body: c.body, ...(c.base ? { base: c.base } : {}) } : null;
  return { ...target, body: { ...pick(withoutVersion(c.body), keys), expectedVersion: version }, base: c.theirs ?? undefined };
}

export function createConflictInbox({ store, queue }: { store: OfflineConflictStore; queue: QueueLike }) {
  const listeners = new Set<() => void>();
  let snapshot: ConflictInboxSnapshot = { accountId: null, items: [] };

  const set = (next: ConflictInboxSnapshot) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };

  const refresh = async () => {
    const accountId = queue.getSnapshot().accountId;
    const items = accountId ? await store.list(accountId) : [];
    if (queue.getSnapshot().accountId === accountId) set({ accountId, items });
  };

  let lastAccount = queue.getSnapshot().accountId;
  if (lastAccount) void refresh().catch(() => undefined);
  store.subscribe(() => void refresh().catch(() => undefined));
  queue.subscribe(() => {
    const accountId = queue.getSnapshot().accountId;
    if (accountId === lastAccount) return;
    lastAccount = accountId;
    void refresh().catch(() => undefined);
  });

  const applyChoice = async (accountId: string, seen: ConflictRecord, choice: ConflictChoice | 'fixed'): Promise<{ outcome: ConflictOutcome; sending: boolean }> => {
    const records = await store.list(accountId);
    const record = records.find((c) => c.id === seen.id);
    if (!record) {
      const mergedElsewhere = choice !== 'fixed' && records.some((c) => c.type === seen.type && rowPath(c.path) === rowPath(seen.path));
      return { outcome: mergedElsewhere ? 'changed' : 'applied', sending: false };
    }
    if (choice !== 'fixed' && !sameContent(record, seen)) return { outcome: 'changed', sending: false };
    const left = choice === 'fixed' ? withoutFixed(record, seen, queue.specOf(record.type)) : 'empty';
    if (left !== 'empty' && 'keep' in left) {
      await store.apply(accountId, { put: left.keep });
      return { outcome: 'applied', sending: false };
    }
    const op = choice === 'fixed' ? (left === 'empty' ? null : left.send) : followUp(record, choice);
    if (op) await queue.enqueue(op);
    await store.remove(accountId, record.id);
    return { outcome: 'applied', sending: !!op };
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh,
    async resolve(seen: ConflictRecord, choice: ConflictChoice | 'fixed'): Promise<ConflictOutcome> {
      const accountId = queue.getSnapshot().accountId;
      if (!accountId) throw new Error('尚未確認帳號');
      const { outcome, sending } = await queue.exclusive(() => applyChoice(accountId, seen, choice));
      await refresh();
      if (sending) await queue.flush().catch(() => undefined);
      return outcome;
    },
  };
}

export type ConflictInbox = ReturnType<typeof createConflictInbox>;
