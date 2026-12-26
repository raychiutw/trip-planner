import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { createMemoryLedgerStore } from '../../src/lib/expense/ledgerStore';
import { createLocalLedgerHub } from '../../src/lib/expense/localLedger';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import type { ExpenseLedger, LedgerExpense } from '../../src/lib/expense/types';
import { createConflictInbox } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../src/types/api';

const TRIP = 'trip-a';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const E1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
type Money = Partial<Pick<LedgerExpense, 'amount' | 'currency' | 'splitMethod' | 'splits' | 'title'>>;

const METHODS: [string, Money, Money][] = [
  ['均分', { splitMethod: 'equal', splits: [{ memberId: A }, { memberId: B }] }, { splits: [{ memberId: A }] }],
  ['份數', { splitMethod: 'shares', splits: [{ memberId: A, value: 1 }, { memberId: B, value: 1 }] }, { splits: [{ memberId: A, value: 1 }, { memberId: B, value: 2 }] }],
  ['比例', { splitMethod: 'percent', splits: [{ memberId: A, value: 5000 }, { memberId: B, value: 5000 }] }, { splits: [{ memberId: A, value: 7000 }, { memberId: B, value: 3000 }] }],
];

async function setup(split: Money) {
  let row = {
    id: E1, currency: 'JPY', amount: 1000, payerId: A, title: '晚餐', date: null, category: 'food', note: null, ...split,
    createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 1, createdAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z',
  } as LedgerExpense;
  let online = true;
  const refusedCurrencies = new Set(['TWD']);
  const seenVersions: number[] = [];
  const failure = (status: number, code: string, extra = {}) => new ApiError(code as ErrorCodeType, status, undefined, { error: { code, ...extra } });
  let exists = true;
  const send: OfflineSend = async (method, path, body) => {
    if (!online) throw failure(0, 'NET_OFFLINE');
    if (method === 'DELETE') {
      if (Number(new URLSearchParams(path.split('?')[1]).get('expectedVersion')) !== row.version) throw failure(409, 'STALE_ENTRY', { current: { ...row } });
      exists = false;
      return {};
    }
    const { expectedVersion, ...fields } = body as Money & { expectedVersion: number };
    seenVersions.push(expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw failure(400, 'DATA_VALIDATION');
    if (expectedVersion !== row.version) throw failure(409, 'STALE_ENTRY', { current: { ...row } });
    if (fields.currency && refusedCurrencies.has(fields.currency)) throw failure(400, 'DATA_VALIDATION', { reason: 'CURRENCY_NOT_ALLOWED' });
    row = { ...row, ...fields, version: row.version + 1 };
    return { ...row };
  };
  const fetchLedger = async (): Promise<ExpenseLedger> => {
    if (!online) throw failure(0, 'NET_OFFLINE');
    return {
      tripId: TRIP,
      settings: { tripId: TRIP, homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: null, rates: {}, version: 0, updatedAt: null },
      members: [A, B].map((id, sortOrder) => ({ id, name: id, userId: null, defaultIncluded: true, defaultShares: 1, sortOrder, version: 1 })),
      expenses: [{ ...row }], repayments: [], myMemberId: A, canWrite: true,
    };
  };
  const conflicts = createMemoryConflictStore();
  const store = createMemoryQueueStore();
  const openTab = async () => {
    const queue = createOfflineQueue({ send, store, ops: EXPENSE_OFFLINE_OPS, conflicts });
    await queue.setAccount('u1');
    const ledger = createLocalLedgerHub({ store: createMemoryLedgerStore(), queue, fetchLedger }).open('u1', TRIP);
    await ledger.whenIdle();
    const shown = () => ledger.getSnapshot().ledger!.expenses[0]!;
    return {
      queue,
      inbox: createConflictInbox({ store: conflicts, queue }),
      openForm: () => ({ ...shown() }),
      refresh: ledger.refresh,
      async save(form: LedgerExpense, body: Money) {
        await ledger.submit({ type: 'expense.patch', id: E1, expectedVersion: form.version, body, base: form });
        await ledger.whenIdle();
      },
      async remove() {
        await ledger.submit({ type: 'expense.delete', id: E1, expectedVersion: shown().version });
        await ledger.whenIdle();
      },
      async sync() {
        await queue.flush();
        await ledger.refresh();
      },
    };
  };
  return {
    openTab,
    cloud: () => row,
    exists: () => exists,
    seenVersions,
    list: () => conflicts.list('u1'),
    goOffline: () => { online = false; },
    goOnline: () => { online = true; },
    partner: (changes: Money) => { row = { ...row, ...changes, version: row.version + 1 }; },
  };
}

describe.each(METHODS)('表單上的金額與目前紀錄不同，只改分攤（%s）', (_method, start, newSplit) => {
  const overAPartnerEdit = async () => {
    const t = await setup(start);
    const tab = await t.openTab();
    t.partner({ amount: 1500 });
    await tab.refresh();
    t.goOffline();
    await tab.save({ ...tab.openForm(), amount: 1000, version: 1 }, { amount: 1200 });
    const form = tab.openForm();
    expect(form).toMatchObject({ amount: 1200, version: 2 });
    return { ...t, tab, form };
  };

  it('另一個分頁把自己的修改改成別的金額、還在等你選：先問再存', async () => {
    const t = await overAPartnerEdit();
    const other = await t.openTab();
    await other.queue.enqueue({ type: 'expense.patch', method: 'PATCH', path: `/api/trips/${TRIP}/expenses/${E1}`, body: { amount: 1300, expectedVersion: 1 }, base: { ...t.form, version: 1 } });
    t.goOnline();
    await other.sync();
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: { amount: 1300 } }]);
    await t.tab.save(t.form, newSplit);

    expect(t.cloud()).toMatchObject({ amount: 1500, ...start });
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: newSplit, theirs: { amount: 1500 } }]);
  });

  it('選了「對方的」之後才存：先問再存；選「你的」存成表單上的整組', async () => {
    const t = await overAPartnerEdit();
    t.goOnline();
    await t.tab.sync();
    const [conflict] = await t.list();
    await t.tab.inbox.resolve(conflict!, 'theirs');
    await t.tab.save(t.form, newSplit);

    expect(t.cloud()).toMatchObject({ amount: 1500, ...start });
    const [asked] = await t.list();
    expect(asked).toMatchObject({ kind: 'stale', theirs: { amount: 1500 } });
    await t.tab.inbox.resolve(asked!, 'mine');
    expect(t.cloud()).toMatchObject({ amount: 1200, splitMethod: start.splitMethod, ...newSplit });
    expect(await t.list()).toEqual([]);
  });

  it('改幣別被拒絕並捨棄之後才存：先問再存', async () => {
    const t = await setup(start);
    const tab = await t.openTab();
    t.goOffline();
    await tab.save(tab.openForm(), { amount: 1200, currency: 'TWD' });
    const form = tab.openForm();
    t.goOnline();
    await tab.sync();
    const [rejected] = await t.list();
    expect(rejected).toMatchObject({ kind: 'rejected' });
    await tab.inbox.resolve(rejected!, 'discard');
    await tab.save(form, newSplit);

    expect(t.cloud()).toMatchObject({ amount: 1000, currency: 'JPY', ...start });
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: newSplit, theirs: { amount: 1000, currency: 'JPY' } }]);
  });

  it('表單上只是自己還沒同步的修改：同步後直接存，不問', async () => {
    const t = await setup(start);
    const tab = await t.openTab();
    t.goOffline();
    await tab.save(tab.openForm(), { amount: 1200 });
    const form = tab.openForm();
    t.goOnline();
    await tab.sync();
    await tab.save(form, newSplit);

    expect(t.cloud()).toMatchObject({ amount: 1200, ...newSplit });
    expect(await t.list()).toEqual([]);
  });

  it('表單上的名稱是自己後來放棄的，再改名稱：先問再存', async () => {
    const t = await setup(start);
    const tab = await t.openTab();
    t.partner({ title: '旅伴的名稱' });
    await tab.refresh();
    t.goOffline();
    await tab.save({ ...tab.openForm(), title: '晚餐', version: 1 }, { title: '我的名稱' });
    const form = tab.openForm();
    t.goOnline();
    await tab.sync();
    await tab.inbox.resolve((await t.list())[0]!, 'theirs');
    await tab.save(form, { title: '宵夜' });

    expect(t.cloud().title).toBe('旅伴的名稱');
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: { title: '宵夜' }, theirs: { title: '旅伴的名稱' } }]);
  });

  it('用舊表單存了之後刪除：旅伴改過的金額沒顯示過，先問再刪', async () => {
    const t = await overAPartnerEdit();
    t.goOnline();
    await t.tab.sync();
    await t.tab.inbox.resolve((await t.list())[0]!, 'theirs');
    t.goOffline();
    await t.tab.save(t.form, { amount: 1300 });
    await t.tab.remove();
    t.goOnline();
    await t.tab.sync();

    expect(t.exists()).toBe(true);
    expect(await t.list()).toMatchObject([{ kind: 'deleteStale', theirs: { amount: 1500 } }]);
  });

  it('自己離線改過之後刪除：直接刪，不問', async () => {
    const t = await setup(start);
    const tab = await t.openTab();
    t.goOffline();
    await tab.save(tab.openForm(), { amount: 1200 });
    await tab.remove();
    t.goOnline();
    await tab.queue.flush();

    expect(t.exists()).toBe(false);
    expect(await t.list()).toEqual([]);
  });

  it('改的不是金額與分攤，或表單與紀錄相同：直接存，不問也不多送一次', async () => {
    const t = await overAPartnerEdit();
    t.goOnline();
    await t.tab.sync();
    await t.tab.inbox.resolve((await t.list())[0]!, 'theirs');
    t.seenVersions.length = 0;
    await t.tab.save(t.form, { title: '宵夜' });
    expect(t.cloud()).toMatchObject({ amount: 1500, title: '宵夜' });
    await t.tab.save(t.tab.openForm(), newSplit);
    expect(t.cloud()).toMatchObject({ amount: 1500, ...newSplit });
    expect(t.seenVersions).toEqual([2, 3]);
    expect(await t.list()).toEqual([]);
  });
});
