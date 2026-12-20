import { useCallback, useEffect, useMemo, useState } from 'react';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import { buildSettingsPatch, settingsSaveErrorMessage, type CurrencyDraft, type ExpenseSettings } from '../lib/tripCurrencies';

export interface TripExpenseSettings {
  settings: ExpenseSettings | null;
  loadError: boolean;
  draft: CurrencyDraft | null;
  saving: boolean;
  error: string | null;
  unconfirmed: boolean;
  confirm: () => Promise<void>;
  save: (next: CurrencyDraft) => Promise<void>;
  reload: () => Promise<void>;
}

export function useTripExpenseSettings(tripId: string | undefined, enabled: boolean, label: (code: string) => string, suggestion: readonly string[], onSaved?: () => void): TripExpenseSettings {
  const [settings, setSettings] = useState<ExpenseSettings | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [pending, setPending] = useState<CurrencyDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localDraft, setLocalDraft] = useState<CurrencyDraft | null>(null);
  const unconfirmed = settings?.version === 0;

  const reload = useCallback(async () => {
    if (!tripId) return;
    try {
      const res = await typedApiRaw.get('/api/trips/{id}/expense-settings', { path: { id: tripId } });
      if (!res.ok) throw new Error(String(res.status));
      setSettings(jsonData(res));
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [tripId]);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  const persist = useCallback(async (next: CurrencyDraft) => {
    if (!tripId || !settings || saving) return;
    const built = buildSettingsPatch(settings, next);
    if (!built.ok) {
      setError(`${label(built.settlementCurrency)} 是合併結算用的結算幣別，請先到分帳「⋯」選單的「幣別與匯率」改結算幣別再移除。`);
      return;
    }
    setError(null);
    setPending(next);
    setSaving(true);
    try {
      const body = settings.version === 0 ? { ...built.patch, travelCurrencies: built.patch.travelCurrencies ?? [] } : built.patch;
      const res = await typedApiRaw.patch('/api/trips/{id}/expense-settings', { path: { id: tripId }, body });
      if (res.ok) {
        setSettings(jsonData(res));
        setLocalDraft(null);
        onSaved?.();
      } else {
        const err = ApiError.fromResult(res);
        setError(settingsSaveErrorMessage(err.code, err.payload, label));
        if (err.code === 'STALE_ENTRY') await reload();
      }
    } catch {
      setError(settingsSaveErrorMessage(null, null, label));
    } finally {
      setPending(null);
      setSaving(false);
    }
  }, [tripId, settings, saving, label, reload, onSaved]);

  const draft = useMemo<CurrencyDraft | null>(() => pending ?? (!settings ? null : unconfirmed
    ? localDraft ?? { homeCurrency: settings.homeCurrency, travelCurrencies: suggestion.filter((c) => c !== settings.homeCurrency) }
    : { homeCurrency: settings.homeCurrency, travelCurrencies: settings.travelCurrencies }), [pending, settings, unconfirmed, localDraft, suggestion]);

  const save = useCallback(async (next: CurrencyDraft) => {
    if (unconfirmed) {
      setError(null);
      setLocalDraft(next);
      return;
    }
    await persist(next);
  }, [unconfirmed, persist]);

  const confirm = useCallback(async () => {
    if (draft) await persist(draft);
  }, [draft, persist]);

  return { settings, loadError, draft, saving, error, unconfirmed, confirm, save, reload };
}
