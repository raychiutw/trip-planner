import { describe, expect, it } from 'vitest';
import { createVersionedRow, failure } from './__helpers__/versionedRow';

type Row = Record<string, unknown> & { version: number };

async function setup(type: string, path: string, start: Row, refuse?: Parameters<typeof createVersionedRow<Row>>[1]) {
  const server = createVersionedRow<Row>(start, refuse);
  const { queue, inbox } = await server.openQueue();
  return {
    ...server,
    queue,
    inbox,
    remove: (shown: Row) => queue.enqueue({ type: type.replace('.patch', '.delete'), method: 'DELETE', path: `${path}?expectedVersion=${shown.version}`, base: shown }),
    edit: (shown: Row, changes: Record<string, unknown>) => queue.enqueue({ type, method: 'PATCH', path, body: { ...changes, expectedVersion: shown.version }, base: shown }),
  };
}

const exact = (a: number, b: number) => ({ splitMethod: 'exact', splits: [{ memberId: 'a', value: a }, { memberId: 'b', value: b }] });
const EXPENSE = '/api/trips/t1/expenses/e1';
const REPAYMENT: Row = { id: 'r1', amount: 1000, currency: 'JPY', fromId: 'a', toId: 'b', note: '', version: 1 };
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

  it('連續三次衝突，後兩次看著同一版先改幣別再改分攤：兩次的輸入都保留', async () => {
    const v1 = { ...V1, splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }] };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { amount: 1500 });
    const v2 = t.partner(exact(400, 600));
    await t.queue.flush();
    await t.edit(v2, { currency: 'USD' });
    t.partner(exact(450, 550));
    await t.queue.flush();
    await t.edit(v2, { splits: exact(300, 700).splits });
    await t.queue.flush();

    const [conflict] = await t.list();
    expect({ ...conflict!.base, ...(conflict!.body as object) }).toMatchObject({ amount: 1000, currency: 'USD', ...exact(300, 700) });
    await t.inbox.resolve(conflict!, 'mine');
    expect(t.cloud()).toMatchObject({ amount: 1000, currency: 'USD', ...exact(300, 700) });
    expect(await t.list()).toEqual([]);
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

describe('金額衝突還在清單，舊表單又存一次', () => {
  const equal = { splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }] };

  it('舊表單只改分攤方式：先前在同一版上輸入的每人金額還在', async () => {
    const t = await setup('expense.patch', EXPENSE, V1);
    await t.edit(V1, { amount: 1300, splits: exact(600, 700).splits });
    const v2 = t.partner(equal);
    t.dropAfter(0);
    await t.queue.flush();
    t.dropAfter(Infinity);
    const opened = { ...v2, amount: 1300, splits: exact(600, 700).splits };
    await t.edit(opened, exact(400, 900));
    t.partner({ title: '旅伴的名稱' });
    await t.queue.flush();
    await t.edit(opened, { splitMethod: 'exact' });
    await t.queue.flush();

    const [conflict] = await t.list();
    expect({ ...conflict!.base, ...(conflict!.body as object) }).toMatchObject({ amount: 1300, ...exact(400, 900) });
    await t.inbox.resolve(conflict!, 'mine');
    expect(t.cloud()).toMatchObject({ amount: 1300, ...exact(400, 900) });
  });

  it('不刪除後，刪除前的金額併進剛改的幣別：看著新版改的每人金額還在', async () => {
    const t = await setup('expense.patch', EXPENSE, { ...V1, ...equal });
    const v1 = t.cloud();
    await t.edit(v1, { amount: 1500 });
    await t.remove({ ...v1, amount: 1500 });
    const v2 = t.partner({ amount: 1300, ...exact(600, 700) });
    await t.queue.flush();
    const [deletion] = await t.list();
    await t.edit(v2, { splits: exact(400, 900).splits });
    t.partner({ currency: 'TWD', ...exact(650, 650) });
    await t.queue.flush();
    await t.edit(v2, { currency: 'USD' });
    await t.inbox.resolve(deletion!, 'theirs');

    const [conflict] = await t.list();
    expect({ ...conflict!.base, ...(conflict!.body as object) }).toMatchObject({ amount: 1300, currency: 'USD', ...exact(400, 900) });
  });

  it('選了「你的」，另一份舊表單又改回更早的內容：再問一次，不默默留下旅伴的', async () => {
    const t = await setup('expense.patch', EXPENSE, V1);
    await t.edit(V1, exact(400, 600));
    t.partner(exact(300, 700));
    await t.queue.flush();
    const [conflict] = await t.list();
    await t.edit({ ...V1, ...exact(400, 600) }, exact(500, 500));
    await t.inbox.resolve(conflict!, 'mine');

    expect(t.cloud()).toMatchObject(exact(300, 700));
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: { splits: exact(500, 500).splits }, theirs: exact(300, 700) }]);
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

describe('剛存好，畫面還是存檔前的內容', () => {
  const save = async (t: Awaited<ReturnType<typeof setup>>, shown: Row, changes: Record<string, unknown>) => {
    await t.edit(shown, changes);
    await t.queue.flush();
  };

  it('再存一次同樣的金額，接著改回原值：雲端存成原值', async () => {
    const t = await setup('expense.patch', EXPENSE, V1);
    const all = { splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }] };
    const v1 = t.partner(all);
    await save(t, v1, { amount: 1200 });
    await t.edit(v1, { amount: 1200 });
    await t.edit({ ...v1, amount: 1200 }, { amount: 1000 });
    await t.queue.flush();

    expect(t.cloud()).toMatchObject({ amount: 1000, ...all });
    expect(await t.list()).toEqual([]);
  });

  it('重開分頁後，仍知道雲端的內容是自己存的', async () => {
    const t = await setup('repayment.patch', '/api/trips/t1/repayments/r1', REPAYMENT);
    await save(t, REPAYMENT, { note: 'A' });
    const { queue } = await t.openQueue();
    for (const [note, next] of [['', 'A'], ['A', '']]) {
      await queue.enqueue({ type: 'repayment.patch', method: 'PATCH', path: '/api/trips/t1/repayments/r1', body: { note: next, expectedVersion: 1 }, base: { ...REPAYMENT, note } });
    }
    await queue.flush();

    expect(t.cloud().note).toBe('');
    expect(await t.list()).toEqual([]);
  });

  it('旅伴在自己存好之後又改過：先問，不直接覆蓋', async () => {
    const t = await setup('repayment.patch', '/api/trips/t1/repayments/r1', REPAYMENT);
    await save(t, REPAYMENT, { amount: 1200 });
    await t.edit(REPAYMENT, { amount: 1200 });
    await t.edit({ ...REPAYMENT, amount: 1200 }, { amount: 1000 });
    t.partner({ amount: 1500 });
    await t.queue.flush();

    expect(t.cloud().amount).toBe(1500);
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: { amount: 1000 }, theirs: { amount: 1500 } }]);
  });

  it('旅伴改掉自己存的內容，看著旅伴的內容再改；旅伴又改回自己存過的內容：先問，不直接覆蓋', async () => {
    const t = await setup('repayment.patch', '/api/trips/t1/repayments/r1', REPAYMENT);
    await save(t, REPAYMENT, { note: '甲' });
    const v3 = t.partner({ note: '' });
    await t.edit(v3, { note: '乙' });
    t.partner({ note: '甲' });
    await t.queue.flush();

    expect(t.cloud().note).toBe('甲');
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: { note: '乙' }, theirs: { note: '甲' } }]);
  });

  it('自己存的還有同一組的另一欄、畫面上看不到：先問，不把舊畫面的幣別當成看過', async () => {
    const t = await setup('repayment.patch', '/api/trips/t1/repayments/r1', REPAYMENT);
    await save(t, REPAYMENT, { amount: 1200, currency: 'USD' });
    await t.edit(REPAYMENT, { amount: 1200 });
    await t.edit({ ...REPAYMENT, amount: 1200 }, { amount: 1000 });
    await t.queue.flush();

    expect(t.cloud()).toMatchObject({ amount: 1200, currency: 'USD' });
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: { amount: 1000 }, theirs: { amount: 1200, currency: 'USD' } }]);
  });

  it('更早的修改還在衝突清單，之後改了又改回原樣：不拿更早的修改來問', async () => {
    const v1 = { ...V1, title: 'X' };
    const t = await setup('expense.patch', EXPENSE, v1);
    await t.edit(v1, { title: 'A', note: '我' });
    const v2 = t.partner({ note: '旅伴' });
    await t.queue.flush();
    await t.edit(v2, { title: 'B', payerId: 'b' });
    await t.edit({ ...v2, title: 'B', payerId: 'b' }, { title: 'X' });
    t.partner({ title: 'C', payerId: 'c' });
    await t.queue.flush();

    expect(await t.list()).toMatchObject([{ fields: ['note', 'payerId'], body: { note: '我', payerId: 'b' } }]);
    expect((await t.list())[0]!.body).not.toHaveProperty('title');
  });
});

describe('不刪除之後，刪除前的修改接著送出', () => {
  it('後來看著新版改的分攤與金額都保留，不換回刪除前的分攤', async () => {
    const shares = (a: number, b: number) => ({ splitMethod: 'shares', splits: [{ memberId: 'a', value: a }, { memberId: 'b', value: b }] });
    const equal = { splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }] };
    const t = await setup('expense.patch', EXPENSE, V1);
    await t.edit(V1, equal);
    await t.remove({ ...V1, ...equal });
    const v2 = t.partner({ amount: 1300, ...shares(1, 2) });
    await t.queue.flush();
    await t.edit(v2, { splits: shares(1, 1).splits });
    t.partner({ currency: 'TWD' });
    await t.queue.flush();
    await t.edit(v2, { amount: 1000 });
    const deletion = (await t.list()).find((c) => c.kind === 'deleteStale')!;
    await t.inbox.resolve(deletion, 'theirs');

    const [left] = await t.list();
    expect({ ...left!.base, ...(left!.body as object) }).toMatchObject({ amount: 1000, ...shares(1, 1) });
  });
});

describe('刪除還在等你選，之後的修改也有衝突', () => {
  const AMOUNTS = { before: { amount: 1200, ...exact(600, 600) }, partner: { amount: 1300, ...exact(700, 600) }, later: { amount: 1500, ...exact(700, 800) } };
  const bothAsked = async (before: Record<string, unknown>, partner: Record<string, unknown>, later: Record<string, unknown>) => {
    const t = await setup('expense.patch', EXPENSE, { ...V1, note: '甲' });
    const v1 = t.cloud();
    await t.edit(v1, { title: '我的', ...before });
    await t.remove({ ...v1, title: '我的', ...before });
    t.partner({ title: '旅伴' });
    await t.queue.flush();
    await t.edit(t.partner(partner), later);
    t.partner({ ...Object.fromEntries(Object.keys(partner).map((f) => [f, v1[f]])), title: '我的' });
    await t.queue.flush();
    const [deletion, conflict] = await t.list();
    expect([deletion!.kind, conflict!.kind]).toEqual(['deleteStale', 'stale']);
    return { t, original: v1, conflict: conflict! };
  };

  describe.each([
    ['備註', { note: '乙' }, { note: '丙' }, { note: '戊' }],
    ['金額', AMOUNTS.before, AMOUNTS.partner, AMOUNTS.later],
  ])('%s', (_what, before, partner, later) => {
    const wantedOf = (original: Row) => Object.fromEntries(Object.keys(before).map((f) => [f, original[f]]));

    it('一起選「對方的」與不刪除：留下對方的內容', async () => {
      const { t, original } = await bothAsked(before, partner, later);
      await t.inbox.resolveAll((await t.list()).map((seen) => ({ seen, choice: 'theirs' as const })));

      expect(t.cloud()).toMatchObject(wantedOf(original));
      expect(await t.list()).toEqual([]);
    });

    it.each(['theirs', 'mine'] as const)('先選不刪除，衝突留到下次才選 %s：刪除前的內容不會先存進去', async (choice) => {
      const { t, original } = await bothAsked(before, partner, later);
      await t.inbox.resolve((await t.list())[0]!, 'theirs');
      expect(t.cloud()).toMatchObject(wantedOf(original));
      const [left] = await t.list();
      await t.inbox.resolve(left!, choice);

      expect(t.cloud()).toMatchObject(choice === 'mine' ? later : wantedOf(original));
      expect(await t.list()).toEqual([]);
    });
  });

  describe.each([
    ['備註', { note: '乙' }, { note: '戊' }],
    ['金額', AMOUNTS.before, AMOUNTS.later],
  ])('之後改的%s被伺服器拒絕', (_what, before, later) => {
    const refusedLater = async () => {
      let isRefusing = false;
      const t = await setup('expense.patch', EXPENSE, { ...V1, note: '甲' }, () => (isRefusing ? failure(400, 'DATA_VALIDATION') : null));
      const v1 = t.cloud();
      await t.edit(v1, { title: '我的', payerId: 'b', ...before });
      await t.remove({ ...v1, title: '我的', payerId: 'b', ...before });
      t.partner({ title: '旅伴' });
      await t.queue.flush();
      const v3 = t.partner({ title: '我的' });
      isRefusing = true;
      await t.edit(v3, later);
      await t.queue.flush();
      isRefusing = false;
      const [deletion, refused] = await t.list();
      expect([deletion!.kind, refused!.kind]).toEqual(['deleteStale', 'rejected']);
      return { t, original: Object.fromEntries(Object.keys(before).map((f) => [f, v1[f]])), deletion: deletion!, refused: refused! };
    };

    it.each(['先不刪除再捨棄', '先捨棄再不刪除', '一起選'])('%s：刪除前輸入的同一欄都不存，別欄照樣存', async (order) => {
      const { t, original, deletion, refused } = await refusedLater();
      const keep = { seen: deletion, choice: 'theirs' as const };
      const discard = { seen: refused, choice: 'discard' as const };
      if (order === '一起選') await t.inbox.resolveAll([keep, discard]);
      else {
        for (const { seen, choice } of order === '先不刪除再捨棄' ? [keep, discard] : [discard, keep]) {
          const [now] = (await t.list()).filter((c) => c.id === seen.id);
          await t.inbox.resolve(now!, choice);
        }
      }

      expect(t.cloud()).toMatchObject({ ...original, payerId: 'b', title: '我的' });
      expect(await t.list()).toEqual([]);
    });
  });

  describe('被伺服器拒絕的修改沒有對方的版本，刪除前的內容不必再問', () => {
    const refusable = async () => {
      const refusing = { now: false };
      const t = await setup('expense.patch', EXPENSE, { ...V1, note: '甲' }, () => (refusing.now ? failure(400, 'DATA_VALIDATION') : null));
      const editRefused = async (shown: Row, changes: Record<string, unknown>) => {
        refusing.now = true;
        await t.edit(shown, changes);
        await t.queue.flush();
        refusing.now = false;
      };
      return { t, v1: t.cloud(), editRefused };
    };

    it('被拒絕之後才改的備註，不刪除就直接存', async () => {
      const { t, v1, editRefused } = await refusable();
      await editRefused(v1, { note: '戊' });
      await t.edit(v1, { note: '乙', title: '我的' });
      await t.remove({ ...v1, note: '乙', title: '我的' });
      t.partner({ title: '旅伴' });
      await t.queue.flush();
      t.partner({ title: '我的' });
      const deletion = (await t.list()).find((c) => c.kind === 'deleteStale');
      await t.inbox.resolve(deletion!, 'theirs');

      expect(t.cloud().note).toBe('乙');
      expect((await t.list()).filter((c) => c.kind === 'stale')).toEqual([]);
    });

    it.each([['先不刪除再捨棄', ['deleteStale', 'rejected']], ['先捨棄再不刪除', ['rejected', 'deleteStale']]])('之後只重打幣別被拒，%s：刪除前的整組金額直接存', async (_what, order) => {
      const { t, v1, editRefused } = await refusable();
      const before = { title: '我的', currency: 'USD', ...AMOUNTS.before };
      await t.edit(v1, before);
      await t.remove({ ...v1, ...before });
      t.partner({ title: '旅伴' });
      await t.queue.flush();
      await editRefused(t.partner({ title: '我的' }), { currency: 'TWD' });
      for (const kind of order) {
        const seen = (await t.list()).find((c) => c.kind === kind);
        await t.inbox.resolve(seen!, kind === 'rejected' ? 'discard' : 'theirs');
      }

      expect(t.cloud()).toMatchObject({ currency: 'USD', ...AMOUNTS.before });
      expect(await t.list()).toEqual([]);
    });
  });

  it('刪除前改了金額與幣別，之後只重打幣別、選了「對方的」：金額先問，不直接存也不丟掉', async () => {
    const { t, original } = await bothAsked({ currency: 'USD', ...AMOUNTS.before }, { currency: 'USD' }, { currency: 'TWD' });
    await t.inbox.resolveAll((await t.list()).map((seen) => ({ seen, choice: 'theirs' as const })));

    expect(t.cloud()).toMatchObject({ amount: original.amount, currency: 'JPY', ...exact(500, 500) });
    expect(await t.list()).toMatchObject([{ kind: 'stale', body: { amount: 1200 }, theirs: { amount: 1000 } }]);
  });
});

describe('較早的衝突還在清單，自己又存了同一組的新內容', () => {
  const REPAYMENT_PATH = '/api/trips/t1/repayments/r1';
  const conflicted = async () => {
    const t = await setup('repayment.patch', REPAYMENT_PATH, REPAYMENT);
    await t.edit(REPAYMENT, { amount: 1200, currency: 'USD' });
    const v2 = t.partner({ amount: 1300 });
    await t.queue.flush();
    expect(await t.list()).toMatchObject([{ body: { amount: 1200, currency: 'USD' }, theirs: { amount: 1300 } }]);
    return { t, v2 };
  };

  it('看過旅伴的內容才改的：較早的衝突收掉，雲端是較晚的內容', async () => {
    const { t, v2 } = await conflicted();
    await t.edit(v2, { amount: 1500 });
    await t.queue.flush();

    expect(await t.list()).toEqual([]);
    expect(t.cloud()).toMatchObject({ amount: 1500, currency: 'JPY' });
  });

  it('同一筆還有別欄的衝突：只收掉金額那一組，別欄照樣要選', async () => {
    const t = await setup('repayment.patch', REPAYMENT_PATH, REPAYMENT);
    await t.edit(REPAYMENT, { amount: 1200, currency: 'USD', note: '我' });
    const v2 = t.partner({ amount: 1300, note: '旅伴' });
    await t.queue.flush();
    await t.edit(v2, { amount: 1500 });
    await t.queue.flush();

    const [left] = await t.list();
    expect(left).toMatchObject({ body: { note: '我' }, theirs: { amount: 1500, note: '旅伴' }, fields: ['note'] });
    await t.inbox.resolve(left!, 'mine');
    expect(t.cloud()).toMatchObject({ amount: 1500, currency: 'JPY', note: '我' });
  });

  it('較晚的修改最後沒有存進雲端：較早的衝突保留，標明是較早輸入的', async () => {
    const { t, v2 } = await conflicted();
    await t.edit(v2, { amount: 1500 });
    await t.edit({ ...v2, amount: 1500 }, { amount: 1300 });
    t.partner({ note: '旅伴' });
    await t.queue.flush();

    expect(await t.list()).toMatchObject([{ body: { amount: 1200, currency: 'USD' }, earlier: ['amount', 'currency', 'fromId', 'toId'] }]);
    expect(t.cloud()).toMatchObject({ amount: 1300, currency: 'JPY', note: '旅伴' });
  });

  it('較晚的金額是旅伴先存成一樣的，自己只存進別的欄位：較早的衝突保留並標明', async () => {
    const { t, v2 } = await conflicted();
    await t.edit(v2, { amount: 1500, note: '我' });
    t.partner({ amount: 1500 });
    await t.queue.flush();

    expect(await t.list()).toMatchObject([{ body: { amount: 1200, currency: 'USD' }, theirs: { amount: 1500 }, earlier: ['amount', 'currency', 'fromId', 'toId'] }]);
    expect(t.cloud()).toMatchObject({ amount: 1500, currency: 'JPY', note: '我' });
  });

  it('較早的輸入裡，還沒問過的那一組不收掉，標明是較早輸入的', async () => {
    const t = await setup('repayment.patch', REPAYMENT_PATH, REPAYMENT);
    await t.edit(REPAYMENT, { note: '我', currency: 'USD' });
    const v2 = t.partner({ note: '旅伴' });
    await t.queue.flush();
    await t.edit(v2, { amount: 1500 });
    await t.queue.flush();

    expect(await t.list()).toMatchObject([{ body: { note: '我', currency: 'USD' }, theirs: { amount: 1500, currency: 'JPY' }, earlier: ['amount', 'currency', 'fromId', 'toId'] }]);

    await t.edit({ ...v2, amount: 1500 }, { amount: 1600 });
    await t.queue.flush();
    expect(await t.list()).toMatchObject([{ body: { note: '我', currency: 'USD' }, theirs: { amount: 1600 }, earlier: ['amount', 'currency', 'fromId', 'toId'] }]);
  });
});
