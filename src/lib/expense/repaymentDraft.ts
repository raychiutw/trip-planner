import { formatMinorUnits, toMinorUnits, validateRepayment, type Currency, type Repayment, type RepaymentError } from '../splitCore';
import { allowedCurrencies, defaultCurrency, visibleMembers } from './expenseDraft';
import type { ExpenseLedger, LedgerRepayment } from './types';

export interface RepaymentDraft {
  id: string;
  fromId: string;
  toId: string;
  amount: string;
  currency: string;
  date: string;
  note: string;
}

export interface RepaymentSuggestion {
  fromId: string;
  toId: string;
  currency: string;
  amount: number;
}

export type RepaymentDraftError = RepaymentError | 'AMOUNT_FORMAT' | 'DATE_MISSING';

export function newRepaymentDraft(ledger: ExpenseLedger, id: string, today: string, currencies: readonly Currency[], suggestion: RepaymentSuggestion | null): RepaymentDraft {
  if (suggestion) {
    const currency = currencies.find((c) => c.code === suggestion.currency);
    return {
      id,
      fromId: suggestion.fromId,
      toId: suggestion.toId,
      currency: suggestion.currency,
      amount: currency && suggestion.amount > 0 ? formatMinorUnits(suggestion.amount, currency) : '',
      date: today,
      note: '',
    };
  }
  const members = visibleMembers(ledger);
  const fromId = members.some((m) => m.id === ledger.myMemberId) ? ledger.myMemberId! : members[0]?.id ?? '';
  const toId = members.find((m) => m.id !== fromId)?.id ?? '';
  return { id, fromId, toId, currency: defaultCurrency(ledger), amount: '', date: today, note: '' };
}

export function draftFromRepayment(repayment: LedgerRepayment, currencies: readonly Currency[]): RepaymentDraft {
  const currency = currencies.find((c) => c.code === repayment.currency);
  return {
    id: repayment.id,
    fromId: repayment.fromId,
    toId: repayment.toId,
    currency: repayment.currency,
    amount: currency ? formatMinorUnits(repayment.amount, currency) : String(repayment.amount),
    date: repayment.date ?? '',
    note: repayment.note ?? '',
  };
}

export function evaluateRepayment(draft: RepaymentDraft, ledger: ExpenseLedger, currencies: readonly Currency[]): { repayment: Repayment | null; error: RepaymentDraftError | null } {
  const currency = currencies.find((c) => c.code === draft.currency);
  const amount = currency ? toMinorUnits(draft.amount.trim().replace(/,/g, ''), currency) : null;
  if (draft.fromId && draft.fromId === draft.toId) return { repayment: null, error: 'SAME_MEMBER' };
  if (amount === null || amount <= 0) return { repayment: null, error: 'AMOUNT_FORMAT' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return { repayment: null, error: 'DATE_MISSING' };
  const repayment: Repayment = { id: draft.id, currency: draft.currency, amount, fromId: draft.fromId, toId: draft.toId };
  const error = validateRepayment(repayment, { memberIds: ledger.members.map((m) => m.id), allowedCurrencies: allowedCurrencies(ledger) });
  return error ? { repayment: null, error } : { repayment, error: null };
}

export function repaymentBody(draft: RepaymentDraft, repayment: Repayment) {
  const note = draft.note.trim();
  return { currency: repayment.currency, amount: repayment.amount, fromId: repayment.fromId, toId: repayment.toId, date: draft.date, note: note === '' ? null : note };
}
