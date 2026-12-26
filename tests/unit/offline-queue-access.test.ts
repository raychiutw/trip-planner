import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createMemoryLedgerStore } from '../../src/lib/expense/ledgerStore';
import { createLocalLedgerHub } from '../../src/lib/expense/localLedger';
import type { ExpenseLedger } from '../../src/lib/expense/types';
import { createConflictInbox } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore, type NewQueuedOp } from '../../src/lib/offline/queueStore';
import { createMemoryReadCacheStore, createReadCache } from '../../src/lib/offline/readCache';
import { sendOrQueue } from '../../src/lib/offline/sendOrQueue';
import { TRIP_OFFLINE_OPS } from '../../src/lib/offline/tripOfflineOps';

const OPS = [...TRIP_OFFLINE_OPS, ...EXPENSE_OFFLINE_OPS];
const fail = (status: number, code: string, extra = {}) => new ApiError(code as never, status, undefined, { error: { code, ...extra } });
const denied = () => fail(403, 'PERM_DENIED');
const expense = (trip: string, id = 'e1') => `/api/trips/${trip}/expenses/${id}`;
const put = (trip: string, id?: string): NewQueuedOp => ({ type: 'expense.put', method: 'PUT', path: expense(trip, id), body: { title: '晚餐' } });
const patch = (trip: string, body = { title: '我的' }): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: expense(trip), body: { ...body, expectedVersion: 1 }, base: { id: 'e1', title: '晚餐', note: '', version: 1 } });
const note = (trip: string): NewQueuedOp => ({ type: 'note.create', method: 'POST', path: `/api/trips/${trip}/notes/lodgings`, body: { name: '飯店' }, tempId: -5, args: { tripId: trip, section: 'lodgings', row: { id: -5 } } });

async function setup(send: OfflineSend) {
  const store = createMemoryQueueStore();
  const conflicts = createMemoryConflictStore();
  const told = vi.fn();
  const queue = createOfflineQueue({ send, store, conflicts, ops: OPS, onSynced: told, onRejected: told, onConflict: told });
  await queue.setAccount('u1');
  return { store, conflicts, told, queue, inbox: createConflictInbox({ store: conflicts, queue }) };
}

function held() {
  let release!: (response: unknown) => void;
  let refuse!: (error: unknown) => void;
  let started!: () => void;
  const waiting = new Promise<void>((resolve) => { started = resolve; });
  const response = new Promise((resolve, reject) => { release = resolve; refuse = reject; });
  const calls: string[] = [];
  const send: OfflineSend = (method, path) => {
    calls.push(`${method} ${path}`);
    started();
    return calls.length === 1 ? response : Promise.resolve({});
  };
  return { send, calls, waiting, release: (r: unknown) => release(r), refuse: (e: unknown) => refuse(e) };
}

describe('失去一趟行程的編輯權限（403）', () => {
  it('別趟照常送出；這一趟的每一種修改都留在清單，不卡在佇列', async () => {
    const sent: string[] = [];
    const { queue, conflicts } = await setup(async (method, path) => {
      if (path.startsWith('/api/trips/A/')) throw denied();
      sent.push(`${method} ${path}`);
      return {};
    });
    const entry = '/api/trips/A/entries/7';
    for (const op of [
      put('A', 'e9'), { ...patch('A'), path: expense('A', 'e9') }, patch('A'),
      { type: 'expense.delete', method: 'DELETE', path: `${expense('A', 'e2')}?expectedVersion=1` },
      { type: 'entry.update', method: 'PATCH', path: entry, body: { end_time: '11:00' }, args: { tripId: 'A' } },
      { type: 'entry.add', method: 'POST', path: '/api/trips/A/days/1/entries', body: { name: '首里城' }, tempId: -8, args: { tripId: 'A' } },
      note('A'), note('B'), put('B'),
    ] as NewQueuedOp[]) await queue.enqueue(op);

    await queue.flush();

    expect(sent).toEqual(['POST /api/trips/B/notes/lodgings', `PUT ${expense('B')}`]);
    expect(queue.getSnapshot().pending).toBe(0);
    const kept = await conflicts.list('u1');
    expect(kept.map((c) => c.path)).toEqual([expense('A', 'e9'), expense('A'), `${expense('A', 'e2')}?expectedVersion=1`, entry, '/api/trips/A/days/1/entries', '/api/trips/A/notes/lodgings']);
    expect(kept.every((c) => c.kind === 'rejected' && c.errorCode === 'PERM_DENIED')).toBe(true);
    expect(kept[0]).toMatchObject({ body: { title: '我的' } });
  });

  it('先遇到旅伴改過、重送時才被拒絕，也一樣留下', async () => {
    let calls = 0;
    const { queue, conflicts } = await setup(async () => {
      calls += 1;
      throw calls === 1 ? fail(409, 'STALE_ENTRY', { current: { id: 'e1', title: '晚餐', note: '旅伴', version: 2 } }) : denied();
    });
    await queue.enqueue(patch('A'));
    await queue.flush();
    expect(queue.getSnapshot().pending).toBe(0);
    expect(await conflicts.list('u1')).toMatchObject([{ kind: 'rejected', errorCode: 'PERM_DENIED', body: { title: '我的' } }]);
  });

  it.each([['登入過期', fail(401, 'AUTH_EXPIRED')], ['離線', new ApiError('NET_OFFLINE', 0)], ['不是 API 回的 403', new ApiError('PERM_DENIED', 403)]])('%s：整輪停止，全部留在佇列', async (_what, error) => {
    const send = vi.fn(async () => { throw error; });
    const { queue, conflicts } = await setup(send);
    await queue.enqueue(patch('A'));
    await queue.enqueue(put('B'));
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot().pending).toBe(2);
    expect(await conflicts.list('u1')).toEqual([]);
  });
});

describe('送出途中登出或換帳號，之後才收到回應', () => {
  const stale = () => fail(409, 'STALE_ENTRY', { current: { id: 'e1', title: '旅伴的', note: '', version: 2 } });
  const mergeable = () => fail(409, 'STALE_ENTRY', { current: { id: 'e1', title: '晚餐', note: '旅伴', version: 2 } });

  it.each([['衝突', stale], ['可以合併的衝突', mergeable], ['被拒絕', () => fail(400, 'DATA_VALIDATION')], ['沒有權限', denied], ['離線', () => new ApiError('NET_OFFLINE', 0)]])('登出後才回%s：什麼都不留，也不再送出', async (_what, error) => {
    const server = held();
    const { queue, store, conflicts, told } = await setup(server.send);
    await queue.enqueue(patch('A'));
    await queue.enqueue(put('B'));
    const flushing = queue.flush();
    await server.waiting;
    await queue.logout();
    await queue.setAccount('u2');
    server.refuse(error());
    await flushing;
    for (const id of ['u1', 'u2']) expect([await store.list(id), await conflicts.list(id)]).toEqual([[], []]);
    expect(server.calls).toHaveLength(1);
    expect(told).not.toHaveBeenCalled();
    expect(queue.getSnapshot()).toEqual({ accountId: 'u2', pending: 0, paused: false });
  });

  it.each([['衝突', stale], ['可以合併的衝突', mergeable], ['被拒絕', () => fail(400, 'DATA_VALIDATION')], ['沒有權限', denied], ['離線', () => new ApiError('NET_OFFLINE', 0)], ['登入過期', () => fail(401, 'AUTH_EXPIRED')], ['存好了', null]])('登出後用同一個帳號再登入，才回%s：登出前的不重送也不留下，登入後新加的照常送出', async (_what, error) => {
    const server = held();
    const { queue, store, conflicts, told } = await setup(server.send);
    await queue.enqueue(patch('A'));
    await queue.enqueue({ ...patch('A', { title: '再改' }), base: { id: 'e1', title: '我的', note: '', version: 1 } });
    const flushing = queue.flush();
    await server.waiting;
    await queue.logout();
    await queue.setAccount('u1');
    await queue.enqueue(put('C'));
    if (error) server.refuse(error()); else server.release({ version: 2 });
    await flushing;
    expect(server.calls).toHaveLength(1);
    expect(await store.list('u1')).toMatchObject([{ path: expense('C') }]);
    expect(await conflicts.list('u1')).toEqual([]);
    expect(told).not.toHaveBeenCalled();
    expect(queue.getSnapshot()).toEqual({ accountId: 'u1', pending: 1, paused: false });
    await queue.flush();
    expect(server.calls[1]).toBe(`PUT ${expense('C')}`);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it.each([['離線', () => new ApiError('NET_OFFLINE', 0), 2, 1], ['存好了', null, 1, 1]] as const)('換帳號後新帳號登出，原本帳號才收到%s：原本帳號其餘待送的修改都還在', async (_what, error, left, records) => {
    const server = held();
    const { queue, store, conflicts } = await setup(server.send);
    await conflicts.apply('u1', { add: { kind: 'conflict', type: 'expense.patch', method: 'PATCH', path: expense('C'), body: { title: '我的' }, base: null, theirs: null, fields: ['title'] } as never });
    await queue.enqueue(patch('A'));
    await queue.enqueue(put('B'));
    const flushing = queue.flush();
    await server.waiting;
    await queue.setAccount('u2');
    await queue.enqueue(put('C'));
    await queue.logout();
    if (error) server.refuse(error()); else server.release({});
    await flushing;
    expect(await store.list('u1')).toHaveLength(left);
    expect(await conflicts.list('u1')).toHaveLength(records);
    expect(await store.list('u2')).toEqual([]);
  });

  it.each([['衝突', stale, 1], ['被拒絕', () => fail(400, 'DATA_VALIDATION'), 1], ['可以合併的衝突', mergeable, 0], ['登入過期', () => fail(401, 'AUTH_EXPIRED'), 0]])('換帳號後才回%s：只記在原本的帳號，不通知、不用新帳號重送', async (_what, error, kept) => {
    const server = held();
    const { queue, store, conflicts, told, inbox } = await setup(server.send);
    await queue.enqueue(patch('A'));
    const flushing = queue.flush();
    await server.waiting;
    await queue.setAccount('u2');
    server.refuse(error());
    await flushing;
    await inbox.refresh();
    expect(server.calls).toHaveLength(1);
    expect(inbox.getSnapshot()).toEqual({ accountId: 'u2', items: [] });
    expect(await store.list('u2')).toEqual([]);
    expect([(await conflicts.list('u1')).length, (await store.list('u1')).length]).toEqual([kept, 1 - kept]);
    expect(told).not.toHaveBeenCalled();
    expect(queue.getSnapshot()).toEqual({ accountId: 'u2', pending: 0, paused: false });
  });

  it('換帳號後筆記才被拒絕：不對新帳號顯示', async () => {
    const server = held();
    const { queue, store, told } = await setup(server.send);
    await queue.enqueue(note('A'));
    const flushing = queue.flush();
    await server.waiting;
    await queue.setAccount('u2');
    server.refuse(fail(400, 'DATA_VALIDATION'));
    await flushing;
    expect(await store.list('u1')).toEqual([]);
    expect(told).not.toHaveBeenCalled();
  });

  it('換帳號後才成功：從原本帳號的佇列拿掉，不會再送一次', async () => {
    const server = held();
    const { queue, store, told } = await setup(server.send);
    await queue.enqueue(patch('A'));
    const flushing = queue.flush();
    await server.waiting;
    await queue.setAccount('u2');
    server.release({ version: 2 });
    await flushing;
    expect(await store.list('u1')).toEqual([]);
    expect(told).not.toHaveBeenCalled();
  });

  it('直接存檔途中換帳號才斷線：不排進新帳號的佇列', async () => {
    const { queue, store } = await setup(async () => ({}));
    let refuse!: (error: unknown) => void;
    const saving = sendOrQueue(patch('A'), () => new Promise((_resolve, reject) => { refuse = reject; }), null, queue);
    await queue.setAccount('u2');
    refuse(new ApiError('NET_OFFLINE', 0));
    await expect(saving).rejects.toMatchObject({ code: 'NET_OFFLINE' });
    expect([await store.list('u1'), await store.list('u2')]).toEqual([[], []]);
  });

  it('直接存檔成功前換了帳號：不動新帳號還沒送出的修改', async () => {
    const { queue, store } = await setup(async () => ({}));
    const saved = await queue.stamp(patch('A'));
    await queue.setAccount('u2');
    await queue.enqueue({ ...patch('A', { title: '別人的' }), entered: { title: 1 } });
    await queue.markSaved({ ...saved, entered: { title: 2 } }, 'u1');
    expect(await store.list('u2')).toHaveLength(1);
  });

  it('處理衝突途中換帳號：不排進新帳號的佇列', async () => {
    const { queue, store, conflicts, inbox } = await setup(async () => { throw stale(); });
    await queue.enqueue(patch('A'));
    await queue.flush();
    await inbox.refresh();
    const [seen] = inbox.getSnapshot().items;
    const resolving = inbox.resolve(seen!, 'mine').catch(() => undefined);
    await queue.setAccount('u2');
    await resolving;
    expect(await store.list('u2')).toEqual([]);
    expect(await conflicts.list('u2')).toEqual([]);
  });

  it('分帳送出前換了帳號：不排進新帳號的佇列，也不把新帳號看到的帳本存給原本的帳號', async () => {
    const { queue, store } = await setup(async () => ({}));
    const ledgers = createMemoryLedgerStore();
    const ledger = { tripId: 'A', settings: {}, members: [], expenses: [], repayments: [], canWrite: true, by: 'u1' } as unknown as ExpenseLedger;
    let answer = async () => ledger;
    const book = createLocalLedgerHub({ store: ledgers, queue, fetchLedger: () => answer() }).open('u1', 'A');
    await book.whenIdle();
    await queue.setAccount('u2');
    answer = async () => ({ ...ledger, by: 'u2' }) as unknown as ExpenseLedger;
    await expect(book.submit({ type: 'expense.delete', id: 'e1', expectedVersion: 1 })).rejects.toThrow();
    await book.refresh();
    expect(await store.list('u2')).toEqual([]);
    expect(await ledgers.get('u1', 'A')).toMatchObject({ by: 'u1' });
  });

  it('登出後才抓到的帳本不寫回本機', async () => {
    const { queue } = await setup(async () => ({}));
    const ledgers = createMemoryLedgerStore();
    let answer!: (ledger: ExpenseLedger) => void;
    const hub = createLocalLedgerHub({ store: ledgers, queue, fetchLedger: () => new Promise((resolve) => { answer = resolve; }) });
    const book = hub.open('u1', 'A');
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'));
    await hub.clear();
    answer({ tripId: 'A', settings: {}, members: [], expenses: [], repayments: [], canWrite: true } as unknown as ExpenseLedger);
    await book.whenIdle();
    expect(await ledgers.get('u1', 'A')).toBeNull();
  });

  it('讀到一半換帳號：抓到的內容不改寫新帳號的快取', async () => {
    const { queue } = await setup(async () => ({}));
    const store = createMemoryReadCacheStore();
    const cache = createReadCache({ store, queue, ops: OPS });
    await store.put('u2', '/all', ['u2']);
    await cache.read('/one', async ({ update }) => {
      if (queue.getSnapshot().accountId === 'u2') return 'u2';
      await queue.setAccount('u2');
      await update('/all', () => ['u1']);
      return 'u1';
    });
    expect(await store.get('u2', '/all')).toEqual(['u2']);
    expect(await store.get('u2', '/one')).toBe('u2');
    expect(await store.get('u1', '/one')).toBeUndefined();
  });
});
