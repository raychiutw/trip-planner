import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { createConflictInbox } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineOpSpec, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../src/types/api';

type Call = { method: string; path: string; body?: unknown };

const MONEY = ['amount', 'currency', 'splitMethod', 'splits'];
const OPS: OfflineOpSpec[] = [
  { type: 'expense.patch', keepWhenRejected: true, rebase: { fieldGroups: [MONEY] } },
  { type: 'expense.put', keepWhenRejected: true },
  { type: 'expense.delete', keepWhenRejected: true },
];
const PATH = '/api/trips/t1/expenses/e1';
const BASE = { id: 'e1', title: '晚餐', category: 'food', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }], version: 3 };
const THEIRS = { ...BASE, amount: 1320, version: 4 };

function stale(current: unknown) {
  return new ApiError('STALE_ENTRY' as ErrorCodeType, 409, undefined, { error: { code: 'STALE_ENTRY', current } });
}

async function setup(firstError: ApiError, enqueue: Parameters<ReturnType<typeof createOfflineQueue>['enqueue']>[0]) {
  const calls: Call[] = [];
  let online = true;
  const send: OfflineSend = async (method, path, body) => {
    calls.push({ method, path, body });
    if (!online) throw new ApiError('NET_OFFLINE' as ErrorCodeType, 0);
    if (calls.length === 1) throw firstError;
    return {};
  };
  const store = createMemoryConflictStore();
  const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: OPS, conflicts: store });
  const inbox = createConflictInbox({ store, queue });
  await queue.setAccount('u1');
  await queue.enqueue(enqueue);
  await queue.flush();
  await inbox.refresh();
  return { calls, queue, inbox, goOffline: () => { online = false; } };
}

const editAmountAndTitle = { type: 'expense.patch', method: 'PATCH' as const, path: PATH, body: { amount: 1250, title: '續攤', expectedVersion: 3 }, base: BASE };

describe('衝突待處理：逐筆選擇', () => {
  it('列出目前帳號的衝突', async () => {
    const { inbox } = await setup(stale(THEIRS), editAmountAndTitle);
    expect(inbox.getSnapshot().items).toMatchObject([{ kind: 'stale', fields: MONEY }]);
  });

  it('保留我的：以對方的新 version 重送我改過的全部欄位，送出後移除這筆', async () => {
    const { inbox, calls } = await setup(stale(THEIRS), editAmountAndTitle);
    const [c] = inbox.getSnapshot().items;

    await inbox.resolve(c.id, 'mine');

    expect(calls.at(-1)).toEqual({ method: 'PATCH', path: PATH, body: { amount: 1250, title: '續攤', expectedVersion: 4 } });
    expect(inbox.getSnapshot().items).toEqual([]);
  });

  it('保留對方的：只重送沒衝突的欄位（已自動合併的部分）', async () => {
    const { inbox, calls } = await setup(stale(THEIRS), editAmountAndTitle);
    const [c] = inbox.getSnapshot().items;

    await inbox.resolve(c.id, 'theirs');

    expect(calls.at(-1)).toEqual({ method: 'PATCH', path: PATH, body: { title: '續攤', expectedVersion: 4 } });
    expect(inbox.getSnapshot().items).toEqual([]);
  });

  it('放棄：不送任何東西，直接移除', async () => {
    const { inbox, calls } = await setup(stale(THEIRS), editAmountAndTitle);
    const [c] = inbox.getSnapshot().items;

    await inbox.resolve(c.id, 'discard');

    expect(calls).toHaveLength(1);
    expect(inbox.getSnapshot().items).toEqual([]);
  });

  it('刪除與修改衝突時保留我的：以新 version 重送刪除', async () => {
    const { inbox, calls } = await setup(stale(THEIRS), { type: 'expense.delete', method: 'DELETE', path: `${PATH}?expectedVersion=3`, base: BASE });
    const [c] = inbox.getSnapshot().items;

    await inbox.resolve(c.id, 'mine');

    expect(calls.at(-1)).toEqual({ method: 'DELETE', path: `${PATH}?expectedVersion=4`, body: undefined });
  });

  it('離線時保留我的：移進佇列等連線，不會遺失', async () => {
    const { inbox, queue, goOffline } = await setup(stale(THEIRS), editAmountAndTitle);
    const [c] = inbox.getSnapshot().items;
    goOffline();

    await inbox.resolve(c.id, 'mine');

    expect(inbox.getSnapshot().items).toEqual([]);
    expect(queue.getSnapshot().pending).toBe(1);
  });

  it('被拒絕的不能選保留我的', async () => {
    const rejected = new ApiError('EXPENSE_INVALID' as ErrorCodeType, 400, undefined, { error: { code: 'EXPENSE_INVALID', reason: 'CURRENCY_NOT_ALLOWED' } });
    const { inbox } = await setup(rejected, { type: 'expense.put', method: 'PUT', path: PATH, body: { currency: 'KRW' } });
    const [c] = inbox.getSnapshot().items;

    await expect(inbox.resolve(c.id, 'mine')).rejects.toThrow();
    await inbox.resolve(c.id, 'discard');
    expect(inbox.getSnapshot().items).toEqual([]);
  });
});
