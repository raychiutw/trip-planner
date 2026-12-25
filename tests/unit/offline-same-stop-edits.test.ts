import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createConflictInbox } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore, type NewQueuedOp } from '../../src/lib/offline/queueStore';
import { stopBase, TRIP_OFFLINE_OPS } from '../../src/lib/offline/tripOfflineOps';
import type { ErrorCodeType } from '../../src/types/api';

const STOP = '/api/trips/t1/entries/5';
const EXPENSE = '/api/trips/t1/expenses/e1';
const ORIGINAL = { title: '首里城', startTime: '09:00', endTime: '10:30', description: '原本' };
const NAMES: Record<string, string> = { start_time: 'startTime', end_time: 'endTime', description: 'description' };

type Fields = Record<string, unknown>;
type Row = Record<string, unknown> & { version: number };

const unversioned: string[] = [];
afterEach(() => { expect(unversioned.splice(0)).toEqual([]); });

async function setup(rows: Record<string, Row | null>) {
  const sent: string[] = [];
  let refuse: ((...args: Parameters<OfflineSend>) => void) | null = null;
  const fail = (status: number, code: string, extra = {}) => new ApiError(code as ErrorCodeType, status, undefined, { error: { code, ...extra } });
  const send: OfflineSend = async (method, url, body) => {
    const [path, query] = url.split('?') as [string, string?];
    if (method !== 'GET') sent.push(`${method} ${JSON.stringify(body ?? null)}`);
    const row = rows[path];
    if (method === 'PUT') { rows[path] = { ...(body as object), version: 1 }; return rows[path]; }
    if (!row) throw fail(404, 'DATA_NOT_FOUND');
    if (method === 'GET') return row;
    const { expectedVersion = new URLSearchParams(query).get('expectedVersion'), ...fields } = (body ?? {}) as Fields;
    if (expectedVersion == null) {
      unversioned.push(`${method} ${path}`);
      if (path !== STOP) throw fail(400, 'DATA_VALIDATION');
    } else if (Number(expectedVersion) !== row.version) throw fail(409, 'STALE_ENTRY', path !== STOP ? { current: { ...row } } : {});
    if (method === 'DELETE') { rows[path] = null; return {}; }
    for (const [k, v] of Object.entries(fields)) row[path === STOP ? NAMES[k]! : k] = v;
    row.version += 1;
    return { ...row };
  };
  const conflicts = createMemoryConflictStore();
  const store = createMemoryQueueStore();
  const openTab = async () => {
    const opened = createOfflineQueue({ send: (...args) => { refuse?.(...args); return send(...args); }, store, ops: [...TRIP_OFFLINE_OPS, ...EXPENSE_OFFLINE_OPS], conflicts });
    await opened.setAccount('u1');
    return opened;
  };
  const queue = await openTab();
  const inbox = createConflictInbox({ store: conflicts, queue });
  const enqueue = async (...ops: NewQueuedOp[]) => { for (const op of ops) await queue.enqueue(op); };
  return {
    rows, sent, store, queue, inbox, conflicts, enqueue, fail, openTab,
    refuse: (fn: typeof refuse) => { refuse = fn; },
    async sync() { await queue.flush(); await inbox.refresh(); return inbox.getSnapshot().items; },
  };
}

const edit = (body: Record<string, unknown>, before: Partial<typeof ORIGINAL> = {}): NewQueuedOp => ({
  type: 'entry.update', method: 'PATCH', path: STOP, body: { ...body, expectedVersion: 3 },
  base: stopBase({ ...ORIGINAL, ...before }), args: { tripId: 't1', dayNum: 1, entryId: 5 },
});
const stop = (theirs: Partial<typeof ORIGINAL>, version = 4): Record<string, Row | null> => ({ [STOP]: { id: 5, ...ORIGINAL, ...theirs, version } });

describe('離線時連續改同一個停留點，旅伴也改過', () => {
  const twice = [edit({ description: 'A' }), edit({ description: 'B' }, { description: 'A' })];

  it('只留一筆衝突，從最初的內容比到最後的內容；選「你的」存成最後的內容，不再冒出新衝突', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(...twice);
    const items = await t.sync();
    expect(items).toMatchObject([{ fields: ['description'], base: { description: '原本' }, body: { description: 'B' }, theirs: { description: 'C' } }]);
    expect(t.queue.getSnapshot().pending).toBe(0);

    await t.inbox.resolve(items[0]!, 'mine');
    expect(t.rows[STOP]).toMatchObject({ description: 'B' });
    expect(await t.conflicts.list('u1')).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('選「對方的」就是旅伴的內容', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(...twice);
    const [item] = await t.sync();
    await t.inbox.resolve(item!, 'theirs');
    expect(t.rows[STOP]).toMatchObject({ description: 'C' });
    expect(await t.conflicts.list('u1')).toEqual([]);
  });

  it('第二次改的是別的欄位：同一筆衝突裡，沒衝突的欄位自動合併', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ start_time: '08:00', description: 'A' }), edit({ end_time: '11:00' }, { startTime: '08:00', description: 'A' }));
    const items = await t.sync();
    expect(items).toMatchObject([{ fields: ['description'] }]);
    await t.inbox.resolve(items[0]!, 'theirs');
    expect(t.rows[STOP]).toMatchObject({ startTime: '08:00', endTime: '11:00', description: 'C' });
  });

  it('前一次修改沒帶到的欄位，以後一次的原始內容比對', async () => {
    const t = await setup(stop({ startTime: '07:00' }));
    const onlyTime = { ...edit({ start_time: '08:00' }), base: stopBase({ title: '首里城', startTime: '09:00', endTime: '10:30' }) };
    await t.enqueue(onlyTime, edit({ description: 'B' }, { startTime: '08:00' }));
    expect(await t.sync()).toMatchObject([{ fields: ['start_time'], base: { description: '原本' }, body: { start_time: '08:00', description: 'B' } }]);
  });

  it('最後改成和旅伴一樣：不算衝突', async () => {
    const t = await setup(stop({ description: 'B' }));
    await t.enqueue(...twice);
    expect(await t.sync()).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
    expect(t.rows[STOP]).toMatchObject({ description: 'B', version: 4 });
  });

  it('最後改回原樣：不算衝突，其他修改照樣送出', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ start_time: '08:00', description: 'A' }), edit({ description: '原本' }, { startTime: '08:00', description: 'A' }));
    expect(await t.sync()).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
    expect(t.rows[STOP]).toMatchObject({ startTime: '08:00', description: 'C' });
  });

  it('同步途中又改了一次：仍是同一筆衝突', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(twice[0]!);
    const apply = t.conflicts.apply;
    t.conflicts.apply = async (...args) => {
      t.conflicts.apply = apply;
      const record = await apply(...args);
      await t.queue.enqueue(twice[1]!);
      return record;
    };
    expect(await t.sync()).toMatchObject([{ base: { description: '原本' }, body: { description: 'B' }, theirs: { description: 'C' } }]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('別的停留點不會被併進來', async () => {
    const other = '/api/trips/t1/entries/6';
    const t = await setup({ ...stop({ description: 'C' }), [other]: { id: 6, ...ORIGINAL, description: 'C', version: 4 } });
    await t.enqueue(twice[0]!, { ...twice[0]!, path: other });
    expect((await t.sync()).map((c) => c.path)).toEqual([STOP, other]);
  });

  it('停留點已被刪除：兩次修改合成一筆被拒絕的紀錄', async () => {
    const t = await setup({ [STOP]: null });
    await t.enqueue(...twice);
    expect(await t.sync()).toMatchObject([{ kind: 'rejected', errorCode: 'DATA_NOT_FOUND', body: { description: 'B' } }]);
  });
});

describe('內容已經和雲端一樣', () => {
  it('舊版留下、沒有原始內容的修改：視為已同步，不產生空的衝突', async () => {
    const t = await setup(stop({ description: 'A' }));
    const { base: _base, ...legacy } = edit({ description: 'A' });
    await t.enqueue(legacy);
    expect(await t.sync()).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('沒有原始內容而且不一樣，仍要使用者選', async () => {
    const t = await setup(stop({ description: 'C' }));
    const { base: _base, ...legacy } = edit({ description: 'A' });
    await t.enqueue(legacy);
    expect(await t.sync()).toMatchObject([{ fields: ['description'] }]);
  });
});

describe('支出用同一套規則', () => {
  const BASE = { id: 'e1', title: '晚餐', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
  const patch = (body: Record<string, unknown>, before = {}): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { ...body, expectedVersion: 3 }, base: { ...BASE, ...before, version: 3 } });
  const theirs = () => ({ [EXPENSE]: { ...BASE, amount: 1300, version: 4 } });
  const remove = (before = {}): NewQueuedOp => ({ type: 'expense.delete', method: 'DELETE', path: `${EXPENSE}?expectedVersion=3`, base: { ...BASE, ...before, version: 3 } });

  it('連續改金額：一筆衝突，選「你的」存成最後的金額', async () => {
    const t = await setup(theirs());
    await t.enqueue(patch({ amount: 1100 }), patch({ amount: 1200 }, { amount: 1100 }));
    const items = await t.sync();
    expect(items).toMatchObject([{ base: { amount: 1000 }, body: { amount: 1200 } }]);
    await t.inbox.resolve(items[0]!, 'mine');
    expect(t.rows[EXPENSE]).toMatchObject({ amount: 1200 });
    expect(await t.conflicts.list('u1')).toEqual([]);
  });

  it('改完又刪除：只問要不要刪除，選「仍要刪除」就刪掉', async () => {
    const t = await setup(theirs());
    await t.enqueue(patch({ amount: 1100 }), remove({ amount: 1100 }));
    const items = await t.sync();
    expect(items).toMatchObject([{ kind: 'deleteStale', base: { amount: 1000 }, theirs: { amount: 1300 } }]);
    await t.inbox.resolve(items[0]!, 'mine');
    expect(t.rows[EXPENSE]).toBeNull();
    expect(await t.conflicts.list('u1')).toEqual([]);
  });

  it('改完又刪除，選「保留對方的」：刪除前的修改回到衝突清單', async () => {
    const t = await setup(theirs());
    await t.enqueue(patch({ amount: 1100 }), remove({ amount: 1100 }));
    const [item] = await t.sync();
    await t.inbox.resolve(item!, 'theirs');
    expect(await t.conflicts.list('u1')).toMatchObject([{ kind: 'stale', base: { amount: 1000 }, body: { amount: 1100 }, theirs: { amount: 1300 } }]);
    expect(t.inbox.getSnapshot().items).toHaveLength(1);
    expect(t.rows[EXPENSE]).toMatchObject({ amount: 1300 });
  });

  it('改完又刪除，刪除被拒絕：刪除前的修改仍在衝突清單', async () => {
    const path = '/api/trips/t1/expense-members/m1';
    const base = { id: 'm1', name: '小明', version: 3 };
    const t = await setup({ [path]: { ...base, name: '阿明', version: 4 } });
    t.refuse((method) => { if (method === 'DELETE') throw t.fail(409, 'DATA_CONFLICT', { reason: 'EXPENSE_MEMBER_IN_USE' }); });
    await t.enqueue(
      { type: 'expenseMember.patch', method: 'PATCH', path, body: { name: '王小明', expectedVersion: 3 }, base },
      { type: 'expenseMember.delete', method: 'DELETE', path: `${path}?expectedVersion=3`, base: { ...base, name: '王小明' } },
    );
    const items = await t.sync();
    expect(items).toHaveLength(2);
    expect(items).toMatchObject([{ kind: 'rejected', method: 'DELETE' }, { kind: 'stale', body: { name: '王小明' }, theirs: { name: '阿明' } }]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('刪除時斷線，下次才刪掉：不留下任何衝突', async () => {
    const t = await setup(theirs());
    await t.enqueue(patch({ amount: 1100 }), remove({ amount: 1100 }));
    t.refuse((method) => { if (method === 'DELETE') throw t.fail(0, 'NET_OFFLINE'); });
    expect(await t.sync()).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(1);
    t.refuse(null);
    t.rows[EXPENSE] = null;
    expect(await t.sync()).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('改回沒有衝突時，中間新增的成員先送出', async () => {
    const t = await setup({ [EXPENSE]: { ...BASE, title: '居酒屋', version: 4 } });
    const member = '/api/trips/t1/expense-members/m9';
    await t.enqueue(
      patch({ title: '續攤' }),
      { type: 'expenseMember.put', method: 'PUT', path: member, body: { name: '新成員' } },
      patch({ title: '晚餐', splits: [{ memberId: 'a' }, { memberId: 'm9' }] }, { title: '續攤' }),
    );
    expect(await t.sync()).toEqual([]);
    expect(t.rows[EXPENSE]).toMatchObject({ title: '居酒屋', splits: [{ memberId: 'a' }, { memberId: 'm9' }] });
    expect(t.sent.map((s) => s.split(' ')[0])).toEqual(['PATCH', 'PUT', 'PATCH']);
  });
});

describe('清單裡已有衝突，之後又存成功', () => {
  const seen = (body: Record<string, unknown>, before: Partial<typeof ORIGINAL>): NewQueuedOp => ({ ...edit(body, before), body: { ...body, expectedVersion: 4 } });

  it('同一欄存成功：舊衝突跟著消失', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ description: 'A' }));
    expect(await t.sync()).toHaveLength(1);
    await t.enqueue(seen({ description: 'B' }, { description: 'C' }));
    expect(await t.sync()).toEqual([]);
    expect(t.rows[STOP]).toMatchObject({ description: 'B' });
  });

  it('只存了其中一欄：另一欄的衝突保留', async () => {
    const t = await setup(stop({ description: 'C', startTime: '07:00' }));
    await t.enqueue(edit({ description: 'A', start_time: '08:00' }));
    const [before] = await t.sync();
    await t.enqueue(seen({ description: 'B' }, { description: 'C', startTime: '07:00' }));
    const items = await t.sync();
    expect(items).toMatchObject([{ id: before!.id, fields: ['start_time'], body: { start_time: '08:00' } }]);
    expect(items[0]!.body).not.toHaveProperty('description');
    await t.inbox.resolve(items[0]!, 'mine');
    expect(t.rows[STOP]).toMatchObject({ startTime: '08:00', description: 'B' });
    expect(await t.conflicts.list('u1')).toEqual([]);
  });

  it('剩下的都是沒有衝突的修改：直接送出，不留空的衝突', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ description: 'A', start_time: '08:00' }));
    await t.sync();
    await t.enqueue(seen({ description: 'B' }, { description: 'C' }));
    expect(await t.sync()).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
    expect(t.rows[STOP]).toMatchObject({ startTime: '08:00', description: 'B' });
  });

  it('連線時直接存好的也算', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ description: 'A' }));
    await t.sync();
    await t.queue.markSaved(seen({ description: 'B' }, { description: 'C' }));
    expect(await t.conflicts.list('u1')).toEqual([]);
    expect(t.inbox.getSnapshot().items).toEqual([]);
  });

  it('沒存成功、存的是別的欄位、或只是沿用原值：衝突不變', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ description: 'A' }));
    const before = await t.sync();
    await t.enqueue(seen({ end_time: '12:00', description: 'C' }, { description: 'C' }));
    t.refuse(() => { throw t.fail(500, 'SYS_INTERNAL'); });
    expect(await t.sync()).toEqual(before);
    t.refuse(null);
    expect(await t.sync()).toEqual(before);
    expect(t.rows[STOP]).toMatchObject({ endTime: '12:00' });
  });

  it('支出的金額與分攤是一組：只存了金額，分攤的衝突仍以新的金額呈現', async () => {
    const base = { id: 'e1', title: '晚餐', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
    const splits = [{ memberId: 'a' }, { memberId: 'b' }];
    const t = await setup({ [EXPENSE]: { ...base, amount: 1300, version: 4 } });
    await t.enqueue({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { amount: 1100, splits, expectedVersion: 3 }, base: { ...base, version: 3 } });
    await t.sync();
    await t.enqueue({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { amount: 1500, expectedVersion: 4 }, base: { ...base, amount: 1300, version: 4 } });
    const items = await t.sync();
    expect(items).toMatchObject([{ body: { splits }, base: { amount: 1500 }, theirs: { amount: 1500 }, fields: expect.arrayContaining(['amount', 'splits']) }]);
  });

  it('支出的金額與旅伴相同、分攤已另外存好：只剩名稱要選', async () => {
    const base = { id: 'e1', title: '晚餐', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
    const splits = [{ memberId: 'a' }, { memberId: 'b' }];
    const t = await setup({ [EXPENSE]: { ...base, title: '旅伴', amount: 1300, version: 4 } });
    await t.enqueue({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { title: 'A', amount: 1300, splits, expectedVersion: 3 }, base: { ...base, version: 3 } });
    expect((await t.sync())[0]!.fields).toContain('splits');
    await t.enqueue({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { splits: [{ memberId: 'b' }], expectedVersion: 4 }, base: { ...base, title: '旅伴', amount: 1300, version: 4 } });
    expect(await t.sync()).toMatchObject([{ fields: ['title'], body: { title: 'A' }, theirs: { title: '旅伴' } }]);
  });
});

describe('較早輸入的修改不會蓋掉較晚輸入的', () => {
  const EXP = { id: 'e1', title: '晚餐', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
  const later = (description: string, seen: string): NewQueuedOp => ({ ...edit({ description }, { description: seen }), body: { description, expectedVersion: 4 } });

  it('較舊的衝突選「你的」存成功，較新的被拒絕紀錄仍在', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ description: 'A' }));
    const [older] = await t.sync();
    t.refuse((method, _path, body) => { if (method === 'PATCH' && (body as Row).description === 'Z') throw t.fail(400, 'DATA_VALIDATION'); });
    await t.enqueue(later('Z', 'C'));
    await t.sync();
    await t.inbox.resolve(older!, 'mine');
    expect(t.rows[STOP]).toMatchObject({ description: 'A' });
    expect(t.inbox.getSnapshot().items).toMatchObject([{ kind: 'rejected', body: { description: 'Z' } }]);
  });

  it('佇列裡已有較新的修改，再選舊衝突的「你的」：存成較新的', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ description: 'A' }));
    const [older] = await t.sync();
    await t.enqueue(later('B', 'C'));
    await t.inbox.resolve(older!, 'mine');
    expect(t.rows[STOP]).toMatchObject({ description: 'B' });
    expect(t.inbox.getSnapshot().items).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('直接存檔的途中又離線改了一次：後改的留著', async () => {
    const t = await setup(stop({ description: '原本' }, 3));
    const saving = t.queue.stamp(edit({ description: 'A' }));
    await t.enqueue(edit({ description: 'B' }, { description: 'A' }));
    await t.queue.markSaved(await saving);
    expect(await t.queue.listPending()).toMatchObject([{ body: { description: 'B' } }]);
  });

  describe('刪除衝突選「保留對方的」', () => {
    const title = (value: string, seen: string, expectedVersion: number): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { title: value, expectedVersion }, base: { ...EXP, title: seen, version: expectedVersion } });
    const deletedThenEdited = async () => {
      const t = await setup({ [EXPENSE]: { ...EXP, title: '居酒屋', version: 4 } });
      await t.enqueue(title('A', '晚餐', 3), { type: 'expense.delete', method: 'DELETE', path: `${EXPENSE}?expectedVersion=3`, base: { ...EXP, title: 'A', version: 3 } });
      const [deletion] = await t.sync();
      return { t, deletion: deletion! };
    };

    it('刪除前的舊修改不會取代之後的修改；接著選「你的」仍有作用', async () => {
      const { t, deletion } = await deletedThenEdited();
      Object.assign(t.rows[EXPENSE]!, { title: '旅伴二', version: 5 });
      await t.enqueue(title('B', '居酒屋', 4));
      const [, newer] = await t.sync();
      await t.inbox.resolve(deletion, 'theirs');
      expect(t.inbox.getSnapshot().items).toMatchObject([{ id: newer!.id, body: { title: 'B' }, theirs: { title: '旅伴二' } }]);
      await t.inbox.resolve(newer!, 'mine');
      expect(t.rows[EXPENSE]).toMatchObject({ title: 'B' });
      expect(await t.conflicts.list('u1')).toEqual([]);
    });

    it('選「仍要刪除」後又和旅伴的新修改衝突：兩次修改都跟著刪除留下', async () => {
      const { t, deletion } = await deletedThenEdited();
      await t.enqueue({ ...title('', '', 4), body: { category: 'food', expectedVersion: 4 }, base: { ...EXP, category: null, version: 4 } });
      t.refuse(() => { throw t.fail(0, 'NET_OFFLINE'); });
      await t.inbox.resolve(deletion, 'mine');
      t.refuse(null);
      Object.assign(t.rows[EXPENSE]!, { category: 'transport', version: 5 });
      expect(await t.sync()).toMatchObject([{ kind: 'deleteStale', undone: { body: { title: 'A', category: 'food' } } }]);
    });

    it('之後的修改已經存好：不再拿舊修改來問', async () => {
      const { t, deletion } = await deletedThenEdited();
      await t.enqueue(title('B', '居酒屋', 4));
      await t.sync();
      await t.inbox.resolve(deletion, 'theirs');
      expect(await t.conflicts.list('u1')).toEqual([]);
      expect(t.rows[EXPENSE]).toMatchObject({ title: 'B' });
    });
  });

  describe('時間往回調或重送之後，仍分得出先後', () => {
    const HOUR = 3600_000;
    const at = (time: number) => vi.useFakeTimers({ toFake: ['Date'], now: time });
    const NOW = 1_900_000_000_000;
    afterEach(() => { vi.useRealTimers(); });

    it.each([['另一個已開著的分頁', false], ['重開的分頁', true]])('時間往回調一小時，在%s再改一次：留下後改的', async (_where, reopened) => {
      at(NOW);
      const t = await setup(stop({ description: 'C' }));
      const opened = reopened ? null : await t.openTab();
      await t.enqueue(edit({ description: 'A' }));
      at(NOW - HOUR);
      await (opened ?? await t.openTab()).enqueue(edit({ description: 'B' }, { description: 'A' }));
      expect(await t.sync()).toMatchObject([{ body: { description: 'B' } }]);
    });

    it('時間往回調一小時，在另一個分頁按儲存卻斷線：排入佇列後仍算後改的，之後再改的更晚', async () => {
      at(NOW);
      const t = await setup(stop({ description: 'C' }));
      const other = await t.openTab();
      await t.enqueue(edit({ description: 'A' }));
      at(NOW - HOUR);
      const saving = other.stamp(edit({ description: 'B' }, { description: 'A' }));
      await other.enqueue(edit({ description: 'D' }, { description: 'B' }));
      await other.enqueue(await saving);
      expect(await t.sync()).toMatchObject([{ body: { description: 'D' } }]);
    });

    it('重開分頁後只剩衝突紀錄：再改一次仍算後改的', async () => {
      at(NOW);
      const t = await setup(stop({ description: 'C' }));
      await t.enqueue(edit({ description: 'A' }));
      await t.sync();
      at(NOW - HOUR);
      Object.assign(t.rows[STOP]!, { description: 'D', version: 5 });
      await (await t.openTab()).enqueue(later('B', 'C'));
      expect(await t.sync()).toMatchObject([{ body: { description: 'B' } }]);
    });

    it('合併後重送斷線：各欄仍記得原本的先後，較晚存好的不會被蓋掉', async () => {
      at(NOW);
      const t = await setup(stop({ description: 'C' }));
      await t.enqueue(edit({ description: 'A', start_time: '08:00' }));
      await t.sync();
      at(NOW + HOUR);
      const saving = await t.queue.stamp(edit({ start_time: '08:30' }, { startTime: '08:00' }));
      at(NOW + 2 * HOUR);
      await t.enqueue(edit({ description: '原本' }, { description: 'A', startTime: '08:00' }));
      let patches = 0;
      t.refuse((method) => { if (method === 'PATCH' && ++patches === 2) throw t.fail(0, 'NET_OFFLINE'); });
      await t.queue.flush();
      expect(await t.queue.listPending()).toMatchObject([{ body: { start_time: '08:00' } }]);
      await t.queue.markSaved(saving);
      expect(await t.queue.listPending()).toEqual([]);
    });
  });

  it('舊版留下、沒有輸入時間的資料：衝突紀錄較早，佇列依排入順序', async () => {
    const t = await setup(stop({ description: 'C' }));
    const { fields, ...op } = { ...edit({ description: 'A' }), fields: ['description'] };
    await t.conflicts.add('u1', { ...op, kind: 'stale', fields, theirs: { ...stopBase({ ...ORIGINAL, description: 'C' }), version: 4 } });
    await t.store.append('u1', edit({ description: 'B' }, { description: 'A' }));
    await t.store.append('u1', edit({ description: 'D' }, { description: 'B' }));
    const items = await t.sync();
    expect(items).toMatchObject([{ base: { description: '原本' }, body: { description: 'D' } }]);
    await t.inbox.resolve(items[0]!, 'mine');
    expect(t.rows[STOP]).toMatchObject({ description: 'D' });
  });
});

describe('「修正…」存檔後，只移除當初帶入的內容', () => {
  const EXP = { id: 'e1', title: '晚餐', note: '備註', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
  const patch = (body: Record<string, unknown>, seen: Record<string, unknown>): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { ...body, expectedVersion: 3 }, base: { ...EXP, ...seen, version: 3 } });
  const opened = async (body: Record<string, unknown>, theirs: Record<string, unknown>) => {
    const t = await setup({ [EXPENSE]: { ...EXP, ...theirs, version: 4 } });
    await t.enqueue(patch(body, {}));
    const [seen] = await t.sync();
    return { t, seen: seen! };
  };

  it('沒有再改：整筆移除', async () => {
    const { t, seen } = await opened({ title: 'A' }, { title: '旅伴' });
    expect(await t.inbox.resolve(seen, 'fixed')).toBe('applied');
    expect(t.inbox.getSnapshot().items).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('打開後又併進別欄的衝突：那一欄還在', async () => {
    const { t, seen } = await opened({ title: 'A' }, { title: '旅伴', note: '旅伴備註' });
    await t.enqueue(patch({ note: '我的備註' }, { title: 'A' }));
    await t.sync();
    await t.inbox.resolve(seen, 'fixed');
    const [left] = t.inbox.getSnapshot().items;
    expect(left).toMatchObject({ id: seen.id, fields: ['note'], theirs: { note: '旅伴備註' } });
    expect(left!.body).toEqual({ note: '我的備註', expectedVersion: 3 });
  });

  it('打開後又併進沒有衝突的修改：直接存好', async () => {
    const { t, seen } = await opened({ title: 'A' }, { title: '旅伴' });
    await t.enqueue(patch({ note: '我的備註' }, { title: 'A' }));
    await t.sync();
    await t.inbox.resolve(seen, 'fixed');
    expect(t.inbox.getSnapshot().items).toEqual([]);
    expect(t.rows[EXPENSE]).toMatchObject({ title: '旅伴', note: '我的備註' });
  });

  it('打開後同一欄又改了：後改的留著', async () => {
    const { t, seen } = await opened({ title: 'A' }, { title: '旅伴' });
    await t.enqueue(patch({ title: 'B' }, { title: 'A' }));
    await t.sync();
    await t.inbox.resolve(seen, 'fixed');
    expect(t.inbox.getSnapshot().items).toMatchObject([{ body: { title: 'B' }, fields: ['title'] }]);
  });

  it('打開後只改了分攤：金額跟著分攤一起留下', async () => {
    const { t, seen } = await opened({ amount: 1500, title: 'A' }, { amount: 1300, title: '旅伴' });
    await t.enqueue(patch({ splits: [{ memberId: 'b' }] }, { amount: 1500, title: 'A' }));
    await t.sync();
    await t.inbox.resolve(seen, 'fixed');
    const [left] = t.inbox.getSnapshot().items;
    expect(left!.body).toEqual({ amount: 1500, splits: [{ memberId: 'b' }], expectedVersion: 3 });
    expect(left!.fields).toEqual(expect.arrayContaining(['amount', 'splits']));
    expect(left!.fields).not.toContain('title');
  });
});

describe('支出的金額與分攤整組採用', () => {
  const EXP = { id: 'e1', title: '晚餐', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
  const both = [{ memberId: 'a' }, { memberId: 'b' }];
  const patch = (body: Record<string, unknown>, seen: Record<string, unknown> = {}, version = 3): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { ...body, expectedVersion: version }, base: { ...EXP, ...seen, version } });
  const server = (theirs: Record<string, unknown>) => setup({ [EXPENSE]: { ...EXP, ...theirs, version: 4 } });
  const partner = (t: Awaited<ReturnType<typeof setup>>, fields: Record<string, unknown>) => Object.assign(t.rows[EXPENSE]!, fields, { version: t.rows[EXPENSE]!.version + 1 });

  it.each([['mine', 1000, both], ['theirs', 1300, EXP.splits]] as const)('只改分攤、旅伴改了金額，選 %s：金額與分攤都用同一邊', async (choice, amount, splits) => {
    const t = await server({ amount: 1300, title: '旅伴' });
    await t.enqueue(patch({ splits: both }));
    const [item] = await t.sync();
    expect(await t.inbox.resolve(item!, choice)).toBe('applied');
    expect(t.rows[EXPENSE]).toMatchObject({ amount, splits, splitMethod: 'equal', title: '旅伴' });
    expect(await t.conflicts.list('u1')).toEqual([]);
  });

  it('金額改過又改回原樣，選「你的」仍是整組', async () => {
    const t = await server({ amount: 1300 });
    await t.enqueue(patch({ amount: 1100, splits: both }), patch({ amount: 1000 }, { amount: 1100, splits: both }));
    const [item] = await t.sync();
    await t.inbox.resolve(item!, 'mine');
    expect(t.rows[EXPENSE]).toMatchObject({ amount: 1000, splits: both });
  });

  it('還款只改幣別、旅伴改了金額，選「你的」：整組用我的', async () => {
    const path = '/api/trips/t1/repayments/r1';
    const base = { id: 'r1', amount: 1000, currency: 'JPY', fromId: 'a', toId: 'b', date: '2027-01-01', note: null };
    const t = await setup({ [path]: { ...base, amount: 1300, version: 4 } });
    await t.enqueue({ type: 'repayment.patch', method: 'PATCH', path, body: { currency: 'TWD', expectedVersion: 3 }, base: { ...base, version: 3 } });
    const [item] = await t.sync();
    await t.inbox.resolve(item!, 'mine');
    expect(t.rows[path]).toMatchObject({ amount: 1000, currency: 'TWD' });
  });

  it('看過旅伴的金額才改分攤，旅伴又改回最初的金額：先問', async () => {
    const t = await server({ title: '旅伴', amount: 2000 });
    await t.enqueue(patch({ title: 'A' }));
    await t.sync();
    await t.enqueue(patch({ title: 'B', splits: both }, { title: '旅伴', amount: 2000 }, 4));
    partner(t, { amount: 1000 });
    const [item] = await t.sync();
    expect(item).toMatchObject({ fields: expect.arrayContaining(['amount', 'splits']), theirs: { amount: 1000 } });
    await t.inbox.resolve(item!, 'mine');
    expect(t.rows[EXPENSE]).toMatchObject({ title: 'B', amount: 2000, splits: both });
  });
});

describe('看過旅伴的內容才改的', () => {
  it.each([['原本'], ['D']])('旅伴改成和我先前一樣，我看到後再改，旅伴又改成「%s」：先問', async (last) => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ description: 'A' }));
    await t.sync();
    Object.assign(t.rows[STOP]!, { description: last, version: 6 });
    await t.enqueue({ ...edit({ description: 'B' }, { description: 'A' }), body: { description: 'B', expectedVersion: 5 } });
    expect(await t.sync()).toMatchObject([{ fields: ['description'], body: { description: 'B' }, theirs: { description: last } }]);
    expect(t.rows[STOP]).toMatchObject({ description: last });
  });
});

describe('自動重送途中旅伴又改了', () => {
  const eachResend = (t: Awaited<ReturnType<typeof setup>>, act: (nth: number) => void) => {
    let patches = 0;
    t.refuse((method) => { if (method === 'PATCH' && ++patches > 1) act(patches - 1); });
  };
  const partner = (t: Awaited<ReturnType<typeof setup>>, fields: Record<string, unknown>) => Object.assign(t.rows[STOP]!, fields, { version: t.rows[STOP]!.version + 1 });

  it('兩邊改的是不同欄位：再合併一次，不留下沒有內容的衝突', async () => {
    const t = await setup(stop({ endTime: '11:00' }));
    eachResend(t, (nth) => { if (nth === 1) partner(t, { endTime: '11:30' }); });
    await t.enqueue(edit({ description: 'A' }));
    expect(await t.sync()).toEqual([]);
    expect(t.rows[STOP]).toMatchObject({ description: 'A', endTime: '11:30' });
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('旅伴一直在改：先停下來，修改留在待送，下次再送', async () => {
    const t = await setup(stop({ endTime: '11:00' }));
    eachResend(t, (nth) => partner(t, { endTime: `11:${10 + nth}` }));
    await t.enqueue(edit({ description: 'A' }));
    expect(await t.sync()).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(1);
    t.refuse(null);
    await t.sync();
    expect(t.rows[STOP]).toMatchObject({ description: 'A' });
  });

  it('旅伴先改成和我一樣、再改成別的：列入衝突，選「對方的」保留旅伴最後的值', async () => {
    const t = await setup(stop({ description: 'C' }));
    eachResend(t, (nth) => { if (nth === 1) partner(t, { description: 'D', startTime: '07:00' }); });
    await t.enqueue(edit({ description: 'C', start_time: '08:00' }));
    const [item] = await t.sync();
    expect(item!.fields.sort()).toEqual(['description', 'start_time']);
    await t.inbox.resolve(item!, 'theirs');
    expect(t.rows[STOP]).toMatchObject({ description: 'D', startTime: '07:00' });
  });
});

describe('離線新增被拒絕', () => {
  const EXP = { title: '晚餐', amount: 1000, currency: 'KRW', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
  const create: NewQueuedOp = { type: 'expense.put', method: 'PUT', path: EXPENSE, body: EXP };
  const patch = (body: Record<string, unknown>): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { ...body, expectedVersion: 0 }, base: { ...EXP, id: 'e1', version: 0 } });
  const refused = async () => {
    const t = await setup({ [EXPENSE]: null });
    t.refuse((method) => { if (method === 'PUT') throw t.fail(400, 'DATA_VALIDATION', { reason: 'CURRENCY_NOT_ALLOWED' }); });
    return t;
  };

  it('之後的修改併進那筆新增，留下最後的內容與真正原因', async () => {
    const t = await refused();
    await t.enqueue(create, patch({ amount: 1500 }), patch({ amount: 2222, title: '宵夜' }));
    expect(await t.sync()).toMatchObject([{ method: 'PUT', reason: 'CURRENCY_NOT_ALLOWED', body: { ...EXP, amount: 2222, title: '宵夜' } }]);
    expect((await t.conflicts.list('u1'))[0]!.body).not.toHaveProperty('expectedVersion');
    expect(t.sent).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });

  it('被拒絕之後才送出的修改也併進去', async () => {
    const t = await refused();
    await t.enqueue(create);
    const [first] = await t.sync();
    await t.enqueue(patch({ amount: 2222 }));
    expect(await t.sync()).toMatchObject([{ id: first!.id, method: 'PUT', reason: 'CURRENCY_NOT_ALLOWED', body: { ...EXP, amount: 2222 } }]);
  });

  it('接著刪除：不留下任何東西', async () => {
    const t = await refused();
    await t.enqueue(create, patch({ amount: 2222 }), { type: 'expense.delete', method: 'DELETE', path: `${EXPENSE}?expectedVersion=0`, base: { ...EXP, id: 'e1', version: 0 } });
    expect(await t.sync()).toEqual([]);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });
});

describe('已有修改衝突時刪除那筆支出', () => {
  const EXP = { id: 'e1', title: '晚餐', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
  const conflicted = async () => {
    const t = await setup({ [EXPENSE]: { ...EXP, title: '旅伴一', version: 4 } });
    await t.enqueue({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { title: 'A', expectedVersion: 3 }, base: { ...EXP, version: 3 } });
    await t.sync();
    await t.enqueue({ type: 'expense.delete', method: 'DELETE', path: `${EXPENSE}?expectedVersion=4`, base: { ...EXP, title: '旅伴一', version: 4 } });
    return t;
  };

  it('刪除成功：舊衝突一併移除', async () => {
    const t = await conflicted();
    expect(await t.sync()).toEqual([]);
    expect(t.rows[EXPENSE]).toBeNull();
  });

  it('旅伴又改過：只留刪除那一筆；選「保留」後，我的修改還在', async () => {
    const t = await conflicted();
    Object.assign(t.rows[EXPENSE]!, { title: '旅伴二', version: 5 });
    const items = await t.sync();
    expect(items).toMatchObject([{ kind: 'deleteStale', theirs: { title: '旅伴二' }, undone: { body: { title: 'A' } } }]);
    expect(await t.inbox.resolve(items[0]!, 'theirs')).toBe('conflictedAgain');
    expect(t.inbox.getSnapshot().items).toMatchObject([{ kind: 'stale', body: { title: 'A' }, theirs: { title: '旅伴二' } }]);
  });

  it('保留之後又有衝突，併進同一筆既有的衝突：也要說又有衝突', async () => {
    const t = await conflicted();
    Object.assign(t.rows[EXPENSE]!, { title: '旅伴二', version: 5 });
    const [deletion] = await t.sync();
    await t.enqueue({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { amount: 1500, expectedVersion: 4 }, base: { ...EXP, title: '旅伴一', version: 4 } });
    Object.assign(t.rows[EXPENSE]!, { amount: 1300, version: 6 });
    expect(await t.sync()).toHaveLength(2);
    expect(await t.inbox.resolve(deletion!, 'theirs')).toBe('conflictedAgain');
    expect(t.inbox.getSnapshot().items).toMatchObject([{ kind: 'stale', body: { title: 'A', amount: 1500 } }]);
  });
});

describe('同一筆支出另有還沒處理的修改', () => {
  const EXP = { id: 'e1', title: '晚餐', note: '備註', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
  const both = [{ memberId: 'a' }, { memberId: 'b' }];
  const patch = (body: Fields, version: number, seen: Fields = {}): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: EXPENSE, body: { ...body, expectedVersion: version }, base: { ...EXP, ...seen, version } });
  const remove = (version: number, seen: Fields = {}): NewQueuedOp => ({ type: 'expense.delete', method: 'DELETE', path: `${EXPENSE}?expectedVersion=${version}`, base: { ...EXP, ...seen, version } });
  const open = () => setup({ [EXPENSE]: { ...EXP, version: 3 } });
  const partner = (t: Awaited<ReturnType<typeof setup>>, fields: Fields) => Object.assign(t.rows[EXPENSE]!, fields, { version: t.rows[EXPENSE]!.version + 1 });
  const gone = [{ memberId: 'gone' }];

  it('金額衝突選「你的」：被拒絕的分攤修改還在', async () => {
    const t = await open();
    t.refuse((method, _path, body) => { if (method === 'PATCH' && JSON.stringify(body).includes('gone')) throw t.fail(400, 'DATA_VALIDATION'); });
    await t.enqueue(patch({ splits: gone }, 3));
    await t.sync();
    await t.enqueue(patch({ amount: 1100 }, 3));
    partner(t, { amount: 1300, splits: both });
    const stale = (await t.sync()).find((c) => c.kind === 'stale')!;
    await t.inbox.resolve(stale, 'mine');
    expect(t.rows[EXPENSE]).toMatchObject({ amount: 1100, splits: EXP.splits });
    expect(t.inbox.getSnapshot().items).toMatchObject([{ kind: 'rejected', body: { splits: gone } }]);
  });

  it('金額衝突選「你的」：刪除衝突帶著的分攤修改還在', async () => {
    const t = await open();
    await t.enqueue(patch({ splits: gone }, 3), remove(3, { splits: gone }));
    partner(t, { splits: both });
    await t.sync();
    await t.enqueue(patch({ amount: 1100 }, 3));
    const stale = (await t.sync()).find((c) => c.kind === 'stale')!;
    await t.inbox.resolve(stale, 'mine');
    expect(t.rows[EXPENSE]).toMatchObject({ amount: 1100 });
    expect(t.inbox.getSnapshot().items).toMatchObject([{ kind: 'deleteStale', undone: { body: { splits: gone } } }]);
  });

  it.each([['有衝突', null], ['不被接受', 400]])('修改%s、後面跟著刪除，帳本已讀到旅伴的版本但畫面還是我的內容：先問', async (_what, status) => {
    const t = await open();
    if (status) t.refuse((method) => { if (method === 'PATCH') throw t.fail(status, 'DATA_VALIDATION'); });
    await t.enqueue(patch({ note: '我' }, 3));
    partner(t, { note: '旅伴' });
    await t.enqueue(remove(4, { note: '我' }));
    expect((await t.sync()).find((c) => c.kind === 'deleteStale')).toMatchObject({ theirs: { note: '旅伴' } });
    expect(t.rows[EXPENSE]).toMatchObject({ note: '旅伴' });
  });

  it('修改有衝突、後面跟著刪除：旅伴改的別的欄位已經在畫面上看過，只有衝突的那欄沒看過才問', async () => {
    const t = await open();
    await t.enqueue(patch({ note: '我' }, 3));
    partner(t, { title: '旅伴', note: '旅伴' });
    await t.enqueue(remove(4, { title: '旅伴', note: '我' }));
    t.refuse((method) => { if (method === 'DELETE' && t.rows[EXPENSE]!.version === 4) partner(t, { note: '備註' }); });
    expect(await t.sync()).toEqual([]);
    expect(t.rows[EXPENSE]).toBeNull();
  });

  it.each([['刪除跟在修改後面', true], ['先有衝突才刪除', false]])('刪除待處理時再改，旅伴曾改成和我一樣又改回原值：先問（%s）', async (_what, together) => {
    const t = await open();
    if (together) {
      await t.enqueue(patch({ note: '我' }, 3), remove(3, { note: '我' }));
      partner(t, { note: '旅伴' });
      await t.sync();
    } else {
      await t.enqueue(patch({ note: '我' }, 3));
      partner(t, { note: '旅伴' });
      await t.sync();
      await t.enqueue(remove(4, { note: '旅伴' }));
      partner(t, { title: '旅伴' });
      await t.sync();
    }
    partner(t, { note: '我' });
    const seen = { ...t.rows[EXPENSE]! };
    await t.enqueue(patch({ note: '我又改' }, seen.version, seen));
    partner(t, { note: '備註' });
    const deletion = () => t.inbox.getSnapshot().items.find((c) => c.kind === 'deleteStale')!;
    await t.inbox.resolve(deletion(), 'mine');
    await t.inbox.resolve(deletion(), 'theirs');
    expect(t.rows[EXPENSE]).toMatchObject({ note: '備註' });
    expect(t.inbox.getSnapshot().items).toMatchObject([{ kind: 'stale', fields: ['note'], body: { note: '我又改' } }]);
  });

  it('先改金額，重新整理看到旅伴換了幣別才改分攤：金額是照舊幣別輸入的，要問', async () => {
    const t = await open();
    await t.enqueue(patch({ amount: 1100 }, 3));
    partner(t, { currency: 'TWD' });
    await t.enqueue(patch({ splits: both }, 4, { currency: 'TWD', amount: 1100 }));
    expect(await t.sync()).toMatchObject([{ kind: 'stale', body: { amount: 1100, splits: both }, fields: expect.arrayContaining(['amount', 'currency']) }]);
    expect(t.rows[EXPENSE]).toMatchObject({ amount: 1000, currency: 'TWD', splits: EXP.splits });
  });

  it('被拒絕時旅伴的內容剛好和我一樣，看過那一版再改、旅伴又改回原值：這一欄也要問', async () => {
    const t = await open();
    await t.enqueue(patch({ title: 'A', note: '我' }, 3));
    partner(t, { title: '旅伴', note: '我' });
    expect(await t.sync()).toMatchObject([{ fields: ['title'] }]);
    await t.enqueue(patch({ note: '我又改' }, 4, { title: '旅伴', note: '我' }));
    partner(t, { note: '備註' });
    expect(await t.sync()).toMatchObject([{ body: { title: 'A', note: '我又改' }, fields: expect.arrayContaining(['title', 'note']) }]);
  });

  it('仍要刪除時旅伴又改過：刪除帶著的修改和另一筆衝突的修改都還在', async () => {
    const t = await open();
    await t.enqueue(patch({ note: '我' }, 3), remove(3, { note: '我' }));
    partner(t, { note: '旅伴' });
    await t.sync();
    await t.enqueue(patch({ title: 'A' }, 3));
    partner(t, { title: '旅伴' });
    const deletion = (await t.sync()).find((c) => c.kind === 'deleteStale')!;
    partner(t, { amount: 1300 });
    await t.inbox.resolve(deletion, 'mine');
    expect(t.inbox.getSnapshot().items).toMatchObject([{ kind: 'deleteStale', undone: { body: { title: 'A', note: '我' } } }]);
  });

  it('整批套用時同一筆又有衝突：同一筆的其他選擇先不套用', async () => {
    const t = await open();
    t.refuse((method, _path, body) => { if (method === 'PATCH' && JSON.stringify(body).includes('gone')) throw t.fail(400, 'DATA_VALIDATION'); });
    await t.enqueue(patch({ note: '我', title: 'A' }, 3), remove(3, { note: '我', title: 'A' }));
    partner(t, { note: '旅伴' });
    await t.sync();
    await t.enqueue(patch({ amount: 1100 }, 3));
    partner(t, { amount: 1300 });
    const items = await t.sync();
    const [deletion, stale] = ['deleteStale', 'stale'].map((kind) => items.find((c) => c.kind === kind)!);
    partner(t, { amount: 1400 });
    expect(await t.inbox.resolveAll([{ seen: stale!, choice: 'mine' }, { seen: deletion!, choice: 'mine' }])).toEqual({ allApplied: false });
    expect(t.rows[EXPENSE]).toMatchObject({ amount: 1400, note: '旅伴' });
    expect(t.inbox.getSnapshot().items).toHaveLength(2);
  });
});

describe('衝突紀錄與畫面、佇列一致', () => {
  it('合起來沒有衝突、重送時斷線：清單馬上更新，修改留在佇列', async () => {
    const t = await setup(stop({ description: 'C' }));
    await t.enqueue(edit({ description: 'A', start_time: '08:00' }));
    await t.sync();
    await t.enqueue(edit({ description: '原本' }, { description: 'A', startTime: '08:00' }));
    let patches = 0;
    t.refuse((method) => { if (method === 'PATCH' && ++patches === 2) throw t.fail(0, 'NET_OFFLINE'); });
    await t.queue.flush();
    await vi.waitFor(() => expect(t.inbox.getSnapshot().items).toEqual([]));
    expect(t.queue.getSnapshot().pending).toBe(1);
    t.refuse(null);
    await t.sync();
    expect(t.rows[STOP]).toMatchObject({ startTime: '08:00', description: 'C' });
  });

  it.each([['conflict', 'B'], ['requeue', '原本']])('處理到一半關掉分頁（%s）：下次結果相同', async (_kind, last) => {
    for (let crashAt = 1; crashAt <= 6; crashAt++) {
      const t = await setup(stop({ description: 'C' }));
      await t.enqueue(edit({ description: 'A', start_time: '08:00' }), edit({ description: 'M' }, { description: 'A', startTime: '08:00' }), edit({ description: last }, { description: 'M', startTime: '08:00' }));
      let writes = 0;
      let armed = true;
      const crashing = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => async (...args: A) => {
        if (armed && ++writes >= crashAt) throw new Error('關掉分頁');
        return fn(...args);
      };
      for (const store of [t.conflicts, t.store] as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>[]) {
        for (const name of ['add', 'append', 'replace', 'remove', 'apply']) if (store[name]) store[name] = crashing(store[name]!);
      }
      await t.queue.flush().catch(() => undefined);
      armed = false;
      const items = await t.sync();
      expect(t.queue.getSnapshot().pending).toBe(0);
      if (last === 'B') expect(items).toMatchObject([{ fields: ['description'], body: { description: 'B', start_time: '08:00' } }]);
      else {
        expect(items).toEqual([]);
        expect(t.rows[STOP]).toMatchObject({ startTime: '08:00', description: 'C' });
      }
    }
  });
});
