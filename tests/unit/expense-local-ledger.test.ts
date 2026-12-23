import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { createLocalLedgerHub } from '../../src/lib/expense/localLedger';
import { createMemoryLedgerStore } from '../../src/lib/expense/ledgerStore';
import type { ExpenseLedger } from '../../src/lib/expense/types';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';

const TRIP = 'trip-a';
const ME = '11111111-1111-4111-8111-111111111111';
const E1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const serverLedger = (overrides: Partial<ExpenseLedger> = {}): ExpenseLedger => ({
  tripId: TRIP,
  settings: { tripId: TRIP, homeCurrency: 'TWD', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 0, updatedAt: null },
  members: [{ id: ME, name: '我', userId: 'u1', defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 0 }],
  expenses: [],
  repayments: [],
  myMemberId: ME,
  canWrite: true,
  ...overrides,
});

const offline = () => new ApiError('NET_OFFLINE', 0);

function setup({ fetchLedger, send }: { fetchLedger: (tripId: string) => Promise<ExpenseLedger>; send?: OfflineSend }) {
  const store = createMemoryLedgerStore();
  const queue = createOfflineQueue({ send: send ?? (async () => { throw offline(); }), store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS });
  const hub = createLocalLedgerHub({ store, queue, fetchLedger });
  return { store, queue, hub };
}

describe('本機帳本', () => {
  it('從沒在線上打開過的行程，離線時狀態是「需要先連線一次」', async () => {
    const { hub, queue } = setup({ fetchLedger: async () => { throw offline(); } });
    await queue.setAccount('u1');
    const ledger = hub.open('u1', TRIP);

    await ledger.whenIdle();

    expect(ledger.getSnapshot()).toMatchObject({ status: 'needsOnline', ledger: null, canWrite: false, pending: 0 });
  });

  it('在線打開：狀態就緒，能不能寫取自帳本回應，並存下快照給離線用', async () => {
    const { hub, queue, store } = setup({ fetchLedger: async () => serverLedger({ canWrite: false }) });
    await queue.setAccount('u1');
    const ledger = hub.open('u1', TRIP);

    await ledger.whenIdle();

    expect(ledger.getSnapshot()).toMatchObject({ status: 'ready', canWrite: false, pending: 0 });
    expect(ledger.getSnapshot().ledger?.members.map((m) => m.id)).toEqual([ME]);
    expect((await store.get('u1', TRIP))?.canWrite).toBe(false);
    expect(await store.get('u2', TRIP)).toBeNull();
  });

  it('線上打開過的行程，之後離線冷啟動仍讀得到帳本與能不能寫', async () => {
    const online = setup({ fetchLedger: async () => serverLedger() });
    await online.queue.setAccount('u1');
    await online.hub.open('u1', TRIP).whenIdle();

    const queue = createOfflineQueue({ send: async () => { throw offline(); }, store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS });
    await queue.setAccount('u1');
    const hub = createLocalLedgerHub({ store: online.store, queue, fetchLedger: async () => { throw offline(); } });
    const ledger = hub.open('u1', TRIP);
    await ledger.whenIdle();

    expect(ledger.getSnapshot()).toMatchObject({ status: 'ready', canWrite: true });
    expect(ledger.getSnapshot().ledger?.myMemberId).toBe(ME);
  });

  it('離線新增支出再修改：帳本立即反映、未送出 2 筆；恢復連線後依序送出並以伺服器為準', async () => {
    let online = false;
    let serverExpenses: ExpenseLedger['expenses'] = [];
    const calls: string[] = [];
    const send: OfflineSend = async (method, path, body) => {
      if (!online) throw offline();
      calls.push(`${method} ${path}`);
      if (method === 'PUT') {
        const b = body as ExpenseLedger['expenses'][number];
        serverExpenses = [{ ...b, id: E1, title: b.title ?? null, date: null, category: null, note: null, createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 1, createdAt: 't', updatedAt: 't' }];
      } else {
        serverExpenses = serverExpenses.map((e) => ({ ...e, amount: (body as { amount: number }).amount, version: 2 }));
      }
      return {};
    };
    const { hub, queue } = setup({
      send,
      fetchLedger: async () => { if (!online) throw offline(); return serverLedger({ expenses: serverExpenses }); },
    });
    online = true;
    await queue.setAccount('u1');
    const ledger = hub.open('u1', TRIP);
    await ledger.whenIdle();
    online = false;

    await ledger.submit({ type: 'expense.put', id: E1, body: { currency: 'TWD', amount: 500, payerId: ME, splitMethod: 'equal', splits: [{ memberId: ME }], title: '咖啡' } });
    await ledger.submit({ type: 'expense.patch', id: E1, expectedVersion: 0, body: { amount: 650 } });
    await ledger.whenIdle();

    expect(ledger.getSnapshot()).toMatchObject({ status: 'ready', pending: 2, pendingIds: [E1] });
    expect(ledger.getSnapshot().ledger?.expenses).toMatchObject([{ id: E1, amount: 650, title: '咖啡', version: 0 }]);

    online = true;
    await queue.flush();
    await ledger.whenIdle();

    expect(calls).toEqual([`PUT /api/trips/${TRIP}/expenses/${E1}`, `PATCH /api/trips/${TRIP}/expenses/${E1}`]);
    expect(ledger.getSnapshot()).toMatchObject({ pending: 0, pendingIds: [] });
    expect(ledger.getSnapshot().ledger?.expenses).toMatchObject([{ id: E1, amount: 650, version: 2 }]);
  });

  it('離線記一筆還款：帳本立即反映、排進佇列，恢復連線後 PUT 到還款路徑', async () => {
    const AMY = '22222222-2222-4222-8222-222222222222';
    const R1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const calls: string[] = [];
    let online = false;
    const send: OfflineSend = async (method, path) => {
      if (!online) throw offline();
      calls.push(`${method} ${path}`);
      return {};
    };
    const members = [...serverLedger().members, { id: AMY, name: 'Amy', userId: null, defaultIncluded: true, defaultShares: 1, sortOrder: 1, version: 1 }];
    const { hub, queue } = setup({ fetchLedger: async () => serverLedger({ members }), send });
    await queue.setAccount('u1');
    const ledger = hub.open('u1', TRIP);
    await ledger.whenIdle();

    await ledger.submit({ type: 'repayment.put', id: R1, body: { currency: 'TWD', amount: 300, fromId: AMY, toId: ME, date: '2027-03-04' } });
    await ledger.whenIdle();

    expect(ledger.getSnapshot()).toMatchObject({ pending: 1, pendingIds: [R1] });
    expect(ledger.getSnapshot().ledger?.repayments).toMatchObject([{ id: R1, amount: 300, fromId: AMY, toId: ME, version: 0 }]);

    online = true;
    await queue.flush();
    expect(calls).toEqual([`PUT /api/trips/${TRIP}/repayments/${R1}`]);
  });

  it('不能寫的帳本拒絕送出操作，也不排進佇列', async () => {
    const { hub, queue } = setup({ fetchLedger: async () => serverLedger({ canWrite: false }) });
    await queue.setAccount('u1');
    const ledger = hub.open('u1', TRIP);
    await ledger.whenIdle();

    await expect(ledger.submit({ type: 'expense.delete', id: E1, expectedVersion: 1 })).rejects.toThrow();
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('伺服器回 403（已不是成員）：狀態是看不到，並丟掉本機快照', async () => {
    let denied = false;
    const { hub, queue, store } = setup({ fetchLedger: async () => { if (denied) throw new ApiError('PERM_DENIED', 403); return serverLedger(); } });
    await queue.setAccount('u1');
    const ledger = hub.open('u1', TRIP);
    await ledger.whenIdle();
    denied = true;

    await ledger.refresh();

    expect(ledger.getSnapshot()).toMatchObject({ status: 'denied', ledger: null, canWrite: false });
    expect(await store.get('u1', TRIP)).toBeNull();
  });

  it('沒有快照又遇到非網路錯誤：狀態是錯誤，不是需要先連線', async () => {
    const { hub, queue } = setup({ fetchLedger: async () => { throw new ApiError('SYS_INTERNAL', 500); } });
    await queue.setAccount('u1');
    const ledger = hub.open('u1', TRIP);
    await ledger.whenIdle();
    expect(ledger.getSnapshot().status).toBe('error');
  });

  it('清除（登出）後本機快照全部消失', async () => {
    const { hub, queue, store } = setup({ fetchLedger: async () => serverLedger() });
    await queue.setAccount('u1');
    await hub.open('u1', TRIP).whenIdle();

    await hub.clear();

    expect(await store.get('u1', TRIP)).toBeNull();
  });
});
