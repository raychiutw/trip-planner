import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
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
  { type: 'note.update' },
];

const PATH = '/api/trips/t1/expenses/e1';
const BASE = { id: 'e1', title: '晚餐', category: 'food', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }], version: 3 };

function apiError(status: number, code: string, error: Record<string, unknown> = {}) {
  return new ApiError(code as ErrorCodeType, status, undefined, { error: { code, ...error } });
}

function setup(respond: (call: Call, index: number) => unknown) {
  const calls: Call[] = [];
  const send: OfflineSend = async (method, path, body) => {
    const call = { method, path, body };
    calls.push(call);
    return respond(call, calls.length - 1);
  };
  const conflicts = createMemoryConflictStore();
  const rejected: unknown[] = [];
  const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: OPS, conflicts, onRejected: (r) => rejected.push(r) });
  return { queue, calls, conflicts, rejected };
}

describe('409 STALE_ENTRY 三方合併', () => {
  it('沒有真衝突時只重送自己改過的欄位，換上新的 version', async () => {
    const theirs = { ...BASE, category: 'transport', version: 4 };
    const { queue, calls, conflicts } = setup((_c, i) => {
      if (i === 0) throw apiError(409, 'STALE_ENTRY', { current: theirs });
      return { ...theirs, title: '居酒屋', version: 5 };
    });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { title: '居酒屋', category: 'food', expectedVersion: 3 }, base: BASE });

    const result = await queue.flush();

    expect(calls[1]).toEqual({ method: 'PATCH', path: PATH, body: { title: '居酒屋', expectedVersion: 4 } });
    expect(result.synced).toBe(1);
    expect(await conflicts.list('u1')).toEqual([]);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('金額、幣別、分攤視為一組：雙方各改一個也存進衝突待處理，不重送', async () => {
    const theirs = { ...BASE, splitMethod: 'exact', splits: [{ memberId: 'a', value: 600 }, { memberId: 'b', value: 400 }], version: 4 };
    const { queue, calls, conflicts, rejected } = setup(() => { throw apiError(409, 'STALE_ENTRY', { current: theirs }); });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { amount: 1200, title: '續攤', expectedVersion: 3 }, base: BASE });

    const result = await queue.flush();

    expect(calls).toHaveLength(1);
    expect(result.rejected).toEqual([]);
    expect(rejected).toEqual([]);
    const [c] = await conflicts.list('u1');
    expect(c).toMatchObject({ kind: 'stale', type: 'expense.patch', path: PATH, fields: MONEY, base: BASE, theirs, body: { amount: 1200, title: '續攤', expectedVersion: 3 } });
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('離線刪除的那筆已被別人改過，存進衝突待處理', async () => {
    const theirs = { ...BASE, amount: 1840, version: 4 };
    const { queue, conflicts } = setup(() => { throw apiError(409, 'STALE_ENTRY', { current: theirs }); });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'expense.delete', method: 'DELETE', path: `${PATH}?expectedVersion=3`, base: BASE });

    await queue.flush();

    expect(await conflicts.list('u1')).toMatchObject([{ kind: 'deleteStale', theirs, base: BASE }]);
  });

  it('重送時又被別人改了，存成衝突而不是無限重試', async () => {
    const v4 = { ...BASE, category: 'transport', version: 4 };
    const v5 = { ...v4, title: '燒肉', version: 5 };
    const { queue, calls, conflicts } = setup((_c, i) => {
      throw apiError(409, 'STALE_ENTRY', { current: i === 0 ? v4 : v5 });
    });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { title: '居酒屋', expectedVersion: 3 }, base: BASE });

    await queue.flush();

    expect(calls).toHaveLength(2);
    expect(await conflicts.list('u1')).toMatchObject([{ kind: 'stale', fields: ['title'], theirs: v5 }]);
  });

  it('重送時斷線，原本那筆留在佇列等下次', async () => {
    const theirs = { ...BASE, category: 'transport', version: 4 };
    const { queue, conflicts } = setup((_c, i) => {
      if (i === 0) throw apiError(409, 'STALE_ENTRY', { current: theirs });
      throw new ApiError('NET_OFFLINE' as ErrorCodeType, 0);
    });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { title: '居酒屋', expectedVersion: 3 }, base: BASE });

    await queue.flush();

    expect(queue.getSnapshot().pending).toBe(1);
    expect(await conflicts.list('u1')).toEqual([]);
  });
});

describe('被拒絕', () => {
  it('宣告被拒絕時入庫的類型：400 存成「被拒絕」並附錯誤碼與原因', async () => {
    const { queue, conflicts, rejected } = setup(() => { throw apiError(400, 'EXPENSE_INVALID', { reason: 'CURRENCY_NOT_ALLOWED' }); });
    await queue.setAccount('u1');
    const body = { currency: 'KRW', amount: 38000, payerId: 'a', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
    await queue.enqueue({ type: 'expense.put', method: 'PUT', path: PATH, body });

    const result = await queue.flush();

    expect(await conflicts.list('u1')).toMatchObject([{ kind: 'rejected', errorCode: 'EXPENSE_INVALID', reason: 'CURRENCY_NOT_ALLOWED', body, fields: [] }]);
    expect(result.rejected).toEqual([]);
    expect(rejected).toEqual([]);
  });

  it('修改時那筆已被刪除（404），也存成「被拒絕」', async () => {
    const { queue, conflicts } = setup(() => { throw apiError(404, 'DATA_NOT_FOUND'); });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { title: 'x', expectedVersion: 3 }, base: BASE });

    await queue.flush();

    expect(await conflicts.list('u1')).toMatchObject([{ kind: 'rejected', errorCode: 'DATA_NOT_FOUND' }]);
  });

  it('沒宣告的類型行為不變：非 STALE 的 409 照舊交給 onRejected，不進衝突待處理', async () => {
    const { queue, conflicts, rejected } = setup(() => { throw apiError(409, 'TIME_CONFLICT'); });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.update', method: 'PATCH', path: '/api/trips/t1/notes/1', body: { text: 'x' } });

    const result = await queue.flush();

    expect(result.rejected).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(await conflicts.list('u1')).toEqual([]);
  });

  it('登出時一併清除該帳號的衝突待處理', async () => {
    const { queue, conflicts } = setup(() => { throw apiError(400, 'EXPENSE_INVALID'); });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'expense.put', method: 'PUT', path: PATH, body: {} });
    await queue.flush();

    await queue.logout();

    expect(await conflicts.list('u1')).toEqual([]);
  });
});
