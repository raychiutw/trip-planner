import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createConflictInbox } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../src/types/api';

type Row = Record<string, unknown> & { version: number };

async function setup(type: string, path: string, start: Row) {
  let row = start;
  let exists = true;
  let remaining = Infinity;
  const send: OfflineSend = async (method, url, body) => {
    if (remaining-- <= 0) throw new ApiError('NET_OFFLINE' as ErrorCodeType, 0);
    const { expectedVersion, ...fields } = (body ?? {}) as Row;
    const seen = method === 'DELETE' ? Number(new URLSearchParams(url.split('?')[1]).get('expectedVersion')) : expectedVersion;
    if (seen !== row.version) throw new ApiError('STALE_ENTRY' as ErrorCodeType, 409, undefined, { error: { code: 'STALE_ENTRY', current: { ...row } } });
    if (method === 'DELETE') {
      exists = false;
      return {};
    }
    row = { ...row, ...fields, version: row.version + 1 };
    return { ...row };
  };
  const conflicts = createMemoryConflictStore();
  const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS, conflicts });
  await queue.setAccount('u1');
  const inbox = createConflictInbox({ store: conflicts, queue });
  return {
    queue,
    inbox,
    cloud: () => row,
    exists: () => exists,
    dropAfter: (requests: number) => { remaining = requests; },
    remove: (shown: Row) => queue.enqueue({ type: type.replace('.patch', '.delete'), method: 'DELETE', path: `${path}?expectedVersion=${shown.version}`, base: shown }),
    list: () => conflicts.list('u1'),
    partner: (changes: Record<string, unknown>) => { row = { ...row, ...changes, version: row.version + 1 }; return { ...row }; },
    edit: (shown: Row, changes: Record<string, unknown>) => queue.enqueue({ type, method: 'PATCH', path, body: { ...changes, expectedVersion: shown.version }, base: shown }),
  };
}

const exact = (a: number, b: number) => ({ splitMethod: 'exact', splits: [{ memberId: 'a', value: a }, { memberId: 'b', value: b }] });
const EXPENSE = '/api/trips/t1/expenses/e1';
const V1: Row = { id: 'e1', title: '晚餐', payerId: 'a', amount: 1000, currency: 'JPY', ...exact(500, 500), version: 1 };

describe('同一組的欄位分兩次輸入，第二次看到的是旅伴改過的內容', () => {
  it('指定分攤：金額與分攤湊不起來時，用最後一次輸入時畫面上的整組，選「你的」存得進去', async () => {
    const t = await setup('expense.patch', EXPENSE, V1);
    await t.edit(V1, { amount: 1200, ...exact(600, 600) });
    const v2 = t.partner({ amount: 1300, ...exact(700, 600) });
    await t.queue.flush();
    await t.edit(v2, { splits: exact(800, 500).splits });
    t.partner(exact(650, 650));
    await t.queue.flush();

    const [conflict] = await t.list();
    expect({ ...conflict!.base, ...(conflict!.body as object) }).toMatchObject({ amount: 1300, ...exact(800, 500) });
    await t.inbox.resolve(conflict!, 'mine');

    expect(t.cloud()).toMatchObject({ amount: 1300, ...exact(800, 500) });
    expect(await t.list()).toEqual([]);
  });

  it.each([
    ['均分', { splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }] }, 1000],
    ['份數', { splitMethod: 'shares', splits: [{ memberId: 'a', value: 1 }, { memberId: 'b', value: 1 }] }, 1000],
  ])('離線改成%s，之後在旅伴的指定分攤上改金額與每人金額：分攤方式跟著最後看到的整組', async (_what, method, amount) => {
    const t = await setup('expense.patch', EXPENSE, V1);
    await t.edit(V1, { amount, ...method });
    const v2 = t.partner({ amount: 1200, ...exact(600, 600) });
    await t.queue.flush();
    await t.edit(v2, { amount: 1300, splits: exact(700, 600).splits });
    t.partner(exact(500, 700));
    await t.queue.flush();

    const [conflict] = await t.list();
    expect({ ...conflict!.base, ...(conflict!.body as object) }).toMatchObject({ amount: 1300, ...exact(700, 600) });
    await t.inbox.resolve(conflict!, 'mine');

    expect(t.cloud()).toMatchObject({ amount: 1300, ...exact(700, 600) });
    expect(await t.list()).toEqual([]);
  });

  it.each([
    ['更早的修改已在衝突清單', true],
    ['更早的修改還在佇列', false],
  ])('在同一個版本上先後改分攤與幣別，更早的修改湊不起來（%s）：後兩次的輸入都保留', async (_what, isAsked) => {
    const v1 = { ...V1, splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }] };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { splitMethod: 'shares', splits: [{ memberId: 'a', value: 1 }, { memberId: 'b', value: 1 }] });
    const v2 = t.partner(exact(400, 600));
    if (isAsked) await t.queue.flush();
    await t.edit(v2, { splits: exact(300, 700).splits });
    await t.edit(v2, { currency: 'USD' });
    t.partner({ title: '旅伴的名稱' });
    await t.queue.flush();

    const [conflict] = await t.list();
    expect({ ...conflict!.base, ...(conflict!.body as object) }).toMatchObject({ amount: 1000, currency: 'USD', ...exact(300, 700) });
    await t.inbox.resolve(conflict!, 'mine');
    expect(t.cloud()).toMatchObject({ amount: 1000, currency: 'USD', ...exact(300, 700) });
  });

  it('還款：付款人與收款人湊成同一人時，用最後一次輸入時畫面上的整組', async () => {
    const v1: Row = { id: 'r1', amount: 500, currency: 'JPY', fromId: 'a', toId: 'b', version: 1 };
    const t = await setup('repayment.patch', '/api/trips/t1/repayments/r1', v1);
    await t.edit(v1, { fromId: 'c' });
    const v2 = t.partner({ amount: 600 });
    await t.queue.flush();
    await t.edit(v2, { toId: 'c' });
    t.partner({ amount: 700 });
    await t.queue.flush();

    const [conflict] = await t.list();
    await t.inbox.resolve(conflict!, 'mine');

    expect(t.cloud()).toMatchObject({ fromId: 'a', toId: 'c' });
  });
});

describe('第一次的修改還在等你選，又存了一次舊畫面', () => {
  it.each([
    ['開著的表單，上面是自己改過的', 'A'],
    ['重新打開，上面是還沒更新的快取', 'X'],
  ])('%s：旅伴改回原本的內容，仍然先問再存', async (_what, title) => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { title: 'A' });
    t.partner({ title: 'C' });
    await t.queue.flush();
    await t.edit({ ...v1, title }, { title: 'B' });
    t.partner({ title: 'X' });
    await t.queue.flush();

    expect(t.cloud().title).toBe('X');
    expect(await t.list()).toMatchObject([{ kind: 'stale', fields: ['title'], body: { title: 'B' }, theirs: { title: 'X', version: 3 } }]);
  });

  it('離線刪除還在等你選，又存了一次舊快取：旅伴改回原本的內容，仍然先問再存', async () => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.remove(v1);
    t.partner({ title: 'C' });
    await t.queue.flush();
    expect(await t.list()).toMatchObject([{ kind: 'deleteStale', theirs: { title: 'C' } }]);
    await t.edit(v1, { title: 'B' });
    t.partner({ title: 'X' });
    await t.queue.flush();

    expect(t.cloud().title).toBe('X');
    expect(await t.list()).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'stale', body: expect.objectContaining({ title: 'B' }) })]));
  });

  it('離線刪除還在等你選，用舊快取改了同一組的另一欄：旅伴改回原本的金額，仍然先問再存', async () => {
    const both = { splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }] };
    const v1 = { ...V1, ...both };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.remove(v1);
    t.partner({ amount: 1500 });
    await t.queue.flush();
    await t.edit(v1, { splits: [{ memberId: 'a' }] });
    t.partner({ amount: 1000 });
    await t.queue.flush();

    expect(t.cloud()).toMatchObject({ amount: 1000, ...both });
    expect(await t.list()).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'stale', body: expect.objectContaining({ splits: [{ memberId: 'a' }] }) })]));
  });

  it('離線刪除還在等你選，改的是旅伴沒動過的欄位：直接存進去', async () => {
    const t = await setup('expense.patch', EXPENSE, V1);
    await t.remove(V1);
    t.partner({ title: 'C' });
    await t.queue.flush();
    await t.edit(V1, { payerId: 'b' });
    await t.queue.flush();

    expect(t.cloud()).toMatchObject({ title: 'C', payerId: 'b' });
    expect(await t.list()).toMatchObject([{ kind: 'deleteStale' }]);
  });

  it('開表單時畫面已更新，但旅伴的內容被自己還沒同步的修改蓋住：同步後才存，版本沒變也先問', async () => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { title: 'A' });
    const v2 = t.partner({ title: 'C' });
    await t.queue.flush();
    await t.edit({ ...v2, title: 'A' }, { title: 'B' });
    await t.queue.flush();

    expect(t.cloud().title).toBe('C');
    expect(await t.list()).toMatchObject([{ kind: 'stale', fields: ['title'], body: { title: 'B' }, theirs: { title: 'C' } }]);
  });

  it('旅伴的內容被自己還沒同步的修改蓋住時刪除：版本沒變也先問', async () => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { title: 'A' });
    const v2 = t.partner({ title: 'C' });
    await t.queue.flush();
    await t.remove({ ...v2, title: 'A' });
    await t.queue.flush();

    expect(t.exists()).toBe(true);
    expect(await t.list()).toMatchObject([{ kind: 'deleteStale', theirs: { title: 'C' } }]);
  });

  it('修改後又離線刪除、刪除還在等你選，開著的表單才存：版本沒變也先問', async () => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { title: 'A' });
    const v2 = t.partner({ title: 'C' });
    await t.remove({ ...v2, title: 'A' });
    await t.queue.flush();
    await t.edit({ ...v2, title: 'A' }, { title: 'B' });
    await t.queue.flush();

    expect(t.cloud().title).toBe('C');
    expect(await t.list()).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'stale', body: expect.objectContaining({ title: 'B' }) })]));
  });

  it('修改後又離線刪除、刪除因為斷線還沒送出，開著的表單才存：版本沒變也先問', async () => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { title: 'A' });
    const v2 = t.partner({ title: 'C' });
    await t.remove({ ...v2, title: 'A' });
    t.dropAfter(1);
    await t.queue.flush();
    expect(await t.queue.listPending()).toMatchObject([{ method: 'DELETE', undone: { body: { title: 'A' } } }]);
    await t.edit({ ...v2, title: 'A' }, { title: 'B' });
    t.dropAfter(Infinity);
    await t.queue.flush();

    expect(t.cloud().title).toBe('C');
    expect(await t.list()).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'stale', body: expect.objectContaining({ title: 'B' }) })]));
  });

  it('還沒更新的分頁打的內容，剛好是自己在較新畫面上改掉的那個：仍算新的輸入，旅伴又改過就先問', async () => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    const v2 = t.partner({ title: 'C' });
    await t.edit(v2, { title: 'A' });
    await t.edit({ ...v1, title: 'A' }, { title: 'C' });
    t.partner({ title: 'D' });
    await t.queue.flush();

    expect(t.cloud().title).toBe('D');
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: { title: 'C' }, theirs: { title: 'D' } }]);
  });

  it('看完衝突清單後又改了同一組的另一欄：舊畫面上的選擇不會帶走後來輸入的內容', async () => {
    const t = await setup('expense.patch', EXPENSE, V1);
    await t.edit(V1, { amount: 1200, ...exact(600, 600) });
    const v2 = t.partner({ currency: 'TWD' });
    t.partner({ amount: 1500, ...exact(700, 800) });
    await t.queue.flush();
    const [seen] = await t.list();
    await t.edit(v2, { currency: 'JPY' });
    await t.queue.flush();

    expect(await t.inbox.resolve(seen!, 'theirs')).toBe('changed');
    expect(await t.list()).toMatchObject([{ body: { currency: 'JPY' } }]);
  });

  it('開著的表單是更早的修改，之後又離線改過：旅伴只改別的欄位時直接存進去，不問自己跟自己的差別', async () => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { title: 'A' });
    await t.edit({ ...v1, title: 'A' }, { title: 'B' });
    await t.edit({ ...v1, title: 'A' }, { title: 'D' });
    t.partner({ note: '旅伴的備註' });
    await t.queue.flush();

    expect(t.cloud().title).toBe('D');
    expect(await t.list()).toEqual([]);
  });
});
