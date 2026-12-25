import { useEffect, useState } from 'react';
import type { components } from '../../api/schema';
import { typedApi, unwrap } from '../api/typed';

export type CatalogCurrency = components['schemas']['Currency'];

const STORAGE_KEY = 'tripline-currencies';
const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;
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
    let loading = false;
    let delay = FIRST_RETRY_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (loading) return;
      loading = true;
      clearTimeout(timer);
      const request = (inflight ??= loadCurrencyCatalog());
      const next = await request;
      loading = false;
      if (!next && inflight === request) inflight = null;
      if (cancelled) return;
      if (next) {
        setItems(next);
        return;
      }
      timer = setTimeout(() => void load(), delay);
      delay = Math.min(delay * 2, MAX_RETRY_MS);
    };
    const retryNow = () => void load();
    retryNow();
    window.addEventListener('online', retryNow);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener('online', retryNow);
    };
  }, []);
  return items;
}
