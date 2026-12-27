import { withoutSaved } from './conflictLeftover';
import type { ConflictRecord } from './conflictStore';
import { changedFields, earlierFields, splitBySave, stampedConflict, stampedOp, withEntered, type StampedEdit } from './editHistory';
import { asFields, pick, sameValue } from './fieldMerge';
import type { OfflineRecords } from './offlineRecords';
import type { NewQueuedOp, QueuedOp } from './queueStore';
import { bodyVersion, rowPath, withoutVersion } from './rowVersion';

export type SavedEdits = ReturnType<typeof createSavedEdits>;

type Settled = ReturnType<typeof withoutSaved>;

function notAdopted(record: ConflictRecord, after: Settled, done: StampedEdit): string[] {
  const ours = withoutVersion(record.body);
  const left = !after || after === 'empty' ? {} : withoutVersion('keep' in after ? after.keep.body : after.send.body);
  const saved: Record<string, unknown> = { ...done.base, ...withoutVersion(done.body) };
  const retyped = changedFields(done);
  return changedFields(stampedConflict(record)).filter((f) => f in ours && f in saved && !(f in left) && !retyped.includes(f) && !sameValue(ours[f], saved[f]));
}

export function createSavedEdits({ store, conflicts, specOf, onNotAdopted }: OfflineRecords & { onNotAdopted?: (conflict: ConflictRecord, fields: string[]) => void }) {
  const settleSaved = async (accountId: string, done: NewQueuedOp & StampedEdit, { seq, wroteToServer = true, sent = done, version }: { seq?: number; wroteToServer?: boolean; sent?: NewQueuedOp; version?: number | null } = {}): Promise<boolean> => {
    if (done.method !== 'PATCH') return false;
    const groups = specOf(done.type)?.rebase?.fieldGroups ?? [];
    const mine = wroteToServer ? pick(withoutVersion(done.body), changedFields(done)) : {};
    const afterMySave = <T extends NewQueuedOp>(edit: T, reopened: readonly string[] = []): T => {
      if (!edit.base) return edit;
      const known = Object.keys(mine).filter((f) => !reopened.includes(f));
      const seen = version == null ? {} : Object.fromEntries(known.map((f) => [f, version]));
      return { ...edit, base: { ...edit.base, ...pick(mine, known) }, unseen: edit.unseen?.filter((f) => !known.includes(f)), seenVersions: { ...edit.seenVersions, ...pick(seen, Object.keys(withoutVersion(edit.body))) } };
    };
    const withoutDone = <T extends NewQueuedOp>(edit: T): T | undefined => {
      const { body, settled, reopened, earlier } = splitBySave(withEntered(edit, 0), done, groups);
      const left = afterMySave({ ...edit, body, unseen: [...(edit.unseen ?? []), ...reopened], earlier: earlierFields(edit.earlier, earlier) }, reopened);
      return settled.length > 0 && changedFields(left).length === 0 ? undefined : left;
    };
    const expected = bodyVersion(done.body);
    const savedVersion = version ?? (expected === null ? null : expected + 1);
    const written = pick(mine, Object.keys(withoutVersion(sent.body)));
    if (savedVersion !== null && Object.keys(written).length > 0) await store.rememberSaved(accountId, done.path, Object.fromEntries(Object.entries(written).map(([f, value]) => [f, { value, version: savedVersion }])));
    for (const queued of await store.list(accountId)) {
      if (queued.seq === seq || rowPath(queued.path) !== done.path) continue;
      const left = queued.method === 'PATCH' ? withoutDone(stampedOp(queued)) : afterMySave({ ...queued, undone: queued.undone && withoutDone(queued.undone) });
      if (left) await store.replace(accountId, left);
      else await store.remove(accountId, queued.seq);
    }
    const later = (await store.list(accountId)).filter((q) => q.seq !== seq && q.method === 'PATCH' && rowPath(q.path) === done.path);
    const retypedLater = new Set(later.flatMap((q) => Object.keys(stampedOp(q).entered)));
    let sending = false;
    for (const record of (await conflicts?.list(accountId)) ?? []) {
      if (rowPath(record.path) !== done.path) continue;
      const undone = record.undone && withoutDone(record.undone);
      if (record.undone) await conflicts?.apply(accountId, { put: { ...record, undone } });
      const after = record.method === 'PATCH' ? withoutSaved(record, done, specOf(record.type), Object.keys(written)) : null;
      if (!after) continue;
      const dropped = wroteToServer ? notAdopted(record, after, done).filter((f) => !retypedLater.has(f)) : [];
      if (dropped.length > 0) onNotAdopted?.(record, dropped);
      if (after !== 'empty' && 'keep' in after) {
        await conflicts?.apply(accountId, { put: after.keep });
        continue;
      }
      if (after !== 'empty') {
        await store.append(accountId, after.send);
        sending = true;
      }
      await conflicts?.remove(accountId, record.id);
    }
    return sending;
  };

  const settleDropped = async (accountId: string, op: QueuedOp, next: Pick<NewQueuedOp, 'body'>): Promise<void> => {
    if (op.method !== 'PATCH') return;
    const { body, entered, ...edit } = stampedOp(op);
    const dropped = Object.keys(entered).filter((f) => !(f in withoutVersion(next.body)));
    if (dropped.length > 0) await settleSaved(accountId, { ...edit, body: pick(withoutVersion(body), dropped), entered: pick(entered, dropped) }, { seq: op.seq, wroteToServer: false });
  };

  const markEarlier = async (accountId: string, path: string, created: unknown) => {
    const now = asFields(created) ?? {};
    for (const record of (await conflicts?.list(accountId)) ?? []) {
      if (record.method !== 'PATCH' || rowPath(record.path) !== rowPath(path)) continue;
      const mine = asFields(record.body) ?? {};
      const shown = { ...record.base, ...mine };
      const groups = specOf(record.type)?.rebase?.fieldGroups ?? [];
      const replaced = groups.filter((g) => g.some((f) => f in mine) && g.some((f) => f in now && !sameValue(shown[f], now[f]))).flat();
      if (replaced.length > 0) await conflicts?.apply(accountId, { put: { ...record, earlier: earlierFields(record.earlier, replaced) } });
    }
  };

  const dropConflicts = async (accountId: string, path: string) => {
    const gone = ((await conflicts?.list(accountId)) ?? []).filter((c) => rowPath(c.path) === rowPath(path));
    if (gone.length > 0) await conflicts?.apply(accountId, { remove: gone.map((c) => c.id) });
  };

  return { settleSaved, settleDropped, markEarlier, dropConflicts };
}
