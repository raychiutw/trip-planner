import { apportion, formatMinorUnits, toMinorUnits, validateExpense, type Currency, type Expense, type ExpenseError, type SplitMethod } from '../splitCore';
import type { ExpenseLedger, ExpenseMember, LedgerExpense } from './types';

export interface DraftRow {
  memberId: string;
  included: boolean;
  exact: string;
  percent: string;
  shares: string;
}

export interface ExpenseDraft {
  id: string;
  amount: string;
  currency: string;
  payerId: string;
  splitMethod: SplitMethod;
  rows: DraftRow[];
  title: string;
  date: string;
  category: string;
  note: string;
}

export type DraftError = ExpenseError | 'AMOUNT_FORMAT' | 'SPLIT_VALUE_FORMAT';

export interface DraftEvaluation {
  expense: Expense | null;
  error: DraftError | null;
  preview: { memberId: string; amount: number | null }[];
  remaining: number | null;
}

export function visibleMembers(ledger: ExpenseLedger): ExpenseMember[] {
  const claimed = new Set(ledger.members.filter((m) => m.version > 0 && m.userId).map((m) => m.userId));
  return ledger.members.filter((m) => !(m.version === 0 && m.userId && claimed.has(m.userId)));
}

export function allowedCurrencies(ledger: ExpenseLedger): string[] {
  const { travelCurrencies, homeCurrency } = ledger.settings;
  return [...travelCurrencies, homeCurrency].filter((c, i, all) => all.indexOf(c) === i);
}

export function defaultCurrency(ledger: ExpenseLedger): string {
  return ledger.settings.travelCurrencies[0] ?? ledger.settings.homeCurrency;
}

export function newExpenseDraft(ledger: ExpenseLedger, id: string, today: string): ExpenseDraft {
  const members = visibleMembers(ledger);
  const payerId = members.some((m) => m.id === ledger.myMemberId) ? ledger.myMemberId! : members[0]?.id ?? '';
  return {
    id,
    amount: '',
    currency: defaultCurrency(ledger),
    payerId,
    splitMethod: 'equal',
    rows: members.map((m) => ({ memberId: m.id, included: m.defaultIncluded, exact: '', percent: '', shares: String(m.defaultShares) })),
    title: '',
    date: today,
    category: '',
    note: '',
  };
}

export function percentText(value: number): string {
  const whole = Math.floor(value / 100);
  const frac = value % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}`;
}

export function draftFromExpense(expense: LedgerExpense, ledger: ExpenseLedger, currencies: readonly Currency[]): ExpenseDraft {
  const currency = currencies.find((c) => c.code === expense.currency);
  const money = (n: number) => (currency ? formatMinorUnits(n, currency) : String(n));
  const members = visibleMembers(ledger);
  const ids = [...members.map((m) => m.id), ...expense.splits.map((s) => s.memberId).filter((id) => !members.some((m) => m.id === id))];
  const rows = ids.map((memberId) => {
    const split = expense.splits.find((s) => s.memberId === memberId);
    const member = members.find((m) => m.id === memberId);
    const v = split?.value;
    return {
      memberId,
      included: !!split,
      exact: expense.splitMethod === 'exact' && v !== undefined ? money(v) : '',
      percent: expense.splitMethod === 'percent' && v !== undefined ? percentText(v) : '',
      shares: expense.splitMethod === 'shares' && v !== undefined ? String(v) : String(member?.defaultShares ?? 1),
    };
  });
  return {
    id: expense.id,
    amount: money(expense.amount),
    currency: expense.currency,
    payerId: expense.payerId,
    splitMethod: expense.splitMethod,
    rows,
    title: expense.title ?? '',
    date: expense.date ?? '',
    category: expense.category ?? '',
    note: expense.note ?? '',
  };
}

function parsePercent(input: string): number | null {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(input.trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}

function parseShares(input: string): number | null {
  return /^[1-9]\d{0,8}$/.test(input.trim()) ? Number(input.trim()) : null;
}

export function evaluateDraft(draft: ExpenseDraft, ledger: ExpenseLedger, currencies: readonly Currency[]): DraftEvaluation {
  const currency = currencies.find((c) => c.code === draft.currency);
  const included = draft.rows.filter((r) => r.included);
  const empty = { expense: null, preview: draft.rows.map((r) => ({ memberId: r.memberId, amount: null })) };
  const amount = currency ? toMinorUnits(draft.amount.trim().replace(/,/g, ''), currency) : null;

  let values: (number | null)[] = [];
  if (draft.splitMethod === 'exact') values = included.map((r) => (currency ? toMinorUnits(r.exact.trim().replace(/,/g, '') || '0', currency) : null));
  else if (draft.splitMethod === 'percent') values = included.map((r) => parsePercent(r.percent || '0'));
  else if (draft.splitMethod === 'shares') values = included.map((r) => parseShares(r.shares));
  const sum = values.reduce<number>((t, v) => t + (v ?? 0), 0);
  const remaining = draft.splitMethod === 'exact' ? (amount ?? 0) - sum : draft.splitMethod === 'percent' ? 10000 - sum : null;

  if (amount === null || amount === 0) return { ...empty, error: 'AMOUNT_FORMAT', remaining };
  if (values.some((v) => v === null)) return { ...empty, error: 'SPLIT_VALUE_FORMAT', remaining };

  const expense: Expense = {
    id: draft.id,
    currency: draft.currency,
    amount,
    payerId: draft.payerId,
    splitMethod: draft.splitMethod,
    splits: included.map((r, i) => (draft.splitMethod === 'equal' ? { memberId: r.memberId } : { memberId: r.memberId, value: values[i]! })),
  };
  const memberIds = [...visibleMembers(ledger).map((m) => m.id), ...draft.rows.map((r) => r.memberId)];
  const error = validateExpense(expense, { memberIds, allowedCurrencies: allowedCurrencies(ledger) });
  if (error) return { ...empty, error, remaining };
  const shares = new Map(apportion(expense).map((s) => [s.memberId, s.amount]));
  return { expense, error: null, remaining, preview: draft.rows.map((r) => ({ memberId: r.memberId, amount: shares.get(r.memberId) ?? null })) };
}

export function expenseBody(draft: ExpenseDraft, expense: Expense) {
  const text = (s: string) => (s.trim() === '' ? null : s.trim());
  return {
    currency: expense.currency,
    amount: expense.amount,
    payerId: expense.payerId,
    splitMethod: expense.splitMethod,
    splits: expense.splits,
    title: text(draft.title),
    date: text(draft.date),
    category: text(draft.category),
    note: text(draft.note),
  };
}
