import { useCallback, useMemo } from 'react';
import TripCurrencyField, { currencyLabel, type TripCurrencyFieldProps } from './TripCurrencyField';
import type { CurrencyInfo } from '../../hooks/useCurrencies';
import { useTripExpenseSettings, type TripExpenseSettings } from '../../hooks/useTripExpenseSettings';
import { suggestTravelCurrencies } from '../../lib/splitCore';
import { currencyNotice } from '../../lib/tripCurrencies';

export interface TripCurrencySettings extends TripExpenseSettings {
  suggestion: string[];
}

export function useTripCurrencySettings(
  tripId: string | undefined,
  enabled: boolean,
  countries: readonly string[],
  currencies: readonly CurrencyInfo[] | null,
  onSaved?: () => void,
): TripCurrencySettings {
  const label = useCallback((code: string) => currencyLabel(code, currencies ?? []), [currencies]);
  const countriesKey = countries.join(',');
  const suggestion = useMemo(() => suggestTravelCurrencies(countriesKey ? countriesKey.split(',') : [], [...(currencies ?? [])], null), [countriesKey, currencies]);
  const settings = useTripExpenseSettings(tripId, enabled, label, suggestion, onSaved);
  return { ...settings, suggestion };
}

interface CurrencyEditing {
  state: TripCurrencySettings;
  currencies: readonly CurrencyInfo[] | null;
  canEdit: boolean;
  online: boolean;
}

/** 分帳頁的區塊與行程表單的「旅行幣別」共用：什麼時候唯讀、停用、要先確認。還沒載入時是 null。 */
export function currencyFieldProps({ state, currencies, canEdit, online }: CurrencyEditing): Omit<TripCurrencyFieldProps, 'rowClassName' | 'footnote'> | null {
  if (!currencies || !state.draft) return null;
  return {
    currencies,
    value: state.draft,
    suggested: state.unconfirmed ? state.suggestion : [],
    onChange: canEdit ? (next) => void state.save(next) : undefined,
    disabled: state.saving || !online,
    notice: currencyNotice(online, state.unconfirmed, canEdit),
    error: state.error,
    onConfirm: canEdit && state.unconfirmed ? () => void state.confirm() : undefined,
  };
}

export default function TripCurrencySection({ rowClassName, footnote, ...editing }: CurrencyEditing & { rowClassName: string; footnote?: string }) {
  const field = currencyFieldProps(editing);
  return field && <TripCurrencyField rowClassName={rowClassName} footnote={footnote} {...field} />;
}
