import { useMemo } from 'react';
import { useLocalLedger } from './useLocalLedger';
import { useCurrencyCatalog, type CatalogCurrency } from '../lib/expense/currencyCatalog';
import { totalSpend } from '../lib/expense/settlementView';
import { formatMoney } from '../lib/expense/money';
import type { ExpenseLedger } from '../lib/expense/types';

export function tripSpentText(ledger: ExpenseLedger, currencies: readonly CatalogCurrency[]): string {
  const totals = totalSpend(ledger);
  const first = totals[0];
  if (!first) return formatMoney(0, ledger.settings.homeCurrency, currencies);
  const text = formatMoney(first.amount, first.currency, currencies);
  return totals.length > 1 ? `${text} 等` : text;
}

export function useTripSpent(userId: string | null | undefined, tripId: string | undefined): string | null {
  const ledgerState = useLocalLedger(userId, tripId);
  const currencies = useCurrencyCatalog();
  return useMemo(() => {
    if (ledgerState.status !== 'ready' || !ledgerState.ledger || !currencies) return null;
    return tripSpentText(ledgerState.ledger, currencies);
  }, [ledgerState.status, ledgerState.ledger, currencies]);
}
