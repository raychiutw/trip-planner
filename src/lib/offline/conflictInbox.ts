import { withoutFixed, withoutFixedCreate, withoutGivenUp } from './conflictLeftover';
import type { ConflictRecord, OfflineConflictStore } from './conflictStore';
import { changedFields, stampedConflict } from './editHistory';
import { asFields, dirtyFields, pick, type Fields } from './fieldMerge';
import type { OfflineQueue } from './queueEngine';
import type { EnteredAt, NewQueuedOp } from './queueStore';
import { rowPath, withoutVersion, withPathVersion } from './rowVersion';
import { sameContent } from './sameRecord';

export type ConflictChoice = 'mine' | 'theirs' | 'discard';

export type ConflictOutcome = 'applied' | 'changed' | 'conflictedAgain';

export interface ConflictPick {
  seen: ConflictRecord;
  choice: ConflictChoice;
}

export interface ConflictInboxSnapshot {
  accountId: string | null;
  items: ConflictRecord[];
}

type QueueLike = Pick<OfflineQueue, 'getSnapshot' | 'subscribe' | 'enqueue' | 'flush' | 'exclusive' | 'specOf' | 'listPending'>;

export function autoMergedFields(c: ConflictRecord): string[] {
  return changedFields(c).filter((f) => !c.fields.includes(f));
}

const givenUpWhole = (c: ConflictRecord) => [...changedFields(c), ...c.fields];

function enteredFor(c: ConflictRecord, mine: Fields): EnteredAt {
  const { entered } = stampedConflict(c);
  return Object.fromEntries(Object.keys(mine).map((f) => [f, entered[f] ?? 0]));
}

function followUp(c: ConflictRecord, choice: ConflictChoice): NewQueuedOp | null {
  if (choice === 'discard') return null;
  if (c.kind === 'rejected') throw new Error('被拒絕的變更只能修正或捨棄');
  const version = typeof c.theirs?.version === 'number' ? c.theirs.version : null;
  if (c.kind === 'deleteStale') {
    if (choice === 'theirs') return c.undone ?? null;
    return { type: c.type, method: 'DELETE', path: version === null ? c.path : withPathVersion(c.path, version), entered: {}, unseen: [], ...(c.args && { args: c.args }), ...(c.theirs ? { base: c.theirs } : {}), ...(c.undone && { undone: c.undone }) };
  }
  const ours = withoutVersion(c.body);
  const mine = choice === 'mine' ? { ...pick(c.base ?? {}, c.fields), ...pick(ours, [...changedFields(c), ...c.fields]) } : pick(ours, autoMergedFields(c));
  const keys = c.theirs ? dirtyFields(c.theirs, mine) : Object.keys(mine);
  if (keys.length === 0) return null;
  const target = { type: c.type, method: c.method, path: c.path, entered: enteredFor(c, mine), typedOn: stampedConflict(c).typedOn, unseen: [], earlier: c.earlier, ...(c.args && { args: c.args }) };
  if (version === null) return choice === 'mine' ? { ...target, body: c.body, ...(c.base ? { base: c.base } : {}) } : null;
  return { ...target, body: { ...pick(mine, keys), expectedVersion: version }, base: c.theirs ?? undefined };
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

  const leftAfterFix = async (record: ConflictRecord, seen: ConflictRecord, records: readonly ConflictRecord[]) => {
    const spec = queue.specOf(record.type);
    if (record.method !== 'PUT' || !spec?.editType) return withoutFixed(record, seen, spec);
    const onRow = [...records.filter((c) => c.id !== record.id), ...await queue.listPending()].filter((e) => e.method === 'PUT' && rowPath(e.path) === rowPath(record.path));
    return withoutFixedCreate(record, seen, asFields(onRow.slice(-1)[0]?.body) ?? undefined, spec.editType, queue.specOf(spec.editType));
  };

  const giveUpBeforeDeletion = async (accountId: string, record: ConflictRecord, choice: ConflictChoice, records: readonly ConflictRecord[]) => {
    const fields = choice === 'discard' ? givenUpWhole(record) : record.fields;
    for (const deletion of records.filter((c) => c.kind === 'deleteStale' && c.undone && rowPath(c.path) === rowPath(record.path))) {
      await store.apply(accountId, { put: { ...deletion, undone: withoutGivenUp(deletion.undone!, record, fields, queue.specOf(record.type)) } });
    }
  };

  const withoutAsked = (deletion: ConflictRecord, records: readonly ConflictRecord[]): ConflictRecord => {
    const asking = records.filter((c) => c.method === 'PATCH' && rowPath(c.path) === rowPath(deletion.path));
    return { ...deletion, undone: asking.reduce((undone, c) => undone && withoutGivenUp(undone, c, c.kind === 'rejected' ? givenUpWhole(c) : c.fields, queue.specOf(c.type)), deletion.undone) };
  };

  const applyChoice = async (accountId: string, seen: ConflictRecord, choice: ConflictChoice | 'fixed'): Promise<{ outcome: ConflictOutcome; sending: boolean }> => {
    const records = await store.list(accountId);
    const record = records.find((c) => c.id === seen.id);
    if (!record) {
      const mergedElsewhere = choice !== 'fixed' && records.some((c) => c.type === seen.type && rowPath(c.path) === rowPath(seen.path));
      return { outcome: mergedElsewhere ? 'changed' : 'applied', sending: false };
    }
    if (choice !== 'fixed' && !sameContent(record, seen)) return { outcome: 'changed', sending: false };
    const left = choice === 'fixed' ? await leftAfterFix(record, seen, records) : 'empty';
    if (left !== 'empty' && 'keep' in left) {
      await store.apply(accountId, { put: left.keep });
      return { outcome: 'applied', sending: false };
    }
    const op = choice === 'fixed' ? (left === 'empty' ? null : left.send) : followUp(record.kind === 'deleteStale' && choice === 'theirs' ? withoutAsked(record, records) : record, choice);
    if (op) await queue.enqueue(op, accountId);
    if (record.kind !== 'deleteStale' && (choice === 'theirs' || choice === 'discard')) await giveUpBeforeDeletion(accountId, record, choice, records);
    await store.remove(accountId, record.id);
    return { outcome: 'applied', sending: !!op };
  };

  const resolve = async (seen: ConflictRecord, choice: ConflictChoice | 'fixed'): Promise<ConflictOutcome> => {
    const accountId = queue.getSnapshot().accountId;
    if (!accountId) throw new Error('尚未確認帳號');
    const { outcome, sending } = await queue.exclusive(() => applyChoice(accountId, seen, choice));
    await refresh();
    if (!sending) return outcome;
    const before = snapshot.items;
    await queue.flush().catch(() => undefined);
    await refresh();
    return choice !== 'fixed' && snapshot.items.some((c) => rowPath(c.path) === rowPath(seen.path) && !before.some((b) => b.id === c.id && sameContent(b, c))) ? 'conflictedAgain' : outcome;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh,
    resolve,
    async resolveAll(picks: readonly ConflictPick[]): Promise<{ allApplied: boolean }> {
      const givesUpMyEdit = ({ seen, choice }: ConflictPick) => seen.kind !== 'deleteStale' && choice !== 'mine';
      const askAgain = new Set<string>();
      for (const { seen, choice } of [...picks.filter(givesUpMyEdit), ...picks.filter((p) => !givesUpMyEdit(p))]) {
        const row = rowPath(seen.path);
        if (!askAgain.has(row) && await resolve(seen, choice) !== 'applied') askAgain.add(row);
      }
      return { allApplied: askAgain.size === 0 };
    },
  };
}

export type ConflictInbox = ReturnType<typeof createConflictInbox>;
