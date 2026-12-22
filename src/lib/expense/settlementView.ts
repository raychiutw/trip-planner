import { apportion, settle, type Currency, type Settlement, type Transfer } from '../splitCore';
import type { ExpenseLedger } from './types';

export interface CurrencyTransfer extends Transfer {
  currency: string;
}

export interface MyPosition {
  byCurrency: { currency: string; net: number }[];
  combined: { currency: string; net: number } | null;
}

function memberIdsOf(ledger: ExpenseLedger): string[] {
  const ids = ledger.members.map((m) => m.id);
  const add = (id: string) => { if (!ids.includes(id)) ids.push(id); };
  for (const e of ledger.expenses) {
    add(e.payerId);
    for (const s of e.splits) add(s.memberId);
  }
  for (const r of ledger.repayments) {
    add(r.fromId);
    add(r.toId);
  }
  return ids;
}

export function ledgerSettlement(ledger: ExpenseLedger, currencies: readonly Currency[]): Settlement {
  const { homeCurrency, travelCurrencies, settlementCurrency, rates } = ledger.settings;
  const used = new Set([...ledger.expenses.map((e) => e.currency), ...ledger.repayments.map((r) => r.currency), ...(settlementCurrency ? [settlementCurrency] : [])]);
  const known = [...used].every((code) => currencies.some((c) => c.code === code));
  return settle({
    memberIds: memberIdsOf(ledger),
    expenses: ledger.expenses,
    repayments: ledger.repayments,
    currencies: [...currencies],
    settings: { homeCurrency, travelCurrencies, settlementCurrency: known ? settlementCurrency : null, rates },
  });
}

export function myPosition(ledger: ExpenseLedger, settlement: Settlement): MyPosition {
  const me = ledger.myMemberId;
  const byCurrency = settlement.byCurrency.map((c) => ({ currency: c.currency, net: c.balances.find((b) => b.memberId === me)?.net ?? 0 }));
  const combined = settlement.combined
    ? { currency: settlement.combined.currency, net: settlement.combined.balances.find((b) => b.memberId === me)?.net ?? 0 }
    : null;
  return { byCurrency, combined };
}

export function transfersFor(settlement: Settlement, memberId: string | null): CurrencyTransfer[] {
  return settlement.byCurrency.flatMap((c) => c.transfers
    .filter((t) => memberId === null || t.fromId === memberId || t.toId === memberId)
    .map((t) => ({ currency: c.currency, ...t })));
}

export function totalSpend(ledger: ExpenseLedger): { currency: string; amount: number }[] {
  const totals = new Map<string, number>();
  const order = [...ledger.settings.travelCurrencies, ledger.settings.homeCurrency];
  for (const e of ledger.expenses) totals.set(e.currency, (totals.get(e.currency) ?? 0) + e.amount);
  return [...totals.entries()]
    .sort(([a], [b]) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)) || a.localeCompare(b))
    .map(([currency, amount]) => ({ currency, amount }));
}

export interface MySpending {
  currency: string;
  paid: number;
  share: number;
}

export function mySpending(ledger: ExpenseLedger): MySpending[] {
  const me = ledger.myMemberId;
  if (!me) return [];
  const totals = new Map<string, MySpending>();
  for (const e of ledger.expenses) {
    const paid = e.payerId === me ? e.amount : 0;
    const share = apportion(e).find((s) => s.memberId === me)?.amount ?? 0;
    if (paid === 0 && share === 0) continue;
    const t = totals.get(e.currency) ?? { currency: e.currency, paid: 0, share: 0 };
    totals.set(e.currency, { currency: e.currency, paid: t.paid + paid, share: t.share + share });
  }
  const order = [...ledger.settings.travelCurrencies, ledger.settings.homeCurrency];
  const rank = (c: string) => (order.indexOf(c) === -1 ? 99 : order.indexOf(c));
  return [...totals.values()].sort((a, b) => rank(a.currency) - rank(b.currency) || a.currency.localeCompare(b.currency));
}
