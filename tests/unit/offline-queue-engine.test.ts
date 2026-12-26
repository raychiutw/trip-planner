import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { createInProcessLock } from '../../src/lib/offline/offlineLock';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';

type Call = { method: string; path: string; body?: unknown };

function recordingSend(respond: (call: Call) => unknown = () => ({ ok: true })): { send: OfflineSend; calls: Call[] } {
  const calls: Call[] = [];
  const send: OfflineSend = async (method, path, body) => {
    const call = { method, path, body };
    calls.push(call);
    return respond(call);
  };
  return { send, calls };
}

const OPS = [{ type: 'note.create' }, { type: 'note.update' }, { type: 'note.delete' }];

describe('離線寫入佇列引擎', () => {
  it('依插入順序重送，送成功的從佇列移除', async () => {
    const { send, calls } = recordingSend();
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: OPS });
    await queue.setAccount('u1');

    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: { text: 'a' } });
    await queue.enqueue({ type: 'note.update', method: 'PATCH', path: '/api/trips/t1/notes/9', body: { text: 'b' } });
    expect(queue.getSnapshot().pending).toBe(2);

    const result = await queue.flush();

    expect(calls).toEqual([
      { method: 'POST', path: '/api/trips/t1/notes', body: { text: 'a' } },
      { method: 'PATCH', path: '/api/trips/t1/notes/9', body: { text: 'b' } },
    ]);
    expect(result.synced).toBe(2);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it.each([
    ['5xx', new ApiError('SYS_INTERNAL', 503)],
    ['401', new ApiError('AUTH_REQUIRED', 401)],
    ['403', new ApiError('PERM_DENIED', 403)],
    ['429', new ApiError('SYS_RATE_LIMIT', 429)],
    ['網路中斷', new ApiError('NET_OFFLINE', 0)],
    ['邊緣限流頁', new ApiError('SYS_UPSTREAM_UNAVAILABLE', 200)],
    ['非 ApiError 的例外', new TypeError('Failed to fetch')],
  ])('%s 時停在該筆，佇列原樣保留待重試', async (_label, error) => {
    let fail = true;
    const { send, calls } = recordingSend((call) => {
      if (fail && call.path.endsWith('/2')) throw error;
      return {};
    });
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: OPS });
    await queue.setAccount('u1');
    for (const n of [1, 2, 3]) await queue.enqueue({ type: 'note.update', method: 'PATCH', path: `/api/trips/t1/notes/${n}`, body: { n } });

    const first = await queue.flush();
    expect(first.synced).toBe(1);
    expect(calls.map((c) => c.path)).toEqual(['/api/trips/t1/notes/1', '/api/trips/t1/notes/2']);
    expect(queue.getSnapshot().pending).toBe(2);

    fail = false;
    await queue.setAccount('u1');
    const second = await queue.flush();
    expect(second.synced).toBe(2);
    expect(calls.map((c) => c.path).slice(2)).toEqual(['/api/trips/t1/notes/2', '/api/trips/t1/notes/3']);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('DELETE 重送得到 404 視為成功', async () => {
    const rejected: unknown[] = [];
    const { send } = recordingSend(() => { throw new ApiError('DATA_NOT_FOUND', 404); });
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: OPS, onRejected: (r) => rejected.push(r) });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.delete', method: 'DELETE', path: '/api/trips/t1/notes/9' });

    const result = await queue.flush();

    expect(result).toEqual({ synced: 1, rejected: [] });
    expect(rejected).toEqual([]);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('其他 4xx 從佇列移除並交給 onRejected，後面的照常送出', async () => {
    const rejected: { op: { path: string }; error: ApiError }[] = [];
    const notFound = new ApiError('DATA_NOT_FOUND', 404);
    const stale = new ApiError('STALE_ENTRY' as never, 409);
    const { send, calls } = recordingSend((call) => {
      if (call.path.endsWith('/1')) throw notFound;
      if (call.path.endsWith('/2')) throw stale;
      return {};
    });
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: OPS, onRejected: (r) => rejected.push(r) });
    await queue.setAccount('u1');
    for (const n of [1, 2, 3]) await queue.enqueue({ type: 'note.update', method: 'PATCH', path: `/api/trips/t1/notes/${n}`, body: { n } });

    const result = await queue.flush();

    expect(calls).toHaveLength(3);
    expect(result.synced).toBe(1);
    expect(result.rejected.map((r) => [r.op.path, r.error.status])).toEqual([['/api/trips/t1/notes/1', 404], ['/api/trips/t1/notes/2', 409]]);
    expect(rejected.map((r) => r.error)).toEqual([notFound, stale]);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('只接受註冊過的操作類型', async () => {
    const queue = createOfflineQueue({ send: recordingSend().send, store: createMemoryQueueStore(), ops: OPS });
    await queue.setAccount('u1');
    await expect(queue.enqueue({ type: 'trip.update', method: 'PUT', path: '/api/trips/t1' })).rejects.toThrow(/未註冊/);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('冷啟動先用記住的帳號顯示筆數，但在帳號確認前不送出', async () => {
    const store = createMemoryQueueStore();
    const before = createOfflineQueue({ send: recordingSend().send, store, ops: OPS });
    await before.setAccount('u1');
    await before.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: {} });
    await before.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: {} });

    const { send, calls } = recordingSend();
    const queue = createOfflineQueue({ send, store, ops: OPS });
    await queue.restore();
    expect(queue.getSnapshot()).toMatchObject({ accountId: 'u1', pending: 2, paused: true });
    expect((await queue.flush()).synced).toBe(0);
    expect(calls).toEqual([]);

    await queue.setAccount('u1');
    expect((await queue.flush()).synced).toBe(2);
  });

  it('換成另一個帳號時不送出前一個帳號的佇列，也不刪掉它', async () => {
    const store = createMemoryQueueStore();
    const { send, calls } = recordingSend();
    const queue = createOfflineQueue({ send, store, ops: OPS });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: { by: 'u1' } });

    await queue.setAccount('u2');
    expect(queue.getSnapshot()).toMatchObject({ accountId: 'u2', pending: 0 });
    await queue.flush();
    expect(calls).toEqual([]);

    await queue.setAccount('u1');
    expect(queue.getSnapshot().pending).toBe(1);
  });

  it('登出清除該帳號的佇列與記住的帳號', async () => {
    const store = createMemoryQueueStore();
    const queue = createOfflineQueue({ send: recordingSend().send, store, ops: OPS });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: {} });

    await queue.logout();

    expect(queue.getSnapshot()).toMatchObject({ accountId: null, pending: 0 });
    const next = createOfflineQueue({ send: recordingSend().send, store, ops: OPS });
    await next.restore();
    expect(next.getSnapshot()).toMatchObject({ accountId: null, pending: 0 });
    await next.setAccount('u1');
    expect(next.getSnapshot().pending).toBe(0);
  });

  it('需要重新驗證時只暫停、不清除；同一帳號確認後繼續送', async () => {
    let authed = false;
    const { send, calls } = recordingSend(() => {
      if (!authed) throw new ApiError('AUTH_REQUIRED', 401);
      return {};
    });
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: OPS });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: {} });

    await queue.flush();
    expect(queue.getSnapshot()).toMatchObject({ pending: 1, paused: true });
    authed = true;
    await queue.flush();
    expect(calls).toHaveLength(1);

    await queue.setAccount(null);
    expect(queue.getSnapshot()).toMatchObject({ accountId: 'u1', pending: 1, paused: true });

    await queue.setAccount('u1');
    expect(queue.getSnapshot().paused).toBe(false);
    expect((await queue.flush()).synced).toBe(1);
  });

  it('筆數變動時通知訂閱者', async () => {
    const queue = createOfflineQueue({ send: recordingSend().send, store: createMemoryQueueStore(), ops: OPS });
    const seen: number[] = [];
    const unsubscribe = queue.subscribe(() => seen.push(queue.getSnapshot().pending));
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: {} });
    await queue.flush();
    unsubscribe();
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: {} });
    expect(seen).toContain(1);
    expect(seen.at(-1)).toBe(0);
  });

  it('兩個分頁同時 flush 時用鎖避免重複送出', async () => {
    const store = createMemoryQueueStore();
    const lock = createInProcessLock();
    const calls: string[] = [];
    const slowSend: OfflineSend = async (_method, path) => {
      calls.push(path);
      await new Promise((r) => setTimeout(r, 5));
      return {};
    };
    const tabA = createOfflineQueue({ send: slowSend, store, ops: OPS, lock });
    const tabB = createOfflineQueue({ send: slowSend, store, ops: OPS, lock });
    await tabA.setAccount('u1');
    await tabB.setAccount('u1');
    for (const n of [1, 2, 3]) await tabA.enqueue({ type: 'note.update', method: 'PATCH', path: `/api/trips/t1/notes/${n}`, body: { n } });

    const [a, b] = await Promise.all([tabA.flush(), tabB.flush()]);

    expect(calls).toEqual(['/api/trips/t1/notes/1', '/api/trips/t1/notes/2', '/api/trips/t1/notes/3']);
    expect(a.synced + b.synced).toBe(3);
  });

  it('同一分頁重複呼叫 flush 也不會重複送出', async () => {
    const calls: string[] = [];
    const slowSend: OfflineSend = async (_method, path) => {
      calls.push(path);
      await new Promise((r) => setTimeout(r, 5));
      return {};
    };
    const queue = createOfflineQueue({ send: slowSend, store: createMemoryQueueStore(), ops: OPS });
    await queue.setAccount('u1');
    for (const n of [1, 2]) await queue.enqueue({ type: 'note.update', method: 'PATCH', path: `/api/trips/t1/notes/${n}`, body: { n } });

    await Promise.all([queue.flush(), queue.flush(), queue.flush()]);

    expect(calls).toEqual(['/api/trips/t1/notes/1', '/api/trips/t1/notes/2']);
  });

  it('restore 晚於 setAccount 完成時不覆蓋已確認的帳號', async () => {
    const store = createMemoryQueueStore();
    await store.setAccountId('old');
    const slowStore = {
      ...store,
      getAccountId: async () => {
        const id = await store.getAccountId();
        await new Promise((r) => setTimeout(r, 10));
        return id;
      },
    };
    const queue = createOfflineQueue({ send: recordingSend().send, store: slowStore, ops: OPS });

    const restoring = queue.restore();
    await queue.setAccount('u1');
    await restoring;

    expect(queue.getSnapshot()).toMatchObject({ accountId: 'u1', paused: false });
  });

  it('flush 進行中才排入的操作，同一次 flush 也會送出', async () => {
    const calls: string[] = [];
    let queue!: ReturnType<typeof createOfflineQueue>;
    let enqueuedLate = false;
    const send: OfflineSend = async (_method, path) => {
      calls.push(path);
      if (!enqueuedLate) {
        enqueuedLate = true;
        await queue.enqueue({ type: 'note.update', method: 'PATCH', path: '/api/trips/t1/notes/late', body: {} });
        void queue.flush();
      }
      return {};
    };
    queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: OPS });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.update', method: 'PATCH', path: '/api/trips/t1/notes/1', body: {} });

    const result = await queue.flush();

    expect(calls).toEqual(['/api/trips/t1/notes/1', '/api/trips/t1/notes/late']);
    expect(result.synced).toBe(2);
    expect(queue.getSnapshot().pending).toBe(0);
  });
});

describe('離線新增的暫時 id', () => {
  const ROW_OPS = [
    { type: 'note.create', syncedRow: (_op: unknown, res: unknown) => res as { id: number; version?: number } },
    { type: 'note.update', syncedRow: (_op: unknown, res: unknown) => res as { id: number; version?: number } },
    { type: 'note.delete' },
  ];

  it('新增送成功後，後面對暫時 id 的操作改用伺服器 id 與新 version', async () => {
    const { send, calls } = recordingSend((call) => (call.method === 'POST' ? { id: 41, version: 0 } : { id: 41, version: 1 }));
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: ROW_OPS });
    await queue.setAccount('u1');

    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes/lodgings', body: {}, tempId: -7, args: { rowId: -7 } });
    await queue.enqueue({ type: 'note.update', method: 'PATCH', path: '/api/trips/t1/notes/lodgings/-7', body: { name: 'A', expectedVersion: 0 }, args: { rowId: -7 } });
    await queue.enqueue({ type: 'note.update', method: 'PATCH', path: '/api/trips/t1/notes/lodgings/-7', body: { phone: '1', expectedVersion: 0 }, args: { rowId: -7 } });
    await queue.enqueue({ type: 'note.delete', method: 'DELETE', path: '/api/trips/t1/notes/lodgings/-7', args: { rowId: -7 } });

    const result = await queue.flush();

    expect(result.synced).toBe(4);
    expect(calls).toEqual([
      { method: 'POST', path: '/api/trips/t1/notes/lodgings', body: {} },
      { method: 'PATCH', path: '/api/trips/t1/notes/lodgings/41', body: { name: 'A', expectedVersion: 0 } },
      { method: 'PATCH', path: '/api/trips/t1/notes/lodgings/41', body: { phone: '1', expectedVersion: 1 } },
      { method: 'DELETE', path: '/api/trips/t1/notes/lodgings/41', body: undefined },
    ]);
  });

  it('只換完整的路徑片段：-7 不會改到 -70', async () => {
    const { send, calls } = recordingSend((call) => (call.method === 'POST' ? { id: 41 } : {}));
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: ROW_OPS });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes/flights', tempId: -7 });
    await queue.enqueue({ type: 'note.delete', method: 'DELETE', path: '/api/trips/t1/notes/flights/-70' });

    await queue.flush();

    expect(calls[1]!.path).toBe('/api/trips/t1/notes/flights/-70');
  });

  it('改寫會存回佇列：新增送成功後中斷，下次重送的仍是伺服器 id', async () => {
    let offline = false;
    const { send, calls } = recordingSend((call) => {
      if (call.method === 'POST') { offline = true; return { id: 41, version: 0 }; }
      if (offline) throw new ApiError('NET_OFFLINE', 0);
      return {};
    });
    const store = createMemoryQueueStore();
    const queue = createOfflineQueue({ send, store, ops: ROW_OPS });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes/flights', tempId: -7 });
    await queue.enqueue({ type: 'note.delete', method: 'DELETE', path: '/api/trips/t1/notes/flights/-7', args: { rowId: -7 } });
    await queue.flush();

    const restarted = createOfflineQueue({ send, store, ops: ROW_OPS });
    await restarted.setAccount('u1');
    expect((await restarted.listPending()).map((op) => [op.path, op.args])).toEqual([['/api/trips/t1/notes/flights/41', { rowId: 41 }]]);
    offline = false;
    await restarted.flush();
    expect(calls.at(-1)!.path).toBe('/api/trips/t1/notes/flights/41');
  });

  it('暫時 id 已換成伺服器 id 之後才排入的操作，直接用伺服器 id', async () => {
    const { send, calls } = recordingSend((call) => (call.method === 'POST' ? { id: 41 } : {}));
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: ROW_OPS });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes/flights', tempId: -7 });
    await queue.flush();

    expect(queue.resolveTempIds('/api/trips/t1/notes/flights/-7')).toBe('/api/trips/t1/notes/flights/41');
    await queue.enqueue({ type: 'note.delete', method: 'DELETE', path: '/api/trips/t1/notes/flights/-7', args: { rowId: -7 } });
    expect((await queue.listPending())[0]!.args).toEqual({ rowId: 41 });
    await queue.flush();
    expect(calls.at(-1)!.path).toBe('/api/trips/t1/notes/flights/41');
  });

  it('每筆送成功都通知 onSynced，帶伺服器回應', async () => {
    const synced: Array<[string, unknown]> = [];
    const { send } = recordingSend(() => ({ id: 41 }));
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: ROW_OPS, onSynced: (op, res) => synced.push([op.type, res]) });
    await queue.setAccount('u1');
    await queue.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes/flights', tempId: -7 });

    await queue.flush();

    expect(synced).toEqual([['note.create', { id: 41 }]]);
  });
});
