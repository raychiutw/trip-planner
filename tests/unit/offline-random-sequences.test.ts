import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createConflictInbox, type ConflictChoice, type ConflictPick } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore, type ConflictRecord } from '../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore, type EnteredAt, type NewQueuedOp } from '../../src/lib/offline/queueStore';
import { overlaidFields } from '../../src/lib/offline/rebase';
import type { ErrorCodeType } from '../../src/types/api';

const PATH = '/api/trips/t1/expenses/e1';
const VALUES = { title: ['T0', 'T1', 'T2'], note: ['N0', 'N1', 'N2'], amount: [1000, 1300, 1500], currency: ['JPY', 'TWD'], splitMethod: ['equal', 'exact', 'shares'], splits: ['a', 'a+b', '1/1', '1/2', '1000:1', '1000:2', '1300:1', '1300:2', '1500:1', '1500:2'] } as const;
type Field = keyof typeof VALUES;
const FIELDS = Object.keys(VALUES) as Field[];
const MONEY: readonly Field[] = ['amount', 'currency', 'splitMethod', 'splits'];
const SEQUENCES = Number(process.env.OFFLINE_SEQUENCES ?? 3000);
const FIRST_SEED = Number(process.env.OFFLINE_SEED ?? 1);

type Fields = Record<string, unknown>;
const methodOf = (splits: unknown) => (String(splits).includes(':') ? 'exact' : String(splits).includes('/') ? 'shares' : 'equal');
const fits = ({ amount, splitMethod, splits }: Fields) => {
  if (splitMethod === undefined || splits === undefined || splitMethod === 'equal') return true;
  if (splitMethod === 'shares') return methodOf(splits) !== 'equal';
  return amount === undefined || String(splits).startsWith(`${String(amount)}:`);
};
const isWhole = (row: Fields) => fits(row) && row.splitMethod === methodOf(row.splits);
const OPS = EXPENSE_OFFLINE_OPS.map((spec) => (spec.type === 'expense.patch' ? { ...spec, rebase: { ...spec.rebase, fits } } : spec));
type Row = Fields & { version: number };
type Shown = Record<Field, Set<unknown>>;
interface Input { field: Field; value: unknown; order: number; stamp?: number; seenVersion: number; shownAs: unknown; typedOver?: Input; startedFrom?: unknown; onOldForm?: boolean; stillAsked?: boolean; onForm: Fields; money: Shown; landed: boolean; saved: boolean; savedVersion?: number; asked?: Row; matched: boolean; givenUp: boolean; declined: boolean }
const startOf = ({ shownAs, typedOver }: Input): unknown => (!typedOver || typedOver.saved ? shownAs : startOf(typedOver));
interface Write { version: number; order: number | null }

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
  const otherThan = (f: Field, now: unknown) => oneOf((VALUES[f] as readonly unknown[]).filter((v) => v !== now));
  const otherSplits = (view: Fields) => oneOf(VALUES.splits.filter((v) => v !== view.splits && isWhole({ ...view, splits: v })));
  const settleSplits = (view: Fields, picked: readonly Field[]) => {
    if (picked.includes('splits')) return { splitMethod: methodOf(view.splits), ...(!isWhole({ ...view, splitMethod: methodOf(view.splits) }) && { splits: otherSplits({ ...view, splitMethod: methodOf(view.splits) }) }) };
    return isWhole(view) ? {} : { splits: otherSplits(view) };
  };
  const forEachField = <T>(of: (f: Field) => T) => Object.fromEntries(FIELDS.map((f) => [f, of(f)])) as Record<Field, T>;
  const log: string[] = [];
  const problems: string[] = [];
  const show = (what: string, value?: unknown) => log.push(value === undefined ? what : `${what} ${JSON.stringify(value)}`);
  const fail = (status: number, code: string, extra = {}) => new ApiError(code as ErrorCodeType, status, undefined, { error: { code, ...extra } });

  const startsOffline = chance(0.25);
  let row: Row | null = startsOffline ? null : { id: 'e1', ...forEachField((f) => VALUES[f][0]), version: 1 };
  let writes = forEachField((): Write => ({ version: 1, order: null }));
  let online = true;
  let dropAfter = Infinity;
  let refusePut = false;
  let refusePatch = false;
  let refuseDelete = false;
  let partnerInterrupts = 0;
  let deleted = false;
  const seenAtDelete: Fields[] = [];

  const inputs: Input[] = [];
  let lastOrder = 0;
  let agreed: Partial<Record<Field, { value: unknown; version: number }>> = {};
  const hasAgreed = (f: Field, value: unknown) => !!agreed[f] && (writes[f].version <= agreed[f].version || agreed[f].value === value);
  const chosen = forEachField(() => new Set<unknown>());
  const choseMineAfter = forEachField(() => 0);
  const shown: Partial<Record<Field, { value: unknown; version: number }>> = {};
  const markShown = (f: Field, value: unknown, version: number) => { if (version >= (shown[f]?.version ?? 0)) shown[f] = { value, version }; };
  let direct: EnteredAt | null = null;
  let unpicked: ConflictRecord[] = [];
  let clock = 1_800_000_000_000;

  const inputAt = (field: string, stamp: number | undefined) => inputs.filter((i) => i.field === field && stamp !== undefined && i.stamp === stamp).at(-1);
  const sinceOldForm = ({ field, order }: Input) => inputs.some((i) => i.field === field && i.order <= order && i.onOldForm);
  const latestOf = (field: Field) => inputs.filter((i) => i.field === field).at(-1);

  const partnerEdits = () => {
    if (!row) return;
    const f = oneOf(FIELDS);
    const mine = latestOf(f)?.value;
    const value = mine !== undefined && mine !== row[f] && chance(0.4) ? mine : otherThan(f, row[f]);
    const changes: Fields = { [f]: value };
    Object.assign(changes, settleSplits({ ...row, ...changes }, [f]));
    for (const g of Object.keys(changes)) if (changes[g] === row[g]) delete changes[g];
    row = { ...row, ...changes, version: row.version + 1 };
    for (const g of Object.keys(changes)) writes = { ...writes, [g]: { version: row.version, order: null } };
    show('旅伴修改', { ...changes, version: row.version });
  };

  const checkSave = (before: Row, after: Row, fields: Fields, sending: EnteredAt) => {
    const seen = (g: Field) => writes[g].order !== null || hasAgreed(g, after[g]) || g in fields || latestOf(g)?.value === after[g];
    for (const f of FIELDS.filter((name) => name in fields)) {
      const value = fields[f];
      const input = inputAt(f, sending[f]);
      if (unpicked.some((c) => c.fields.includes(f) && (sending[f] ?? 0) < (c.entered?.[f] ?? -Infinity))) problems.push(`${f} 的衝突留到下次才選，卻存入較早的 ${String(value)}`);
      if (!input || input.value !== value) {
        if (!chosen[f].has(value)) problems.push(`存入沒有輸入也沒有選過的 ${f}=${String(value)}`);
        continue;
      }
      const isBesideNewer = MONEY.includes(f) && (MONEY.some((g) => g in fields && (inputAt(g, sending[g])?.order ?? 0) > input.order)
        || inputs.some((i) => MONEY.includes(i.field) && i.order > input.order && !i.givenUp && i.onForm[f] === value));
      if (input.declined && !isBesideNewer) problems.push(`選了「對方的」卻存入 ${f}=${String(value)}`);
      if (before[f] !== value && !hasAgreed(f, before[f])) {
        if (input.stillAsked && writes[f].order === null) problems.push(`${f} 的衝突還沒選就存入 ${String(value)}`);
        const { order, version } = writes[f];
        const hasReplacedShown = inputs.some((i) => i.field === f && i.shownAs === before[f] && (i === input || (i.onOldForm && i.order < input.order)));
        const hasReplaced = sinceOldForm(input) && (everShown(input).has(before[f]) || inputs.some((i) => i.field === f && i.order < input.order
          && (((i.landed || i.matched) && i.value === before[f]) || ((i.seenVersion >= version || i.value === input.shownAs) && startOf(i) === before[f]))));
        const hasReplacedMySave = chosen[f].has(before[f]) || inputs.some((i) => i.field === f && i.order < input.order && i.value === before[f] && input.seenVersion <= (i.savedVersion ?? 0));
        const isShownOnOldForm = isBesideNewer && inputs.some((i) => i.onOldForm && i.order > input.order && i.onForm[f] === value);
        if (input.landed && !isShownOnOldForm) problems.push(`${f}=${String(value)} 已經存好過，又蓋掉 ${String(before[f])}`);
        else if (order === null ? startOf(input) !== before[f] && !hasReplacedShown && !hasReplaced && !hasReplacedMySave : order > input.order && !(isShownOnOldForm && startOf(input) === before[f])) problems.push(`${f}=${String(value)} 蓋掉 ${String(before[f])}`);
      }
      const isWholeForm = inputs.some((i) => MONEY.includes(i.field) && i.order >= input.order && i.stamp === sending[i.field] && MONEY.every((g) => i.onForm[g] === after[g]));
      if (!MONEY.includes(f) || isWholeForm) continue;
      for (const g of MONEY) if (!seen(g) && !input.money[g].has(after[g])) problems.push(`${f}=${String(value)} 配上沒看過的 ${g}=${String(after[g])}`);
    }
  };

  const markLanded = (fields: Fields, sending: EnteredAt, isSaved: boolean) => {
    for (const f of FIELDS.filter((name) => name in fields)) {
      const input = inputAt(f, sending[f]);
      if (input) Object.assign(input, { landed: true, saved: input.saved || isSaved, ...(isSaved && { savedVersion: row!.version }) });
    }
  };

  const stale = (fields: Fields, sending: EnteredAt) => {
    for (const f of FIELDS) if (latestOf(f)?.value === row![f]) latestOf(f)!.matched = true;
    const same = (f: string) => fields[f] === row![f];
    const besideMoney = MONEY.map((f) => inputAt(f, sending[f])).find((i) => i && i.field in fields);
    const wholeMoney = MONEY.every((f) => (f in fields ? same(f) : besideMoney?.money[f].has(row![f])));
    markLanded(Object.fromEntries(Object.entries(fields).filter(([f]) => same(f) && (wholeMoney || !MONEY.includes(f as Field)))), sending, false);
    return fail(409, 'STALE_ENTRY', { current: { ...row } });
  };

  const unversioned = (method: string) => {
    problems.push(`${method} 沒有帶版本`);
    return fail(400, 'DATA_VALIDATION');
  };

  const conflicts = createMemoryConflictStore();
  const store = createMemoryQueueStore();

  const send: OfflineSend = async (method, url, body) => {
    if (!online || dropAfter-- <= 0) throw fail(0, 'NET_OFFLINE');
    if (partnerInterrupts > 0 && chance(0.5)) {
      partnerInterrupts -= 1;
      partnerEdits();
    }
    if (method === 'PUT') {
      if (refusePut) throw fail(400, 'DATA_VALIDATION', { reason: 'CURRENCY_NOT_ALLOWED' });
      row = { id: 'e1', ...(body as Fields), version: 1 };
      if (!isWhole(row)) problems.push(`新增的金額與分攤湊不起來 ${JSON.stringify(row)}`);
      writes = forEachField((f) => ({ version: 1, order: inputs.find((i) => i.field === f && i.value === row![f])?.order ?? 0 }));
      show('  雲端：新增', body);
      for (const input of inputs) if (input.value === row[input.field]) input.matched = true;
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
      if (Number(seen) !== row.version) throw stale({}, {});
      show('  雲端：刪除');
      for (const f of FIELDS) if (writes[f].order === null && writes[f].version > (shown[f]?.version ?? 0) && shown[f]?.value !== row[f] && !seenAtDelete.some((view) => view[f] === row![f]) && !inputs.some((i) => i.field === f && ((i.landed && i.value === row![f]) || (i.onOldForm && i.shownAs === row![f])))) problems.push(`刪掉沒看過的 ${f}=${String(row[f])}`);
      row = null;
      deleted = true;
      return {};
    }
    const { expectedVersion, ...fields } = body as Row & { expectedVersion: number };
    const sending = direct ?? (await store.list('u1'))[0]?.entered ?? {};
    if (expectedVersion === undefined) throw unversioned(method);
    if (expectedVersion !== row.version) throw stale(fields, sending);
    if (refusePatch) throw fail(400, 'DATA_VALIDATION');
    const showsGivenUp = MONEY.some((f) => { const by = f in fields && inputAt(f, sending[f]); return by && by.onOldForm && inputs.some((i) => i.givenUp && MONEY.includes(i.field) && by.onForm[i.field] === i.value); });
    if (showsGivenUp && !fits({ ...row, ...fields })) throw fail(400, 'DATA_VALIDATION', { reason: 'SPLIT_SUM_MISMATCH' });
    const before = row;
    row = { ...row, ...fields, version: row.version + 1 };
    show('  雲端：存入', { ...fields, version: row.version });
    if (!isWhole(row)) problems.push(`存入的金額與分攤湊不起來 ${JSON.stringify(row)}`);
    checkSave(before, row, fields, sending);
    for (const f of FIELDS) if (f in fields) writes = { ...writes, [f]: { version: row.version, order: inputAt(f, sending[f])?.order ?? 0 } };
    markLanded(fields, sending, true);
    for (const f of FIELDS) if (latestOf(f)?.value === row[f]) latestOf(f)!.matched = true;
    return { ...row };
  };

  const openTab = async () => {
    const queue = createOfflineQueue({ send, store, ops: OPS, conflicts, onConflict: (c) => { for (const f of c.kind === 'stale' ? c.fields : []) Object.assign(inputAt(f, c.entered?.[f]) ?? {}, { asked: c.theirs }); } });
    await queue.setAccount('u1');
    return { queue, inbox: createConflictInbox({ store: conflicts, queue }) };
  };
  let { queue, inbox } = await openTab();

  let cached: Row | null = row && { ...row };
  interface View { seen: Row; raw: Row; pending: Partial<Record<Field, Input>> }
  const view = async (): Promise<View | null> => {
    let raw = cached && { ...cached };
    let seen = raw;
    let pending: View['pending'] = {};
    for (const op of await queue.listPending()) {
      const { expectedVersion: _v, ...fields } = (op.body ?? {}) as Fields;
      if (op.method === 'DELETE') seen = null;
      else if (op.method === 'PUT') {
        seen = raw = { id: 'e1', ...fields, version: 0 };
        pending = {};
      } else {
        seen = seen && { ...seen, ...fields, version: seen.version };
        for (const f of Object.keys(fields)) pending[f as Field] = inputAt(f, op.entered?.[f]) ?? ({ field: f, value: fields[f], shownAs: op.base?.[f] } as Input);
      }
    }
    return seen && raw && { seen, raw, pending };
  };
  const reload = () => { cached = row && { ...row }; };

  const type = ({ seen, raw, pending }: View, picked = FIELDS.filter(() => chance(0.3)), values: Fields = {}): { fields: Fields; made: Input[] } => {
    const typedOver = (f: Field) => {
      const before = pending[f];
      const partnerTypedTheSame = !!before && raw.version > before.seenVersion && raw[f] === seen[f];
      return partnerTypedTheSame ? undefined : before;
    };
    for (const f of FIELDS) if (!pending[f] || raw[f] === seen[f]) markShown(f, seen[f], raw.version);
    const money = forEachField((f) => new Set([seen[f], ...(pending[f] ? [startOf(pending[f]!)] : [])]));
    const onForm: Fields = { ...seen };
    const changing = picked.length ? picked : [oneOf(FIELDS)];
    for (const f of changing) onForm[f] = f in values && values[f] !== seen[f] ? values[f] : otherThan(f, seen[f]);
    Object.assign(onForm, settleSplits(onForm, changing));
    if (FIELDS.every((f) => onForm[f] === seen[f])) onForm.splits = otherSplits(seen);
    const made = FIELDS.filter((f) => onForm[f] !== seen[f]).map((field): Input => {
      return { field, value: onForm[field], order: 0, seenVersion: raw.version, shownAs: seen[field], typedOver: typedOver(field), onForm, money, landed: false, saved: false, matched: false, givenUp: false, declined: false };
    });
    for (const input of made) inputs.push(Object.assign(input, { order: ++lastOrder, startedFrom: startOf(input) }));
    return { fields: Object.fromEntries(made.map((i) => [i.field, i.value])), made };
  };
  const stampWith = (made: Input[], entered: EnteredAt | undefined) => { for (const input of made) input.stamp = entered?.[input.field]; };
  const patch = ({ seen, raw }: View, fields: Fields): NewQueuedOp => ({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { ...fields, expectedVersion: seen.version }, base: seen, overlaid: overlaidFields(seen, raw) });
  const enqueuePatch = async (now: View, picked?: Field[], onOldForm = false, values?: Fields) => {
    const { fields, made } = type(now, picked, values);
    const waiting: string[] = (await conflicts.list('u1')).filter((c) => Number(c.theirs?.version) > now.raw.version)
      .flatMap((c) => (c.kind === 'deleteStale' ? FIELDS.filter((f) => c.base?.[f] !== c.theirs?.[f]) : c.kind === 'stale' ? c.fields : []));
    for (const input of made) Object.assign(input, { onOldForm, stillAsked: !MONEY.includes(input.field) && waiting.includes(input.field) });
    show('離線修改', { ...fields, seen: now.seen.version });
    stampWith(made, (await queue.enqueue(patch(now, fields))).entered);
  };
  const create = async (reopened: Fields = {}) => {
    const empty = { version: 0 } as Row;
    const { fields, made } = type({ seen: empty, raw: empty, pending: {} }, FIELDS, Object.fromEntries(Object.entries(reopened).filter(() => chance(0.5))));
    for (const input of made.filter((i) => i.value === reopened[i.field])) inputs.splice(inputs.indexOf(input), 1);
    show('離線新增', fields);
    await queue.enqueue({ type: 'expense.put', method: 'PUT', path: PATH, body: fields, ...('title' in reopened && { base: reopened }) });
  };

  const everShown = ({ field, order, shownAs }: Input) => {
    const values = new Set([shownAs]);
    for (const i of inputs.filter((e) => e.field === field && e.order < order).reverse()) if (values.has(i.value)) values.add(i.shownAs).add(startOf(i));
    return values;
  };
  const isMyOwnSaveStillThere = ({ field, order, value }: Input) => !!row && row[field] !== value && writes[field].order !== null && writes[field].order < order && choseMineAfter[field] < order;
  const firstTyped = (input: Input): Input => (!input.typedOver || input.typedOver.saved ? input : firstTyped(input.typedOver));
  const isBackToMySave = (input: Input) => inputs.some((i) => i.field === input.field && i.order < input.order && i.value === input.value && (i.savedVersion ?? 0) > firstTyped(input).seenVersion);
  const isBackToStart = (input: Input) => !isMyOwnSaveStillThere(input) && ([startOf(input), input.startedFrom].includes(input.value) || isBackToMySave(input) || (sinceOldForm(input) && everShown(input).has(input.value)));
  const earlierMoney = (f: Field, at: Input, on?: number) => [at.onForm[f], ...inputs.filter((i) => i.order < at.order && i.field === f && (on === undefined || i.seenVersion === on)).map((i) => i.value), ...chosen[f]];
  const isReplacedByMySave = ({ field, order, asked }: Input) => MONEY.includes(field) && !!asked
    && inputs.some((i) => MONEY.includes(i.field) && i.order > order && i.saved && (i.seenVersion >= asked.version || MONEY.every((g) => i.money[g].has(asked[g]))));
  const isReplacedByWholeGroup = (input: Input) => MONEY.includes(input.field)
    && inputs.some((i) => {
      if (i.order <= input.order || !MONEY.includes(i.field) || i.onForm[input.field] === input.value) return false;
      const [amounts, splits, methods] = (['amount', 'splits', 'splitMethod'] as const).map((f) => earlierMoney(f, i, i.seenVersion === input.seenVersion ? i.seenVersion : undefined));
      return amounts!.some((amount) => splits!.some((s) => methods!.some((splitMethod) => !isWhole({ amount, splitMethod, splits: s }))));
    });
  const isKept = async (input: Input) => {
    const items = [...(await queue.listPending()), ...(await conflicts.list('u1'))];
    return items.some((x) => {
      const body = (x.body ?? {}) as Fields;
      if (x.method === 'PUT') return body[input.field] === input.value;
      return [x, x.undone].some((e) => e && input.field in ((e.body ?? {}) as Fields) && e.entered?.[input.field] === input.stamp);
    });
  };
  const clashing = (c: ConflictRecord) => FIELDS.filter((f) => c.fields.includes(f));
  const choiceFor = (item: ConflictRecord): ConflictChoice => (item.kind === 'rejected' ? 'discard' : oneOf(['mine', 'theirs'] as const));
  const resolve = async (picks: ConflictPick[]) => {
    const alone = picks.length === 1 && (await queue.listPending()).length === 0 && (await conflicts.list('u1')).length === 1;
    const agreedBefore = { ...agreed };
    const givenUpNow = new Map<ConflictRecord, Input[]>();
    for (const { seen, choice } of picks) {
      const body = (seen.body ?? {}) as Fields;
      const version = Number(seen.theirs?.version ?? 0);
      for (const f of seen.kind === 'deleteStale' ? FIELDS : clashing(seen)) markShown(f, seen.theirs?.[f], version);
      if (seen.kind === 'deleteStale' && choice === 'mine' && seen.theirs) seenAtDelete.push(seen.theirs);
      if (seen.kind === 'stale') {
        const asked = clashing(seen);
        for (const f of FIELDS.filter((name) => (asked.includes(name) ? choice === 'mine' : name in body))) {
          if (version >= (agreed[f]?.version ?? 0)) agreed[f] = { value: seen.theirs?.[f], version };
          if (!(f in body)) chosen[f].add(seen.base?.[f]);
          else if (asked.includes(f)) for (const i of inputs) if (i.field === f && i.stamp === seen.entered?.[f]) i.declined = false;
        }
      }
      if (choice === 'mine' || seen.kind === 'deleteStale') continue;
      const dropped = inputs.filter((i) => i.field in body && (choice === 'discard' || seen.fields.includes(i.field)) && !i.givenUp
        && i.value === body[i.field]);
      for (const input of dropped) Object.assign(input, { givenUp: true, declined: input.stamp === seen.entered?.[input.field] });
      givenUpNow.set(seen, dropped);
    }
    unpicked = (await conflicts.list('u1')).filter((c) => c.kind === 'stale' && !picks.some(({ seen }) => seen.id === c.id));
    const { allApplied } = await inbox.resolveAll(picks);
    unpicked = [];
    for (const input of inputs) input.stillAsked = false;
    show('  結果', { allApplied });
    const left = await conflicts.list('u1');
    const pending = await queue.listPending();
    for (const { seen, choice } of picks) {
      const body = (seen.body ?? {}) as Fields;
      if (left.some((c) => c.id === seen.id)) {
        for (const input of givenUpNow.get(seen) ?? []) input.givenUp = input.declined = false;
        if (!allApplied) agreed = agreedBefore;
        if (allApplied) problems.push('沒有套用卻沒說明');
        continue;
      }
      if (seen.kind === 'stale' && seen.theirs) {
        for (const input of inputs) {
          const isResent = input.field in body && input.stamp === seen.entered?.[input.field] && (choice === 'mine' || !seen.fields.includes(input.field));
          if (isResent) Object.assign(input, { shownAs: seen.theirs[input.field], typedOver: undefined });
        }
      }
      if (choice !== 'mine' || deleted || !allApplied) continue;
      for (const f of clashing(seen)) choseMineAfter[f] = lastOrder;
      for (const input of inputs) if (seen.earlier?.includes(input.field) && !(await isKept(input))) input.givenUp = true;
      if (seen.kind === 'deleteStale' && ![...pending, ...left].some((x) => x.method === 'DELETE')) problems.push('選了「仍要刪除」但沒有生效');
      if (!alone || !row || pending.length > 0 || left.length > 0) continue;
      for (const f of clashing(seen)) {
        const wanted = f in body ? body[f] : seen.base?.[f];
        if (row[f] !== wanted) problems.push(`選了「你的」但 ${f} 是 ${String(row[f])}`);
      }
    }
  };

  let form: View | null = null;
  const actions: Record<string, () => Promise<unknown>> = {
    async 離線修改() {
      const now = await view();
      if (now) await enqueuePatch(now);
    },
    async 打開表單() { form ??= await view(); },
    async 表單按儲存() {
      if (!form) return;
      show('開著的表單按儲存');
      const opened = form;
      form = null;
      await enqueuePatch(opened, undefined, true);
    },
    async 同步後才存舊表單() {
      const now = await view();
      if (!now || !row) return;
      await enqueuePatch(now);
      partnerEdits();
      reload();
      const opened = await view();
      if (!opened) return;
      await actions['同步']!();
      if (chance(0.3)) await actions['選擇']!();
      show('同步後才存舊表單');
      await enqueuePatch(opened, undefined, true);
    },
    async 又衝突後看著同一版再改() {
      const now = await view();
      if (!now || !row) return;
      await enqueuePatch(now, [oneOf(MONEY)]);
      partnerEdits();
      await actions['同步']!();
      reload();
      const opened = await view();
      if (!opened) return;
      show('又衝突後看著同一版再改');
      await enqueuePatch(opened, [oneOf(MONEY)]);
      partnerEdits();
      await actions['同步']!();
      await enqueuePatch(opened, [oneOf(MONEY)], true);
    },
    async 存好後用舊畫面改回原值() {
      const now = await view();
      if (!now || !row) return;
      const beforeSave = cached;
      const f = oneOf(FIELDS);
      await enqueuePatch(now, [f]);
      const saved = { [f]: latestOf(f)?.value };
      await actions['同步']!();
      if (chance(0.3)) partnerEdits();
      if (chance(0.3)) await actions['重開分頁']!();
      cached = beforeSave;
      show('存好後用舊畫面改回原值');
      for (const values of [saved, { [f]: now.seen[f] }]) {
        const opened = await view();
        if (opened) await enqueuePatch(opened, [f], true, values);
      }
    },
    async 直接存檔() {
      const now = await view();
      if (!now || !row || queue.getSnapshot().pending > 0 || now.seen.version !== row.version) return;
      const { fields, made } = type(now);
      const op = await queue.stamp(patch(now, fields));
      stampWith(made, op.entered);
      show('直接存檔', op.body);
      direct = op.entered!;
      await send('PATCH', PATH, op.body).finally(() => { direct = null; });
      if (chance(0.3)) partnerEdits();
      await queue.markSaved(op);
      reload();
    },
    async 旅伴修改() { partnerEdits(); },
    async 旅伴刪除() {
      if (!chance(0.15)) return;
      show('旅伴刪除');
      row = null;
    },
    async 重新整理() {
      show('重新整理');
      reload();
    },
    async 離線刪除() {
      const now = await view();
      if (!now || !chance(0.5)) return;
      show('離線刪除', { seen: now.seen.version });
      seenAtDelete.push(now.seen, Object.fromEntries(FIELDS.map((f) => [f, now.pending[f] && startOf(now.pending[f]!)])));
      for (const f of FIELDS) if (!now.pending[f] || now.raw[f] === now.seen[f]) markShown(f, now.seen[f], now.raw.version);
      await queue.enqueue({ type: 'expense.delete', method: 'DELETE', path: `${PATH}?expectedVersion=${now.seen.version}`, base: now.seen, overlaid: overlaidFields(now.seen, now.raw) });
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
      if (chance(0.5)) reload();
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
      if (chance(0.5)) reload();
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
      if (chance(0.5)) reload();
    },
    async 修正後存檔() {
      const item = (await conflicts.list('u1')).find((c) => c.method !== 'DELETE');
      if (!item) return;
      show('打開修正', { id: item.id, body: item.body });
      if (chance(0.5)) await actions['離線修改']!();
      if (chance(0.5)) await actions['同步']!();
      if (item.method === 'PUT') {
        await create(item.body as Fields);
      } else {
        const now = await view();
        if (!now) return;
        await enqueuePatch(now, FIELDS.filter((f) => f in (item.body as Fields)));
      }
      const body = item.body as Fields;
      for (const input of inputs) if (input.field in body && input.value === body[input.field]) input.givenUp = true;
      show('修正後存檔');
      await inbox.resolve(item, 'fixed');
      if (chance(0.5)) reload();
    },
    async 存了舊表單再修正被拒的新增() {
      const item = (await conflicts.list('u1')).find((c) => c.method === 'PUT');
      if (!item || (await queue.listPending()).length > 0) return;
      const opened = { id: 'e1', ...(item.body as Fields), version: 0 } as Row;
      show('存了舊表單再修正被拒的新增');
      await enqueuePatch({ seen: opened, raw: opened, pending: {} }, undefined, true);
      await create(item.body as Fields);
      await inbox.resolve(item, 'fixed');
      await actions['同步']!();
    },
    async 重開分頁() {
      clock -= Math.floor(random() * 3) * 3600_000;
      show('重開分頁', new Date(clock).toISOString());
      ({ queue, inbox } = await openTab());
    },
  };

  vi.setSystemTime(clock);
  if (startsOffline) await create();
  const names = [...Object.keys(actions), '離線修改', '旅伴修改', '旅伴修改', '同步'];
  for (let step = 0; step < 24 && problems.length === 0; step++) {
    deleted = false;
    vi.setSystemTime(clock += Math.floor(random() * 3));
    await actions[oneOf(names)]!();
    if (deleted) for (const input of inputs) input.givenUp = true;
    const records = await conflicts.list('u1');
    if (records.some((c) => c.kind === 'stale' && c.fields.length === 0)) problems.push('留下沒有內容的衝突');
    if (records.some((c) => c.kind === 'rejected' && c.errorCode === 'DATA_NOT_FOUND') && records.some((c) => c.method === 'PUT')) problems.push('新增被拒絕後，之後的修改變成另一筆');
    for (const c of records.filter((r) => r.kind === 'stale')) {
      const asked = MONEY.filter((f) => c.fields.includes(f));
      const typed = asked.map((f) => inputAt(f, c.entered?.[f])).filter((i) => !!i);
      for (const input of typed) input.asked = c.theirs as Row;
      const last = Math.max(...typed.map((i) => i.order));
      if (typed.length > 0 && !c.earlier?.length && MONEY.some((f) => (writes[f].order ?? 0) > last)) problems.push('較早的衝突會蓋掉自己較晚存的，沒有收掉也沒有標明');
    }
    for (const f of FIELDS) {
      const input = latestOf(f);
      if (input && !input.landed && !input.matched && !input.givenUp && !isBackToStart(input) && !isReplacedByWholeGroup(input) && !isReplacedByMySave(input) && !(await isKept(input))) problems.push(`找不到 ${f}=${String(input.value)}`);
    }
  }
  return { log, problems };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); });

it('離線修改、旅伴修改、刪除、拒絕、同步、選擇與重開分頁任意交錯：最後輸入的值不會消失，也不會蓋掉沒看過的旅伴內容', async () => {
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEQUENCES; seed++) {
    const { log, problems } = await runSequence(seed);
    expect(problems, `種子 ${seed} ${problems.join("；")}\n${log.join('\n')}`).toEqual([]);
  }
});
