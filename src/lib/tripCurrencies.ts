import type { components } from '../api/schema';

export type ExpenseSettings = components['schemas']['ExpenseSettings'];
export type ExpenseSettingsPatch = components['schemas']['ExpenseSettingsPatch'];

export interface CurrencyDraft {
  homeCurrency: string;
  travelCurrencies: string[];
}

export type SettingsPatchResult =
  | { ok: true; patch: ExpenseSettingsPatch }
  | { ok: false; settlementCurrency: string };

type CurrencyCode = ExpenseSettingsPatch['homeCurrency'] & string;

export const DEFAULT_HOME_CURRENCY = 'TWD';

export function initialSettingsPatch(draft: CurrencyDraft): ExpenseSettingsPatch {
  return {
    expectedVersion: 0,
    ...(draft.homeCurrency !== DEFAULT_HOME_CURRENCY ? { homeCurrency: draft.homeCurrency as CurrencyCode } : {}),
    travelCurrencies: draft.travelCurrencies as CurrencyCode[],
  };
}

export function buildSettingsPatch(saved: ExpenseSettings, next: CurrencyDraft): SettingsPatchResult {
  const kept = new Set([next.homeCurrency, ...next.travelCurrencies]);
  if (saved.settlementCurrency && !kept.has(saved.settlementCurrency)) return { ok: false, settlementCurrency: saved.settlementCurrency };
  const patch: ExpenseSettingsPatch = { expectedVersion: saved.version };
  if (next.homeCurrency !== saved.homeCurrency) patch.homeCurrency = next.homeCurrency as CurrencyCode;
  if (next.travelCurrencies.join(',') !== saved.travelCurrencies.join(',')) patch.travelCurrencies = next.travelCurrencies as CurrencyCode[];
  const rates = Object.fromEntries(Object.entries(saved.rates).filter(([code]) => kept.has(code)));
  if (Object.keys(rates).length !== Object.keys(saved.rates).length) patch.rates = rates;
  return { ok: true, patch };
}

export function settingsSaveErrorMessage(code: string | null, payload: unknown, label: (code: string) => string): string {
  if (code === 'EXPENSE_CURRENCY_IN_USE') {
    const inUse = (payload as { error?: { currencies?: unknown } } | null)?.error?.currencies;
    const codes = Array.isArray(inUse) ? inUse.filter((c): c is string => typeof c === 'string') : [];
    return `${codes.map(label).join('、') || '這個幣別'} 已有支出或還款使用，不能移除。`;
  }
  if (code === 'STALE_ENTRY') return '幣別設定已被其他人更新，已改成顯示最新的設定，請再改一次。';
  return '幣別設定沒有存到，已回復成原本的設定。請稍後再試。';
}

export function currencyNotice(online: boolean, unconfirmed: boolean, canEdit: boolean): string | null {
  if (!online) return '幣別設定需要連線，恢復連線後才能修改。';
  if (!unconfirmed) return null;
  return canEdit ? '這趟行程還沒設定旅行幣別。以下依國家建議，確認後就能開始記帳。' : '這趟行程還沒設定旅行幣別，以下是依國家的建議。';
}
