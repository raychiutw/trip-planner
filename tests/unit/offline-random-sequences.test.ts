import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createConflictInbox, type ConflictChoice, type ConflictPick } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore, type ConflictRecord } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore, type NewQueuedOp } from '../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../src/types/api';

const PATH = '/api/trips/t1/expenses/e1';
const MONEY = ['amount', 'splits'];
const FIELDS = ['title', 'note', ...MONEY];
const SEQUENCES = Number(process.env.OFFLINE_SEQUENCES ?? 1500);
const FIRST_SEED = Number(process.env.OFFLINE_SEED ?? 1);

type Fields = Record<string, unknown>;
type Row = Fields & { version: number };

function randomFrom(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function runSequence(seed: number) {
  const random = randomFrom(seed);
  const chance = (p: number) => random() < p;
  const oneOf = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const log: string[] = [];
  const problems: string[] = [];
  const show = (what: string, value?: unknown) => log.push(value === undefined ? what : `${what} ${JSON.stringify(value)}`);
  const fail = (status: number, code: string, extra = {}) => new ApiError(code as ErrorCodeType, status, undefined, { error: { code, ...extra } });

  const startsOffline = chance(0.25);
  let row: Row | null = startsOffline ? null : { id: 'e1', ...Object.fromEntries(FIELDS.map((f) => [f, `${f}0`])), version: 1 };
  let online = true;
  let dropAfter = Infinity;
  let refusePut = false;
  let refusePatch = false;
  let refuseDelete = false;
  let partnerInterrupts = 0;
  let deleted = false;

  const typed = new Map<unknown, { order: number; startedFrom: unknown; money: Fields }>();
  const latest: Record<string, string> = {};
  const landed = new Set<unknown>();
  const givenUp = new Set<unknown>();
  const declined = new Set<unknown>();
  const overwritable = new Set<unknown>();
  const chosen = new Set<unknown>();
  const shownBeforeDelete = new Set<unknown>();
  let clock = 1_800_000_000_000;
  let order = 0;

  const partnerEdits = () => {
    if (!row) return;
    const f = oneOf(FIELDS);
    order += 1;
    const value = oneOf([`${f}-旅伴${order}`, `${f}-旅伴${order}`, `${f}0`, latest[f] ?? `${f}0`]);
    if (row[f] === value) return;
    row = { ...row, [f]: value, version: row.version + 1 };
    show('旅伴修改', value);
  };

  const checkSave = (before: Row, after: Row, fields: Fields) => {
    for (const [f, value] of Object.entries(fields)) {
      const now = before[f];
      if (now === value) continue;
      const mine = typed.get(value);
      if (declined.has(value)) problems.push(`選了「對方的」卻存入 ${String(value)}`);
      if (overwritable.has(now)) continue;
      const mineBefore = typed.get(now);
      if (mine && mineBefore && landed.has(now) ? mineBefore.order > mine.order : !mine || now !== mine.startedFrom) problems.push(`${String(value)} 蓋掉 ${String(now)}`);
    }
    for (const [f, value] of Object.entries(fields)) {
      const mine = typed.get(value);
      if (!mine || !MONEY.includes(f)) continue;
      for (const g of MONEY) {
        if (!typed.has(after[g]) && !chosen.has(after[g]) && after[g] !== mine.money[g]) problems.push(`${String(value)} 配上沒看過的 ${String(after[g])}`);
      }
    }
  };

  const stale = () => {
    for (const value of Object.values(row!)) if (typed.has(value)) landed.add(value);
    return fail(409, 'STALE_ENTRY', { current: { ...row } });
  };

  const unversioned = (method: string) => {
    problems.push(`${method} 沒有帶版本`);
    return fail(400, 'DATA_VALIDATION');
  };

  const send: OfflineSend = async (method, url, body) => {
    if (!online || dropAfter-- <= 0) throw fail(0, 'NET_OFFLINE');
    if (partnerInterrupts > 0 && chance(0.5)) {
      partnerInterrupts -= 1;
      partnerEdits();
    }
    if (method === 'PUT') {
      if (refusePut) throw fail(400, 'DATA_VALIDATION', { reason: 'CURRENCY_NOT_ALLOWED' });
      row = { id: 'e1', ...(body as Fields), version: 1 };
      show('  雲端：新增', body);
      for (const value of Object.values(body as Fields)) landed.add(value);
      return { ...row };
    }
    if (!row) {
      if (method === 'DELETE') deleted = true;
      throw fail(404, 'DATA_NOT_FOUND');
    }
    if (method === 'GET') return { ...row };
    if (method === 'DELETE') {
      if (refuseDelete) throw fail(409, 'DATA_CONFLICT', { reason: 'EXPENSE_MEMBER_IN_USE' });
      const seen = new URLSearchParams(url.split('?')[1]).get('expectedVersion');
      if (seen === null) throw unversioned(method);
      if (Number(seen) !== row.version) throw stale();
      show('  雲端：刪除');
      for (const f of FIELDS) if (!shownBeforeDelete.has(row[f]) && !typed.has(row[f])) problems.push(`刪掉沒看過的 ${String(row[f])}`);
      row = null;
      deleted = true;
      return {};
    }
    const { expectedVersion, ...fields } = body as Row & { expectedVersion: number };
    if (expectedVersion === undefined) throw unversioned(method);
    if (expectedVersion !== row.version) throw stale();
    if (refusePatch) throw fail(400, 'DATA_VALIDATION');
    show('  雲端：存入', fields);
    const before = row;
    row = { ...row, ...fields, version: row.version + 1 };
    checkSave(before, row, fields);
    for (const value of Object.values(fields)) if (typed.has(value)) landed.add(value);
    return { ...row };
  };

  const conflicts = createMemoryConflictStore();
  const store = createMemoryQueueStore();
  const openTab = async () => {
    const queue = createOfflineQueue({ send, store, ops: EXPENSE_OFFLINE_OPS, conflicts });
    await queue.setAccount('u1');
    return { queue, inbox: createConflictInbox({ store: conflicts, queue }) };
  };
  let { queue, inbox } = await openTab();

  let cached: Row | null = row && { ...row };
  const view = async (): Promise<{ seen: Row; pending: Set<string> } | null> => {
    let seen = cached && { ...cached };
    const pending = new Set<string>();
    for (const op of await queue.listPending()) {
      const { expectedVersion: _v, ...fields } = (op.body ?? {}) as Fields;
      if (op.method === 'DELETE') seen = null;
      else if (op.method === 'PUT') seen = { id: 'e1', ...fields, version: 0 };
      else seen = seen && { ...seen, ...fields, version: seen.version };
      for (const f of Object.keys(fields)) pending.add(f);
    }
    return seen && { seen, pending };
  };
  const reload = () => { cached = row && { ...row }; };

  const type = ({ seen, pending }: { seen: Fields; pending: Set<string> }, picked = FIELDS.filter(() => chance(0.4))): Fields => {
    for (const f of FIELDS) shownBeforeDelete.add(seen[f]);
    order += 1;
    const root = (f: string) => (pending.has(f) && typed.has(seen[f]) ? typed.get(seen[f])!.startedFrom : seen[f]);
    const money = Object.fromEntries(MONEY.map((f) => [f, root(f)]));
    return Object.fromEntries((picked.length ? picked : [oneOf(FIELDS)]).map((f) => {
      const value = `${f}-我${order}`;
      typed.set(value, { order, startedFrom: root(f), money });
      latest[f] = value;
      return [f, value];
    }));
  };
  const patch = (seen: Row, fields: Fields): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { ...fields, expectedVersion: seen.version }, base: seen });
  const create = async () => {
    const fields = type({ seen: {}, pending: new Set() }, FIELDS);
    show('離線新增', fields);
    await queue.enqueue({ type: 'expense.put', method: 'PUT', path: PATH, body: fields });
  };

  const keptValues = async () => JSON.stringify([await queue.listPending(), await conflicts.list('u1')].flat().map((x) => [x.body, x.undone?.body]));
  const choiceFor = (item: ConflictRecord): ConflictChoice => (item.kind === 'rejected' ? 'discard' : oneOf(['mine', 'theirs'] as const));
  const resolve = async (picks: ConflictPick[]) => {
    const alone = picks.length === 1 && (await queue.listPending()).length === 0 && (await conflicts.list('u1')).length === 1;
    for (const { seen, choice } of picks) {
      const shown = (seen.body ?? {}) as Fields;
      const mayOverwrite = choice === 'mine' ? (seen.kind === 'deleteStale' ? FIELDS : seen.fields) : [];
      for (const f of mayOverwrite) overwritable.add(seen.theirs?.[f]);
      if (choice === 'mine') {
        for (const f of seen.fields) {
          const value = f in shown ? shown[f] : seen.base?.[f];
          chosen.add(value);
          declined.delete(value);
        }
      }
      for (const f of seen.kind === 'deleteStale' ? FIELDS : seen.fields) shownBeforeDelete.add(seen.theirs?.[f]);
      if (choice === 'theirs') for (const f of seen.fields) declined.add(shown[f]);
    }
    const { allApplied } = await inbox.resolveAll(picks);
    show('  結果', { allApplied });
    const left = await conflicts.list('u1');
    const pending = await queue.listPending();
    const waiting = await keptValues();
    for (const { seen, choice } of picks) {
      const shown = (seen.body ?? {}) as Fields;
      const refused = left.some((c) => c.id === seen.id);
      if (refused) {
        for (const value of Object.values(shown)) declined.delete(value);
        if (allApplied) problems.push('沒有套用卻沒說明');
        continue;
      }
      if (choice !== 'mine') {
        for (const [f, value] of Object.entries(shown)) if (choice === 'discard' || seen.fields.includes(f)) givenUp.add(value);
        continue;
      }
      if (deleted || !allApplied) continue;
      if (seen.kind === 'deleteStale' && ![...pending, ...left].some((x) => x.method === 'DELETE')) problems.push('選了「仍要刪除」但沒有生效');
      for (const f of seen.fields) {
        const value = shown[f];
        if (f in shown && typed.has(value) && !landed.has(value) && latest[f] === value && !waiting.includes(`"${String(value)}"`) && row?.[f] !== value) problems.push(`選了「你的」但 ${String(value)} 沒有生效`);
        if (alone && row && pending.length === 0 && left.length === 0 && row[f] !== (f in shown ? value : seen.base?.[f])) problems.push(`選了「你的」但 ${f} 是 ${String(row[f])}`);
      }
    }
  };

  const actions: Record<string, () => Promise<unknown>> = {
    async 離線修改() {
      const now = await view();
      if (!now) return;
      const fields = type(now);
      show('離線修改', fields);
      await queue.enqueue(patch(now.seen, fields));
    },
    async 直接存檔() {
      const now = await view();
      if (!now || !row || queue.getSnapshot().pending > 0 || now.seen.version !== row.version) return;
      const op = await queue.stamp(patch(now.seen, type(now)));
      show('直接存檔', op.body);
      await send('PATCH', PATH, op.body);
      await queue.markSaved(op);
      reload();
    },
    async 旅伴修改() { partnerEdits(); },
    async 旅伴刪除() {
      if (!chance(0.15)) return;
      show('旅伴刪除');
      row = null;
    },
    async 離線刪除() {
      const now = await view();
      if (!now || !chance(0.5)) return;
      show('離線刪除');
      for (const f of FIELDS) shownBeforeDelete.add(now.seen[f]);
      await queue.enqueue({ type: 'expense.delete', method: 'DELETE', path: `${PATH}?expectedVersion=${now.seen.version}`, base: now.seen });
    },
    async 同步() {
      refusePut = chance(0.5);
      refusePatch = chance(0.2);
      refuseDelete = chance(0.3);
      partnerInterrupts = chance(0.4) ? 1 + Math.floor(random() * 3) : 0;
      dropAfter = chance(0.25) ? Math.floor(random() * 4) : Infinity;
      show('同步', { refusePut, refusePatch, refuseDelete, partnerInterrupts, dropAfter });
      await queue.flush();
      refusePut = false;
      refusePatch = false;
      refuseDelete = false;
      partnerInterrupts = 0;
      dropAfter = Infinity;
      if (chance(0.7)) reload();
    },
    async 選擇() {
      const items = await conflicts.list('u1');
      if (items.length === 0) return;
      const seen = oneOf(items);
      const choice = choiceFor(seen);
      online = chance(0.7);
      show('選擇', { ...seen, choice, online });
      await resolve([{ seen, choice }]);
      online = true;
      if (chance(0.7)) reload();
    },
    async 看完清單再整批套用() {
      const picks = (await conflicts.list('u1')).filter(() => chance(0.8)).map((seen) => ({ seen, choice: choiceFor(seen) }));
      if (picks.length === 0) return;
      show('看完清單再整批套用', picks.map(({ seen, choice }) => ({ ...seen, choice })));
      if (chance(0.4)) partnerEdits();
      if (chance(0.3)) await actions[oneOf(['離線修改', '同步'])]!();
      online = chance(0.8);
      await resolve(picks);
      online = true;
      if (chance(0.7)) reload();
    },
    async 修正後存檔() {
      const item = (await conflicts.list('u1')).find((c) => c.method !== 'DELETE');
      if (!item) return;
      show('打開修正', { id: item.id, body: item.body });
      if (chance(0.5)) await actions['離線修改']!();
      if (chance(0.5)) await actions['同步']!();
      if (item.method === 'PUT') await create();
      else {
        const now = await view();
        if (!now) return;
        const fields = type(now, FIELDS.filter((f) => f in (item.body as Fields)));
        show('修正後存檔', fields);
        await queue.enqueue(patch(now.seen, fields));
      }
      await inbox.resolve(item, 'fixed');
      if (chance(0.7)) reload();
    },
    async 重開分頁() {
      clock -= Math.floor(random() * 3) * 3600_000;
      show('重開分頁', new Date(clock).toISOString());
      ({ queue, inbox } = await openTab());
    },
  };

  vi.setSystemTime(clock);
  if (startsOffline) await create();
  for (let step = 0; step < 24 && problems.length === 0; step++) {
    deleted = false;
    vi.setSystemTime(clock += Math.floor(random() * 3));
    await actions[oneOf(Object.keys(actions))]!();
    if (deleted) for (const value of typed.keys()) givenUp.add(value);
    const records = await conflicts.list('u1');
    if (records.some((c) => c.kind === 'stale' && c.fields.length === 0)) problems.push('留下沒有內容的衝突');
    if (records.filter((c) => c.kind === 'rejected' && c.errorCode === 'DATA_NOT_FOUND').length > 0 && records.some((c) => c.method === 'PUT')) problems.push('新增被拒絕後，之後的修改變成另一筆');
    const kept = await keptValues();
    for (const value of Object.values(latest)) {
      if (!landed.has(value) && !givenUp.has(value) && !kept.includes(`"${value}"`)) problems.push(`找不到 ${value}`);
    }
  }
  return { log, problems };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); });

it('離線修改、旅伴修改、刪除、拒絕、同步、選擇與重開分頁任意交錯：最後輸入的值不會消失，也不會蓋掉沒看過的旅伴內容', async () => {
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEQUENCES; seed++) {
    const { log, problems } = await runSequence(seed);
    expect(problems, `種子 ${seed}\n${log.join('\n')}`).toEqual([]);
  }
});
