import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateEntry } from '../../src/lib/entryMutations';
import { createMemoryLedgerStore } from '../../src/lib/expense/ledgerStore';
import { createLocalLedgerHub, type LedgerOp, type LocalLedger } from '../../src/lib/expense/localLedger';
import type { ExpenseLedger } from '../../src/lib/expense/types';
import { createNote, deleteNote, updateNote } from '../../src/lib/noteMutations';
import { getConflictInbox, getOfflineQueue, getReadCache, onOfflineRejected } from '../../src/lib/offline';
import { dayKey, notesKey, stopBase } from '../../src/lib/offline/tripOfflineOps';

type Row = Record<string, unknown> & { id: string | number; version: number };
type Collection = 'expenses' | 'repayments' | 'expense-members';

const COLUMNS: Record<string, string> = { start_time: 'startTime', end_time: 'endTime' };
const MONEY = { amount: 1000, currency: 'JPY' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const stale = (current?: Row) => json({ error: { code: 'STALE_ENTRY', ...(current && { current }) } }, 409);

let online: boolean;
let rows: Record<string, Row | null>;
let writes: string[];
const unversioned: string[] = [];
let intercept: ((method: string, path: string) => Response | null) | null;

function serve(method: string, path: string, query: URLSearchParams, body: Record<string, unknown> | undefined): Response {
  if (method === 'GET') {
    if (path.endsWith('/expenses')) return json(ledger());
    if (path === '/api/trips/t1/notes') return json({ lodgings: [rows['/api/trips/t1/notes/lodgings/3']].filter(Boolean) });
    if (path.endsWith('/days/1')) return json({ id: 1, dayNum: 1, timeline: [rows['/api/trips/t1/entries/5']] });
    return rows[path] ? json(rows[path]) : json({ error: { code: 'DATA_NOT_FOUND' } }, 404);
  }
  if (path.includes('recompute')) return json({});
  writes.push(`${method} ${JSON.stringify(body ?? null)}`);
  const row = rows[path];
  if (!row) return json({ error: { code: 'DATA_NOT_FOUND' } }, 404);
  const { expectedVersion = query.get('expectedVersion'), ...fields } = body ?? {};
  if (expectedVersion == null) {
    unversioned.push(`${method} ${path}`);
    if (/expense|repayments/.test(path)) return json({ error: { code: 'DATA_VALIDATION' } }, 400);
  }
  if (expectedVersion != null && Number(expectedVersion) !== row.version) return stale(/expense|repayments/.test(path) ? row : undefined);
  if (method === 'DELETE') { rows[path] = null; return json({}); }
  rows[path] = { ...row, ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [COLUMNS[k] ?? k, v])), version: row.version + 1 };
  return json(rows[path]);
}

const all = (collection: Collection) => Object.entries(rows).flatMap(([path, row]) => (row && path.includes(`/${collection}/`) ? [row] : []));
const ledger = () => ({
  tripId: 't1', settings: { tripId: 't1', homeCurrency: 'JPY', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 0, updatedAt: null },
  members: all('expense-members'), expenses: all('expenses'), repayments: all('repayments'), myMemberId: null, canWrite: true,
}) as unknown as ExpenseLedger;

const partner = (path: string, fields: Record<string, unknown>) => { rows[path] = { ...rows[path]!, ...fields, version: rows[path]!.version + 1 }; };
const conflicts = async () => { await getConflictInbox().refresh(); return getConflictInbox().getSnapshot().items; };
const sync = async () => { online = true; return getOfflineQueue().flush(); };

beforeEach(async () => {
  online = true;
  writes = [];
  intercept = null;
  rows = {
    '/api/trips/t1/expenses/e1': { id: 'e1', title: '晚餐', note: '備註', payerId: 'm1', splitMethod: 'equal', splits: [{ memberId: 'm1' }], date: null, category: null, ...MONEY, version: 3 },
    '/api/trips/t1/repayments/r1': { id: 'r1', fromId: 'm1', toId: 'm2', date: '2027-01-01', note: '備註', ...MONEY, version: 3 },
    '/api/trips/t1/expense-members/m1': { id: 'm1', name: '大雄', userId: null, defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 3 },
    '/api/trips/t1/entries/5': { id: 5, startTime: '09:00', endTime: '10:00', description: '說明', master: { poiId: 1, name: '首里城' }, version: 3 },
    '/api/trips/t1/notes/lodgings/3': { id: 3, name: '民宿', phone: '', note: '', version: 3 },
  };
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch');
    const u = new URL(url, 'http://x');
    const method = init?.method ?? 'GET';
    return intercept?.(method, u.pathname) ?? serve(method, u.pathname, u.searchParams, init?.body ? JSON.parse(String(init.body)) : undefined);
  }));
  await getOfflineQueue().setAccount('u1');
});

afterEach(async () => {
  expect(unversioned.splice(0)).toEqual([]);
  online = true;
  await getOfflineQueue().logout();
  vi.unstubAllGlobals();
});

async function openLedger() {
  const local = createLocalLedgerHub({
    store: createMemoryLedgerStore(), queue: getOfflineQueue(),
    fetchLedger: async () => { if (!online) throw new TypeError('Failed to fetch'); return structuredClone(ledger()); },
  }).open('u1', 't1');
  await local.whenIdle();
  return local;
}

const LEDGER_ROWS = [
  { what: '支出', type: 'expense', path: '/api/trips/t1/expenses/e1', id: 'e1', field: 'title', other: 'note', list: 'expenses' },
  { what: '還款', type: 'repayment', path: '/api/trips/t1/repayments/r1', id: 'r1', field: 'note', other: 'date', list: 'repayments' },
  { what: '分帳成員', type: 'expenseMember', path: '/api/trips/t1/expense-members/m1', id: 'm1', field: 'name', other: 'defaultShares', list: 'members' },
] as const;

describe.each(LEDGER_ROWS)('$what 走真正的離線路徑', ({ type, path, id, field, other, list }) => {
  const shown = (local: LocalLedger) => (local.getSnapshot().ledger![list] as unknown as Row[]).find((r) => r.id === id)!;
  const edit = (local: LocalLedger, fields: Record<string, unknown>) => local.submit({ type: `${type}.patch`, id, expectedVersion: shown(local).version, body: fields } as LedgerOp);
  const remove = (local: LocalLedger) => local.submit({ type: `${type}.delete`, id, expectedVersion: shown(local).version } as LedgerOp);

  it('離線改了之後，畫面上的版本不變', async () => {
    const local = await openLedger();
    online = false;
    await edit(local, { [field]: 'A' });
    expect(shown(local)).toMatchObject({ [field]: 'A', version: 3 });
  });

  it('沒有旅伴修改：連改兩次再刪除，直接存好，不誤報衝突', async () => {
    const local = await openLedger();
    online = false;
    await edit(local, { [field]: 'A' });
    await edit(local, { [field]: 'B' });
    await remove(local);
    await sync();
    expect(await conflicts()).toEqual([]);
    expect(rows[path]).toBeNull();
  });

  it.each([1, 2])('連改兩次，旅伴在中間改了同一欄 %i 次：先問，不蓋掉', async (times) => {
    const local = await openLedger();
    online = false;
    await edit(local, { [field]: 'A' });
    for (let i = 1; i <= times; i++) partner(path, { [field]: `旅伴${i}` });
    await edit(local, { [field]: 'B' });
    await sync();
    expect(rows[path]).toMatchObject({ [field]: `旅伴${times}` });
    expect(await conflicts()).toMatchObject([{ kind: 'stale', body: { [field]: 'B' }, theirs: { [field]: `旅伴${times}` } }]);
  });

  it.each([1, 2])('改完再刪除，旅伴在中間改了 %i 次：先問，不直接刪掉', async (times) => {
    const local = await openLedger();
    online = false;
    await edit(local, { [field]: 'A' });
    for (let i = 1; i <= times; i++) partner(path, { [other]: `旅伴${i}` });
    await remove(local);
    await sync();
    expect(rows[path]).not.toBeNull();
    expect(await conflicts()).toMatchObject([{ kind: 'deleteStale', theirs: { [other]: `旅伴${times}` } }]);
  });

  it('伺服器回 429：留在待送，之後照順序送出', async () => {
    const local = await openLedger();
    online = false;
    await edit(local, { [field]: 'A' });
    await edit(local, { [field]: 'B' });
    let refusals = 1;
    intercept = (method) => (method === 'PATCH' && refusals-- > 0 ? json({ error: { code: 'SYS_RATE_LIMIT' } }, 429) : null);
    await sync();
    expect(getOfflineQueue().getSnapshot().pending).toBe(2);
    await sync();
    expect(rows[path]).toMatchObject({ [field]: 'B' });
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });

  it.each([[429, 'SYS_RATE_LIMIT', 1, []], [400, 'DATA_VALIDATION', 0, [{ kind: 'rejected', body: { title: 'A' } }]]])('自動重送時回 %i：內容還在，佇列不卡住', async (status, code, pending, left) => {
    const local = await openLedger();
    online = false;
    await edit(local, { [field]: 'A' });
    partner(path, { [other]: '旅伴' });
    let patches = 0;
    intercept = (method) => (method === 'PATCH' && ++patches === 2 ? json({ error: { code } }, status) : null);
    await sync();
    expect(getOfflineQueue().getSnapshot().pending).toBe(pending);
    expect(await conflicts()).toMatchObject(left.map((c) => ({ ...c, body: { [field]: 'A' } })));
    await sync();
    if (pending) expect(rows[path]).toMatchObject({ [field]: 'A', [other]: '旅伴' });
  });
});

describe('停留點走真正的離線路徑', () => {
  const STOP = '/api/trips/t1/entries/5';
  const readDay = async () => {
    const day = await getReadCache().read(dayKey('t1', 1), async () => (await (await fetch('/api/trips/t1/days/1')).json()) as { timeline: Row[] });
    return day.timeline[0]!;
  };
  const change = async (start: string) => {
    const now = await readDay();
    return updateEntry('t1', 5, 1, { start_time: start, expectedVersion: now.version }, {
      queueWhenOffline: true, base: stopBase({ title: '首里城', startTime: now.startTime as string, endTime: now.endTime as string }),
    });
  };

  it('沒有旅伴修改：連改兩次直接存成最後的', async () => {
    await readDay();
    online = false;
    await change('09:10');
    await change('09:20');
    expect(await readDay()).toMatchObject({ startTime: '09:20', version: 3 });
    await sync();
    expect(rows[STOP]).toMatchObject({ startTime: '09:20' });
    expect(await conflicts()).toEqual([]);
  });

  it.each([1, 2])('連改兩次，旅伴在中間改了同一欄 %i 次：先問，不蓋掉', async (times) => {
    await readDay();
    online = false;
    await change('09:10');
    for (let i = 1; i <= times; i++) partner(STOP, { startTime: `08:0${i}` });
    await change('09:20');
    await sync();
    expect(rows[STOP]).toMatchObject({ startTime: `08:0${times}` });
    expect(await conflicts()).toMatchObject([{ kind: 'stale', body: { start_time: '09:20' }, theirs: { start_time: `08:0${times}` } }]);
  });

  it('畫面還是自己的內容配旅伴的新版本時，線上再改同一欄：先說明，看過旅伴的內容才蓋掉', async () => {
    await readDay();
    online = false;
    await change('09:10');
    partner(STOP, { startTime: '08:00' });
    online = true;
    const screen = await readDay();
    expect(screen).toMatchObject({ startTime: '09:10', version: 4 });
    await sync();
    const save = (stop: Row) => updateEntry('t1', 5, 1, { start_time: '09:20', expectedVersion: stop.version }, {
      queueWhenOffline: true, base: stopBase({ title: '首里城', startTime: stop.startTime as string, endTime: stop.endTime as string }),
    });
    expect(await save(screen)).toMatchObject({ ok: false, code: 'STALE_ENTRY' });
    expect(rows[STOP]).toMatchObject({ startTime: '08:00' });
    expect(await conflicts()).toHaveLength(1);
    expect(await save(await readDay())).toMatchObject({ ok: true });
    expect(rows[STOP]).toMatchObject({ startTime: '09:20' });
  });

  it('線上直接存檔也帶版本', async () => {
    await change('09:10');
    expect(writes).toEqual(['PATCH {"start_time":"09:10","expectedVersion":3}']);
  });
});

describe('筆記走真正的離線路徑', () => {
  const NOTE = '/api/trips/t1/notes/lodgings/3';
  const readNote = async () => {
    const notes = await getReadCache().read(notesKey('t1'), async () => (await (await fetch('/api/trips/t1/notes')).json()) as { lodgings: Row[] });
    return notes.lodgings[0] as Row & { id: number };
  };

  const change = async (fields: Record<string, string>) => updateNote('t1', 'lodgings', await readNote(), fields);
  const offlineEdit = async (fields: Record<string, string>) => {
    await readNote();
    online = false;
    await change(fields);
  };

  it.each([0, 1, 2])('連改兩次，旅伴在中間改了同一欄 %i 次：先問，兩份都留著', async (times) => {
    const refused: unknown[] = [];
    const off = onOfflineRejected(({ op }) => refused.push(op.body));
    await offlineEdit({ phone: '1' });
    for (let i = 1; i <= times; i++) partner(NOTE, { phone: `旅伴${i}` });
    expect(await readNote()).toMatchObject({ phone: '1', version: 3 });
    await change({ phone: '2' });
    await sync();
    off();
    expect(rows[NOTE]).toMatchObject({ phone: times ? `旅伴${times}` : '2' });
    expect(refused).toEqual([]);
    expect(await conflicts()).toMatchObject(times ? [{ kind: 'stale', body: { phone: '2' }, theirs: { phone: `旅伴${times}` }, fields: ['phone'] }] : []);
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });

  it('旅伴改的是不同欄位：兩邊都存', async () => {
    await offlineEdit({ phone: '1' });
    partner(NOTE, { note: '旅伴的備註' });
    await sync();
    expect(rows[NOTE]).toMatchObject({ phone: '1', note: '旅伴的備註' });
    expect(await conflicts()).toEqual([]);
  });

  it('只有順序被換過（版本變了、內容沒變）：直接存好', async () => {
    await offlineEdit({ phone: '1' });
    partner(NOTE, { sortOrder: 4 });
    await sync();
    expect(rows[NOTE]).toMatchObject({ phone: '1', sortOrder: 4 });
    expect(await conflicts()).toEqual([]);
  });

  it.each([['mine', '我的', '我的備註'], ['theirs', '旅伴', '我的備註'], ['discard', '旅伴', '']] as const)('選 %s：存成選的那一份', async (choice, phone, note) => {
    await offlineEdit({ phone: '我的', note: '我的備註' });
    partner(NOTE, { phone: '旅伴', name: '新民宿' });
    await sync();
    const [asked] = await conflicts();
    expect(asked).toMatchObject({ fields: ['phone'] });
    await getConflictInbox().resolve(asked!, choice);
    expect(rows[NOTE]).toMatchObject({ name: '新民宿', phone, note });
    expect(await conflicts()).toEqual([]);
  });

  it('選「你的」但還沒連上時，畫面只蓋上這次要送的欄位', async () => {
    await offlineEdit({ phone: '我的', note: '相同' });
    partner(NOTE, { phone: '旅伴', note: '相同' });
    await sync();
    await readNote();
    const [asked] = await conflicts();
    partner(NOTE, { note: '旅伴後來改的' });
    await readNote();
    online = false;
    await getConflictInbox().resolve(asked!, 'mine');
    expect(await readNote()).toMatchObject({ phone: '我的', note: '旅伴後來改的' });
  });

  it('旅伴刪掉了這則：內容留在同步衝突', async () => {
    await offlineEdit({ note: '打了很久的內容' });
    rows[NOTE] = null;
    await sync();
    expect(await conflicts()).toMatchObject([{ kind: 'rejected', errorCode: 'DATA_NOT_FOUND', body: { note: '打了很久的內容' } }]);
  });

  it('重讀時發現旅伴剛刪掉：一樣當成已刪除', async () => {
    await offlineEdit({ note: '打了很久的內容' });
    partner(NOTE, { note: '旅伴' });
    intercept = (method) => { if (method === 'GET') rows[NOTE] = null; return null; };
    await sync();
    expect(await conflicts()).toMatchObject([{ kind: 'rejected', errorCode: 'DATA_NOT_FOUND', body: { note: '打了很久的內容' } }]);
  });

  it('重讀時斷線：留在待送，之後再處理', async () => {
    await offlineEdit({ phone: '1' });
    partner(NOTE, { note: '旅伴' });
    intercept = (method) => { if (method === 'GET') throw new TypeError('Failed to fetch'); return null; };
    await sync();
    expect(getOfflineQueue().getSnapshot().pending).toBe(1);
    intercept = null;
    await sync();
    expect(rows[NOTE]).toMatchObject({ phone: '1', note: '旅伴' });
  });

  it('更新前就排著、沒有原始內容的修改：也先問，不丟掉', async () => {
    await getOfflineQueue().enqueue({ type: 'note.update', method: 'PATCH', path: NOTE, body: { phone: '1', expectedVersion: 3 }, entered: { phone: 1 }, args: { tripId: 't1', section: 'lodgings', rowId: 3, fields: { phone: '1' } } });
    partner(NOTE, { phone: '旅伴' });
    await sync();
    expect(rows[NOTE]).toMatchObject({ phone: '旅伴' });
    expect(await conflicts()).toMatchObject([{ kind: 'stale', body: { phone: '1' }, theirs: { phone: '旅伴' } }]);
  });

  it('有衝突待處理時，線上重新存好同一欄：衝突跟著消失', async () => {
    await offlineEdit({ phone: '1' });
    partner(NOTE, { phone: '旅伴' });
    await sync();
    expect(await conflicts()).toHaveLength(1);
    await change({ phone: '最後決定' });
    await vi.waitFor(async () => expect(await conflicts()).toEqual([]));
    expect(rows[NOTE]).toMatchObject({ phone: '最後決定' });
  });

  it('畫面還是自己的內容配旅伴的新版本時，線上再改同一欄：先說明，看過旅伴的內容才蓋掉', async () => {
    await offlineEdit({ phone: '1' });
    partner(NOTE, { phone: '旅伴' });
    online = true;
    const screen = await readNote();
    expect(screen).toMatchObject({ phone: '1', version: 4 });
    await sync();
    await expect(updateNote('t1', 'lodgings', screen, { phone: '2' })).rejects.toMatchObject({ code: 'STALE_ENTRY' });
    expect(rows[NOTE]).toMatchObject({ phone: '旅伴' });
    expect(await conflicts()).toHaveLength(1);
    await change({ phone: '2' });
    expect(rows[NOTE]).toMatchObject({ phone: '2' });
  });

  it('伺服器不接受離線新增的筆記：內容留在同步衝突', async () => {
    online = false;
    await createNote('t1', 'pretrip', { title: '護照', content: '要帶影本' });
    intercept = (method) => (method === 'POST' ? json({ error: { code: 'DATA_VALIDATION' } }, 400) : null);
    await sync();
    expect(await conflicts()).toMatchObject([{ kind: 'rejected', method: 'POST', body: { title: '護照', content: '要帶影本' } }]);
  });

  const removeNote = async () => deleteNote('t1', 'lodgings', await readNote());
  const offlineDelete = async () => {
    await readNote();
    online = false;
    await removeNote();
  };

  it('線上刪除帶版本', async () => {
    await removeNote();
    expect(rows[NOTE]).toBeNull();
  });

  it('改完再刪除，沒有旅伴修改：直接刪掉，不誤報衝突', async () => {
    await offlineEdit({ phone: '1' });
    await removeNote();
    await sync();
    expect(rows[NOTE]).toBeNull();
    expect(await conflicts()).toEqual([]);
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });

  it.each([3, 0])('從第 %i 版離線刪除，旅伴改過：先問；選刪除才刪，選保留就留著', async (version) => {
    for (const choice of ['theirs', 'mine'] as const) {
      rows[NOTE] = { id: 3, name: '民宿', phone: '', note: '', version };
      online = true;
      await offlineDelete();
      partner(NOTE, { note: '旅伴' });
      await sync();
      expect(rows[NOTE]).not.toBeNull();
      const [asked] = await conflicts();
      expect(asked).toMatchObject({ kind: 'deleteStale', theirs: { note: '旅伴' } });
      await getConflictInbox().resolve(asked!, choice);
      expect(rows[NOTE] === null).toBe(choice === 'mine');
      expect(await conflicts()).toEqual([]);
    }
  });

  it('改完再刪除，旅伴改過：先問，選保留時自己的修改仍會存', async () => {
    await offlineEdit({ phone: '1' });
    partner(NOTE, { note: '旅伴' });
    await removeNote();
    await sync();
    const [asked] = await conflicts();
    expect(asked).toMatchObject({ kind: 'deleteStale' });
    await getConflictInbox().resolve(asked!, 'theirs');
    expect(rows[NOTE]).toMatchObject({ phone: '1', note: '旅伴' });
  });

  it('選刪除之前旅伴又改了：再問一次', async () => {
    await offlineDelete();
    partner(NOTE, { note: '旅伴' });
    await sync();
    const [asked] = await conflicts();
    partner(NOTE, { note: '旅伴又改' });
    expect(await getConflictInbox().resolve(asked!, 'mine')).toBe('conflictedAgain');
    expect(rows[NOTE]).not.toBeNull();
    const [again] = await conflicts();
    expect(again).toMatchObject({ kind: 'deleteStale', theirs: { note: '旅伴又改' } });
    await getConflictInbox().resolve(again!, 'mine');
    expect(rows[NOTE]).toBeNull();
  });

  it('離線時選刪除：清單先拿掉，連線後刪除', async () => {
    await offlineDelete();
    partner(NOTE, { note: '旅伴' });
    await sync();
    expect(await readNote()).toBeDefined();
    online = false;
    await getConflictInbox().resolve((await conflicts())[0]!, 'mine');
    expect(await readNote()).toBeUndefined();
    await sync();
    expect(rows[NOTE]).toBeNull();
  });

  it('只有順序被換過：直接刪掉', async () => {
    await offlineDelete();
    partner(NOTE, { sortOrder: 4 });
    await sync();
    expect(rows[NOTE]).toBeNull();
    expect(await conflicts()).toEqual([]);
  });

  it('旅伴已經刪掉：當成刪好了', async () => {
    await offlineDelete();
    partner(NOTE, { note: '旅伴' });
    intercept = (method) => { if (method === 'GET') rows[NOTE] = null; return null; };
    await sync();
    expect(await conflicts()).toEqual([]);
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });

  it('更新前就排著、沒有版本的刪除：照舊送出，不卡住', async () => {
    online = false;
    await getOfflineQueue().enqueue({ type: 'note.delete', method: 'DELETE', path: NOTE, args: { tripId: 't1', section: 'lodgings', rowId: 3 } });
    await sync();
    unversioned.splice(0);
    expect(rows[NOTE]).toBeNull();
  });

  it('還沒看過旅伴的內容時，線上刪除先說明', async () => {
    await offlineEdit({ phone: '1' });
    partner(NOTE, { phone: '旅伴' });
    online = true;
    const screen = await readNote();
    await sync();
    await expect(deleteNote('t1', 'lodgings', screen)).rejects.toMatchObject({ code: 'STALE_ENTRY' });
    expect(rows[NOTE]).not.toBeNull();
    await removeNote();
    expect(rows[NOTE]).toBeNull();
    await vi.waitFor(async () => expect(await conflicts()).toEqual([]));
  });
});
