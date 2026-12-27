import type { ConflictChoice } from './offline/conflictInbox';
import { autoMergedFields } from './offline/conflictInbox';
import type { ConflictRecord } from './offline/conflictStore';
import { withoutVersion } from './offline/rowVersion';
import { isMeta } from './offline/sameRecord';
import { sameValue, type Fields } from './offline/fieldMerge';
import { EXPENSE_MONEY_FIELDS } from './expense/ops';
import { percentText } from './expense/expenseDraft';
import { categoryLabel, UNTITLED_EXPENSE } from './expense/ledgerView';
import { noteFieldText, NOTE_SECTIONS, NOTE_SECTION_TITLES, camelNoteFields, type NoteRow } from './noteForms';
import type { NoteSection } from './noteMutations';
import { formatMoney } from './expense/money';
import { routes } from './routes';
import type { Currency } from './splitCore';

export type ConflictEntity = 'entry' | 'expense' | 'expenseMember' | 'repayment' | 'note';

export interface ConflictViewContext {
  currencies: readonly Currency[];
  memberName: (memberId: string) => string | null;
  userName: (userId: string) => string | null;
}

export interface ConflictGroupView {
  label: string;
  mine: string[];
  theirs: string[];
}

export interface ConflictView {
  id: number;
  tripId: string | null;
  entity: ConflictEntity | null;
  entityId: string | null;
  kindLabel: string;
  problem: string | null;
  danger: boolean;
  title: string;
  mineLabel: string;
  theirsLabel: string;
  groups: ConflictGroupView[];
  autoMerged: string | null;
  earlier: string | null;
  summary: string | null;
  message: string | null;
  choices: ConflictChoice[];
  editHref: string | null;
}

const PATH_RE = /^\/api\/trips\/([^/]+)(?:\/(entries|expenses|expense-members|repayments)\/([^/?]+))?/;
const NOTE_PATH_RE = /^\/api\/trips\/[^/]+\/notes\/([^/?]+)(?:\/([^/?]+))?/;
const ENTITY_BY_SEGMENT: Record<string, ConflictEntity> = { entries: 'entry', expenses: 'expense', 'expense-members': 'expenseMember', repayments: 'repayment' };
const ENTITY_LABEL: Record<ConflictEntity, string> = { entry: '停留點', expense: '支出', expenseMember: '分帳成員', repayment: '還款', note: '行程筆記' };
const UNTITLED: Record<ConflictEntity, string> = { entry: '停留點', expense: UNTITLED_EXPENSE, expenseMember: '未命名成員', repayment: '還款', note: '行程筆記' };

const FIELD_LABEL: Record<string, string> = {
  title: '名稱', date: '日期', category: '分類', note: '備註', payerId: '付款人',
  name: '名字', userId: '對應帳號', defaultIncluded: '新支出預設包含', defaultShares: '預設份數', sortOrder: '順序',
  fromId: '付款人', toId: '收款人', amount: '金額', currency: '幣別', splitMethod: '分攤方式', splits: '分攤',
  start_time: '開始時間', end_time: '結束時間', description: '說明',
};

export function parseConflictPath(path: string): { tripId: string | null; entity: ConflictEntity | null; entityId: string | null } {
  const m = PATH_RE.exec(path);
  if (!m) return { tripId: null, entity: null, entityId: null };
  const note = NOTE_PATH_RE.exec(path);
  if (note) return { tripId: decodeURIComponent(m[1]!), entity: 'note', entityId: note[2] ?? null };
  return { tripId: decodeURIComponent(m[1]!), entity: ENTITY_BY_SEGMENT[m[2]!] ?? null, entityId: m[3] ? decodeURIComponent(m[3]) : null };
}

function splitSummary(fields: Fields): string {
  const count = Array.isArray(fields.splits) ? fields.splits.length : 0;
  switch (fields.splitMethod) {
    case 'equal': return `${count} 人均分`;
    case 'exact': return '指定金額';
    case 'percent': return '依比例';
    case 'shares': return '依份數';
    default: return '';
  }
}

function splitDetail(fields: Fields, ctx: ConflictViewContext): string {
  const splits = Array.isArray(fields.splits) ? fields.splits as { memberId: string; value?: number }[] : [];
  const share = (value: number | undefined) => {
    if (value === undefined || fields.splitMethod === 'equal') return '';
    if (fields.splitMethod === 'percent') return ` ${percentText(value)}%`;
    if (fields.splitMethod === 'shares') return ` ${value} 份`;
    return ` ${formatMoney(value, String(fields.currency ?? ''), ctx.currencies)}`;
  };
  return splits.map(({ memberId, value }) => `${ctx.memberName(memberId) ?? '已刪除的成員'}${share(value)}`).join('、');
}

const splitsOf = ({ splits }: Fields) => (Array.isArray(splits) ? [...(splits as { memberId: string }[])].sort((a, b) => a.memberId.localeCompare(b.memberId)) : null);
const isSplitDifferent = (a: Fields, b: Fields) => {
  const [mine, theirs] = [splitsOf(a), splitsOf(b)];
  return !!mine && !!theirs && !(sameValue(a.splitMethod, b.splitMethod) && sameValue(mine, theirs));
};

function moneyLines(fields: Fields, ctx: ConflictViewContext): string[] {
  const amount = typeof fields.amount === 'number' && typeof fields.currency === 'string' ? formatMoney(fields.amount, fields.currency, ctx.currencies) : '';
  return [amount, splitSummary(fields)].filter(Boolean);
}

function fieldValue(field: string, value: unknown, ctx: ConflictViewContext): string {
  if (value === null || value === undefined || value === '') return '（空白）';
  if (field === 'category' && typeof value === 'string') return categoryLabel(value) ?? value;
  if ((field === 'payerId' || field === 'fromId' || field === 'toId') && typeof value === 'string') return ctx.memberName(value) ?? '已刪除的成員';
  if (field === 'userId' && typeof value === 'string') return ctx.userName(value) ?? '已對應';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

export function labelsOf(fields: readonly string[]): string[] {
  return fields.map((f) => FIELD_LABEL[f] ?? f);
}

const noteSectionOf = (path: string) => NOTE_SECTIONS.find((s) => s.key === NOTE_PATH_RE.exec(path)?.[1]);

function noteTitle(section: NoteSection, ...sides: Fields[]): string {
  const { rowTitle } = NOTE_SECTIONS.find((s) => s.key === section)!;
  return sides.map((side) => rowTitle(camelNoteFields(side) as NoteRow)).find(Boolean) || NOTE_SECTION_TITLES[section];
}

function rejectionMessage(c: ConflictRecord, fields: Fields): string {
  const code = c.reason ?? c.errorCode;
  if (c.errorCode === 'PERM_DENIED') return `你沒有編輯這趟行程的權限，${c.method === 'DELETE' ? '沒有刪除' : '這筆沒有存進去'}。`;
  if (c.type === 'note.create') return '伺服器不接受這次新增，沒有存進去。';
  if (c.type.startsWith('note.')) return c.errorCode === 'DATA_NOT_FOUND' ? '這則筆記已被刪除，這次的修改沒有存進去。' : '伺服器不接受這次修改，沒有存進去。';
  switch (code) {
    case 'CURRENCY_NOT_ALLOWED':
      return `幣別「${String(fields.currency ?? '')}」已不在這趟行程的旅行幣別裡，這筆沒有存進去。修正後再送出，或捨棄這筆。`;
    case 'PAYER_UNKNOWN':
    case 'SPLIT_MEMBER_UNKNOWN':
    case 'MEMBER_UNKNOWN':
      return '引用的分帳成員已被刪除，這筆沒有存進去。修正後再送出，或捨棄這筆。';
    case 'DATA_NOT_FOUND':
      if (c.type.startsWith('entry.')) return '這個停留點已被刪除，這次的修改沒有存進去。';
      return c.method === 'PUT' ? '這趟行程或這筆已不存在，這筆沒有存進去。' : '這筆已被別人刪除，這次的修改沒有存進去。';
    case 'EXPENSE_MEMBER_IN_USE':
      return '這位分帳成員已被支出或還款引用，不能刪除。';
    case 'EXPENSE_MEMBER_USER_TAKEN':
      return '這個帳號已對應到其他分帳成員，這次的修改沒有存進去。';
    default:
      return '伺服器不接受這筆變更，沒有存進去。修正後再送出，或捨棄這筆。';
  }
}

function editHrefFor(c: ConflictRecord, tripId: string | null, entity: ConflictEntity | null, entityId: string | null): string | null {
  if (!tripId || !entity || !entityId || entity === 'note' || c.method === 'DELETE' || c.errorCode === 'PERM_DENIED') return null;
  if (c.errorCode === 'DATA_NOT_FOUND' && c.method !== 'PUT') return null;
  if (entity === 'entry') return `${routes.tripStopSheet(tripId, Number(entityId), 'edit')}?conflict=${c.id}`;
  if (entity === 'repayment') return `/trip/${encodeURIComponent(tripId)}/expense?repay=${encodeURIComponent(entityId)}&conflict=${c.id}`;
  const op = entity === 'expense' ? 'edit' : 'members';
  return `/trip/${encodeURIComponent(tripId)}/expense?op=${op}&sel=${encodeURIComponent(entityId)}&conflict=${c.id}`;
}

export function notAdoptedMessage(c: ConflictRecord, fields: readonly string[]): string {
  const { title } = describeConflict(c, { currencies: [], memberName: () => null, userName: () => null });
  return `「${title}」較早改的${labelsOf(fields).join('、')}沒有採用，以你最後存的內容為準。`;
}

export function describeConflict(c: ConflictRecord, ctx: ConflictViewContext): ConflictView {
  const { tripId, entity, entityId } = parseConflictPath(c.path);
  const ours = withoutVersion(c.body);
  const base = c.base ?? {};
  const theirs = c.theirs ?? {};
  const mineView: Fields = { ...base, ...ours };
  const nameKey = entity === 'expenseMember' || (!entity && 'name' in ours) ? 'name' : 'title';
  const pickTitle = (...sides: Fields[]) => sides.map((s) => s[nameKey]).find((v): v is string => typeof v === 'string' && v !== '');
  const section = noteSectionOf(c.path)?.key;
  const entityLabel = section ? NOTE_SECTION_TITLES[section] : entity ? ENTITY_LABEL[entity] : '變更';
  const labelOf = (f: string) => (section ? noteFieldText(section, f, null).label : FIELD_LABEL[f] ?? f);
  const valueOf = (f: string, value: unknown) => fieldValue(f, section ? noteFieldText(section, f, value).text : value, ctx);
  const labelled = (fields: readonly string[]) => fields.map(labelOf).join('、');
  const updatedBy = typeof theirs.updatedBy === 'string' ? ctx.userName(theirs.updatedBy) : null;

  const view: ConflictView = {
    id: c.id, tripId, entity, entityId,
    kindLabel: '', problem: null, danger: false,
    title: section ? noteTitle(section, mineView, theirs, base) : pickTitle(c.kind === 'deleteStale' ? theirs : mineView, theirs, c.method === 'PUT' ? {} : base) ?? (entity ? UNTITLED[entity] : '停留點'),
    mineLabel: '你的',
    theirsLabel: updatedBy ? `${updatedBy}的` : '對方的',
    groups: [], autoMerged: null, earlier: null, summary: null, message: null, choices: [], editHref: null,
  };

  if (c.kind === 'rejected') {
    view.problem = c.errorCode === 'PERM_DENIED' ? '沒有權限' : '被拒絕、請修正';
    view.kindLabel = `${view.problem} · ${entityLabel}`;
    view.danger = true;
    const parts = entity === 'expense'
      ? [...moneyLines(mineView, ctx).slice(0, 1), typeof mineView.payerId === 'string' ? `${ctx.memberName(mineView.payerId) ?? '已刪除的成員'}付` : '', splitSummary(mineView)]
      : entity === 'entry' || entity === 'note'
        ? Object.keys(ours).filter((f) => c.type !== 'note.create' || noteFieldText(section!, f, ours[f]).text).map((f) => `${labelOf(f)}：${valueOf(f, ours[f])}`)
        : [];
    view.summary = parts.filter(Boolean).join(' · ') || null;
    view.message = rejectionMessage(c, mineView);
    view.choices = ['discard'];
    view.editHref = editHrefFor(c, tripId, entity, entityId);
    return view;
  }

  if (c.kind === 'deleteStale') {
    view.kindLabel = `刪除與修改衝突 · ${entityLabel}`;
    const changed = Object.keys(theirs).filter((f) => !isMeta(f) && !sameValue(theirs[f], base[f]));
    const isMoney = (f: string) => entity !== 'expenseMember' && ['amount', 'currency', 'splitMethod', 'splits'].includes(f);
    const theirsLines = [
      ...(changed.some((f) => isMoney(f) && !f.startsWith('split')) ? [`${moneyLines(base, ctx)[0] ?? ''} → ${moneyLines(theirs, ctx)[0] ?? ''}`] : []),
      ...(entity === 'expense' && isSplitDifferent(base, theirs) ? [`分攤：${splitSummary(theirs)}，${splitDetail(theirs, ctx)}`] : []),
      ...changed.filter((f) => !isMoney(f) && (section || FIELD_LABEL[f])).map((f) => `${labelOf(f)}：${valueOf(f, theirs[f])}`),
    ];
    view.groups = [{ label: '', mine: ['刪除這筆'], theirs: theirsLines.length ? theirsLines : ['保留這筆'] }];
    view.choices = ['mine', 'theirs'];
    return view;
  }

  view.kindLabel = `雙方都改到 · ${entityLabel}`;
  const money = c.fields.filter((f) => (EXPENSE_MONEY_FIELDS as readonly string[]).includes(f));
  if (money.length > 0) {
    view.groups.push({ label: money.length > 1 ? '金額與分攤（一起選）' : (FIELD_LABEL[money[0]!] ?? money[0]!), mine: moneyLines(mineView, ctx), theirs: moneyLines(theirs, ctx) });
    if (entity === 'expense' && isSplitDifferent(mineView, theirs)) view.groups.push({ label: '每人', mine: [splitDetail(mineView, ctx)], theirs: [splitDetail(theirs, ctx)] });
  }
  for (const f of c.fields.filter((x) => !money.includes(x))) {
    view.groups.push({ label: labelOf(f), mine: [valueOf(f, mineView[f])], theirs: [valueOf(f, theirs[f])] });
  }
  const merged = autoMergedFields(c);
  if (merged.length > 0) view.autoMerged = `${labelled(merged)}只有你改到，會自動合併。`;
  if (c.earlier?.length) {
    view.mineLabel = '你較早改的';
    view.theirsLabel = '雲端目前的';
    view.earlier = `你後來又改過${c.earlier.includes('splits') ? '金額與分攤' : labelled(c.earlier)}，選「你較早改的」會換回較早的內容。`;
  }
  view.choices = ['mine', 'theirs', 'discard'];
  return view;
}
