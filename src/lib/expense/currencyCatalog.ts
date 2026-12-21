import { useEffect, useState } from 'react';
import type { components } from '../../api/schema';
import { typedApi, unwrap } from '../api/typed';

export type CatalogCurrency = components['schemas']['Currency'];

const STORAGE_KEY = 'tripline-currencies';
let memory: CatalogCurrency[] | null = null;
let inflight: Promise<CatalogCurrency[] | null> | null = null;

export function __resetCurrencyCatalog(): void {
  memory = null;
  inflight = null;
}

export function readCachedCurrencies(): CatalogCurrency[] | null {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    memory = Array.isArray(parsed) && parsed.length > 0 ? (parsed as CatalogCurrency[]) : null;
  } catch {
    memory = null;
  }
  return memory;
}

async function fetchCurrencies(): Promise<CatalogCurrency[]> {
  return unwrap(await typedApi.get('/api/currencies')).items;
}

export async function loadCurrencyCatalog(fetcher: () => Promise<CatalogCurrency[]> = fetchCurrencies): Promise<CatalogCurrency[] | null> {
  try {
    const items = await fetcher();
    memory = items;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* 存不進去時只留在記憶體 */ }
    return items;
  } catch {
    return readCachedCurrencies();
  }
}

export function useCurrencyCatalog(): CatalogCurrency[] | null {
  const [items, setItems] = useState<CatalogCurrency[] | null>(readCachedCurrencies);
  useEffect(() => {
    let cancelled = false;
    inflight ??= loadCurrencyCatalog();
    void inflight.then((next) => { if (!cancelled && next) setItems(next); });
    return () => { cancelled = true; };
  }, []);
  return items;
}
