import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createConflictInbox, type ConflictChoice } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore, type ConflictRecord } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore, type NewQueuedOp } from '../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../src/types/api';

const PATH = '/api/trips/t1/expenses/e1';
const FIELDS = ['title', 'category', 'note'];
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

  let row: Row | null = { id: 'e1', title: 'title0', category: 'category0', note: 'note0', version: 1 };
  let online = true;
  let dropAfter = Infinity;
  let refusePatch = false;
  let refuseDelete = false;
  let deleted = false;

  const typed = new Map<string, { order: number; seen: Set<unknown> }>();
  const latest: Record<string, string> = {};
  const landed = new Set<unknown>();
  const givenUp = new Set<unknown>();
  const overwritable = new Set<unknown>();
  let clock = 1_800_000_000_000;
  let order = 0;

  const send: OfflineSend = async (method, url, body) => {
    if (!online || dropAfter-- <= 0) throw fail(0, 'NET_OFFLINE');
    if (!row) {
      if (method === 'DELETE') deleted = true;
      throw fail(404, 'DATA_NOT_FOUND');
    }
    if (method === 'GET') return { ...row };
    if (method === 'DELETE') {
      if (refuseDelete) throw fail(409, 'DATA_CONFLICT', { reason: 'EXPENSE_MEMBER_IN_USE' });
      if (Number(new URLSearchParams(url.split('?')[1]).get('expectedVersion')) !== row.version) throw fail(409, 'STALE_ENTRY', { current: { ...row } });
      show('  雲端：刪除');
      row = null;
      deleted = true;
      return {};
    }
    const { expectedVersion, ...fields } = body as Row & { expectedVersion: number };
    if (expectedVersion !== row.version) throw fail(409, 'STALE_ENTRY', { current: { ...row } });
    if (refusePatch) throw fail(400, 'DATA_VALIDATION');
    show('  雲端：存入', fields);
    for (const [f, value] of Object.entries(fields)) {
      const now = row[f];
      const mine = typed.get(value as string);
      const before = typed.get(now as string);
      if (now === value || !mine) continue;
      if (before ? before.order > mine.order : now !== `${f}0` && !mine.seen.has(now) && !overwritable.has(now)) problems.push(`${String(value)} 蓋掉 ${String(now)}`);
      landed.add(value);
    }
    row = { ...row, ...fields, version: row.version + 1 };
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

  let cached: Row | null = { ...row };
  const view = async (): Promise<Row | null> => {
    let seen = cached && { ...cached };
    for (const op of await queue.listPending()) seen = op.method === 'DELETE' ? null : seen && { ...seen, ...(op.body as Fields), version: seen.version };
    return seen;
  };
  const reload = () => { cached = row && { ...row }; };

  const type = (seen: Row, picked = FIELDS.filter(() => chance(0.5))): Fields => {
    order += 1;
    return Object.fromEntries((picked.length ? picked : [oneOf(FIELDS)]).map((f) => {
      const value = `${f}-我${order}`;
      typed.set(value, { order, seen: new Set([seen[f], ...(typed.get(seen[f] as string)?.seen ?? [])]) });
      latest[f] = value;
      return [f, value];
    }));
  };
  const patch = (seen: Row, fields: Fields): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { ...fields, expectedVersion: seen.version }, base: seen });

  const keptValues = async () => JSON.stringify([await queue.listPending(), await conflicts.list('u1')].flat().map((x) => [x.body, x.undone?.body]));
  const choiceFor = (item: ConflictRecord): ConflictChoice => (item.kind === 'rejected' ? 'discard' : oneOf(['mine', 'theirs'] as const));
  const resolve = async (item: ConflictRecord, choice: ConflictChoice) => {
    const shown = (item.body ?? {}) as Fields;
    const gaveUp = Object.entries(shown).filter(([f]) => choice === 'discard' || (choice === 'theirs' && item.fields.includes(f))).map(([, value]) => value);
    const mayOverwrite = choice === 'mine' ? (item.kind === 'deleteStale' ? FIELDS : item.fields).map((f) => item.theirs?.[f]) : [];
    const added = mayOverwrite.filter((value) => !overwritable.has(value));
    for (const value of added) overwritable.add(value);
    const outcome = await inbox.resolve(item, choice);
    show('  結果', outcome);
    if (outcome === 'changed') {
      for (const value of added) overwritable.delete(value);
      return;
    }
    for (const value of gaveUp) givenUp.add(value);
    if (choice !== 'mine') return;
    if (item.kind === 'deleteStale' && !deleted) {
      const left = [await queue.listPending(), await conflicts.list('u1')].flat();
      if (!left.some((x) => x.method === 'DELETE')) problems.push('選了「仍要刪除」但沒有生效');
    }
    const waiting = await keptValues();
    for (const f of item.fields) {
      const value = shown[f];
      if (landed.has(value) || deleted || latest[f] !== value || waiting.includes(`"${String(value)}"`)) continue;
      problems.push(`選了「你的」但 ${String(value)} 沒有生效`);
    }
  };

  const actions: Record<string, () => Promise<unknown>> = {
    async 離線修改() {
      const seen = await view();
      if (!seen) return;
      const fields = type(seen);
      show('離線修改', fields);
      await queue.enqueue(patch(seen, fields));
    },
    async 直接存檔() {
      const seen = await view();
      if (!seen || !row || queue.getSnapshot().pending > 0 || seen.version !== row.version) return;
      const op = await queue.stamp(patch(seen, type(seen)));
      show('直接存檔', op.body);
      await send('PATCH', PATH, op.body);
      await queue.markSaved(op);
      reload();
    },
    async 旅伴修改() {
      if (!row) return;
      const f = oneOf(FIELDS);
      order += 1;
      row = { ...row, [f]: `${f}-旅伴${order}`, version: row.version + 1 };
      show('旅伴修改', row[f]);
    },
    async 旅伴刪除() {
      if (!chance(0.15)) return;
      show('旅伴刪除');
      row = null;
    },
    async 離線刪除() {
      const seen = await view();
      if (!seen || !chance(0.5)) return;
      show('離線刪除');
      await queue.enqueue({ type: 'expense.delete', method: 'DELETE', path: `${PATH}?expectedVersion=${seen.version}`, base: seen });
    },
    async 同步() {
      refusePatch = chance(0.2);
      refuseDelete = chance(0.3);
      dropAfter = chance(0.25) ? Math.floor(random() * 4) : Infinity;
      show('同步', { refusePatch, refuseDelete, dropAfter });
      await queue.flush();
      refusePatch = false;
      refuseDelete = false;
      dropAfter = Infinity;
      if (chance(0.7)) reload();
    },
    async 選擇() {
      const items = await conflicts.list('u1');
      if (items.length === 0) return;
      const item = oneOf(items);
      const choice = choiceFor(item);
      online = chance(0.7);
      show('選擇', { id: item.id, kind: item.kind, body: item.body, choice, online });
      await resolve(item, choice);
      online = true;
      if (chance(0.7)) reload();
    },
    async 看完清單再整批套用() {
      const picks = (await conflicts.list('u1')).filter(() => chance(0.8)).map((item) => ({ item, choice: choiceFor(item) }));
      if (picks.length === 0) return;
      show('看完清單再整批套用', picks.map(({ item, choice }) => ({ id: item.id, kind: item.kind, body: item.body, theirs: item.theirs, fields: item.fields, choice })));
      if (chance(0.3)) await actions['旅伴修改']!();
      if (chance(0.3)) await actions[oneOf(['離線修改', '同步'])]!();
      online = chance(0.8);
      for (const { item, choice } of picks) await resolve(item, choice);
      online = true;
      if (chance(0.7)) reload();
    },
    async 修正後存檔() {
      const item = (await conflicts.list('u1')).find((c) => c.method === 'PATCH');
      if (!item) return;
      show('打開修正', { id: item.id, body: item.body });
      if (chance(0.5)) await actions['離線修改']!();
      if (chance(0.5)) await actions['同步']!();
      const seen = await view();
      if (!seen) return;
      const fields = type(seen, FIELDS.filter((f) => f in (item.body as Fields)));
      show('修正後存檔', fields);
      await queue.enqueue(patch(seen, fields));
      await inbox.resolve(item, 'fixed');
      if (chance(0.7)) reload();
    },
    async 重開分頁() {
      clock -= Math.floor(random() * 3) * 3600_000;
      show('重開分頁', new Date(clock).toISOString());
      ({ queue, inbox } = await openTab());
    },
  };

  for (let step = 0; step < 24 && problems.length === 0; step++) {
    deleted = false;
    vi.setSystemTime(clock += Math.floor(random() * 3));
    await actions[oneOf(Object.keys(actions))]!();
    if (deleted) for (const value of typed.keys()) givenUp.add(value);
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
