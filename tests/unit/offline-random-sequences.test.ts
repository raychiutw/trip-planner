import { expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createConflictInbox } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore, type NewQueuedOp } from '../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../src/types/api';

const PATH = '/api/trips/t1/expenses/e1';
const FIELDS = ['title', 'category', 'note'];
const SEQUENCES = Number(process.env.OFFLINE_SEQUENCES ?? 400);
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
  const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS, conflicts });
  const inbox = createConflictInbox({ store: conflicts, queue });
  await queue.setAccount('u1');

  let cached: Row | null = { ...row };
  const view = async (): Promise<Row | null> => {
    let seen = cached && { ...cached };
    for (const op of await queue.listPending()) seen = op.method === 'DELETE' ? null : seen && { ...seen, ...(op.body as Fields), version: seen.version };
    return seen;
  };
  const reload = () => { cached = row && { ...row }; };

  const type = (seen: Row): Fields => {
    const picked = FIELDS.filter(() => chance(0.5));
    order += 1;
    return Object.fromEntries((picked.length ? picked : [oneOf(FIELDS)]).map((f) => {
      const value = `${f}-我${order}`;
      typed.set(value, { order, seen: new Set([seen[f], ...(typed.get(seen[f] as string)?.seen ?? [])]) });
      latest[f] = value;
      return [f, value];
    }));
  };
  const patch = (seen: Row, fields: Fields): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { ...fields, expectedVersion: seen.version }, base: seen });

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
      const op = queue.stamp(patch(seen, type(seen)));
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
      const choice = item.kind === 'rejected' ? 'discard' as const : oneOf(['mine', 'theirs'] as const);
      online = chance(0.7);
      show('選擇', { id: item.id, kind: item.kind, body: item.body, choice, online });
      if (choice === 'mine') for (const f of FIELDS) overwritable.add(item.theirs?.[f]);
      else for (const [f, value] of Object.entries((item.body ?? {}) as Fields)) if (choice === 'discard' || item.fields.includes(f)) givenUp.add(value);
      await inbox.resolve(item.id, choice);
      online = true;
      if (chance(0.7)) reload();
    },
  };

  for (let step = 0; step < 24 && problems.length === 0; step++) {
    deleted = false;
    await actions[oneOf(Object.keys(actions))]!();
    if (deleted) for (const value of typed.keys()) givenUp.add(value);
    const kept = JSON.stringify([await queue.listPending(), await conflicts.list('u1')].flat().map((x) => [x.body, x.undone?.body]));
    for (const value of Object.values(latest)) {
      if (!landed.has(value) && !givenUp.has(value) && !kept.includes(`"${value}"`)) problems.push(`找不到 ${value}`);
    }
  }
  return { log, problems };
}

it('離線修改、旅伴修改、刪除、拒絕、同步與選擇任意交錯：最後輸入的值不會消失，也不會蓋掉沒看過的旅伴內容', async () => {
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEQUENCES; seed++) {
    const { log, problems } = await runSequence(seed);
    expect(problems, `種子 ${seed}\n${log.join('\n')}`).toEqual([]);
  }
});
