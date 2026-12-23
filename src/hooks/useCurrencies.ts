import { useEffect, useState } from 'react';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import type { components } from '../api/schema';

export type CurrencyInfo = components['schemas']['Currency'];

let cached: CurrencyInfo[] | null = null;

export function __clearCurrenciesCache(): void {
  cached = null;
}

export function useCurrencies(): CurrencyInfo[] | null {
  const [items, setItems] = useState<CurrencyInfo[] | null>(cached);
  useEffect(() => {
    if (cached) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await typedApiRaw.get('/api/currencies');
        if (!res.ok) return;
        cached = jsonData(res).items;
        if (!cancelled) setItems(cached);
      } catch {
        return;
      }
    })();
    return () => { cancelled = true; };
  }, []);
  return items;
}
