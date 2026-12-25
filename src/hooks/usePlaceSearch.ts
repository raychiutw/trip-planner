import { useRef, useState } from 'react';
import type { PoiSearchError } from './usePoiSearch';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import { regionToApiParam } from '../lib/maps/region';
import { mapsUnavailableMessage } from '../lib/mapsUnavailable';
import { normalizeSearchResults, type RegionOption } from '../lib/poiSearchHelpers';
import type { PoiSearchResult } from '../types/poi';

export interface PlaceSearch {
  status: 'idle' | 'unsent' | 'loading' | 'success' | 'error';
  results: PoiSearchResult[];
  error: PoiSearchError | null;
}

const IDLE: PlaceSearch = { status: 'idle', results: [], error: null };
const UNSENT: PlaceSearch = { ...IDLE, status: 'unsent' };
const LOADING: PlaceSearch = { ...IDLE, status: 'loading' };

async function searchPlaces(q: string, region: RegionOption): Promise<PlaceSearch> {
  const regionParam = regionToApiParam(region);
  try {
    const response = await typedApiRaw.get('/api/poi-search', { query: { q, limit: 20, ...(regionParam ? { region: regionParam } : {}) } });
    if (!response.ok) return { ...IDLE, status: 'error', error: { kind: 'http-error', message: mapsUnavailableMessage(response.error) } };
    return { ...IDLE, status: 'success', results: normalizeSearchResults(jsonData(response)) };
  } catch {
    return { ...IDLE, status: 'error', error: { kind: 'network-error', message: null } };
  }
}

export function usePlaceSearch(query: string, region: RegionOption) {
  const text = query.trim();
  const key = JSON.stringify([text, region]);
  const [searches, setSearches] = useState<Record<string, PlaceSearch>>({});
  const sent = useRef(new Set<string>());

  const submit = async () => {
    if (text.length < 2 || sent.current.has(key)) return;
    sent.current.add(key);
    setSearches((current) => ({ ...current, [key]: LOADING }));
    const found = await searchPlaces(text, region);
    if (found.status === 'error') sent.current.delete(key);
    setSearches((current) => ({ ...current, [key]: found }));
  };

  return { search: text.length < 2 ? IDLE : searches[key] ?? UNSENT, submitSearch: () => void submit() };
}
