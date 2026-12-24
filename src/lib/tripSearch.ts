import { useSyncExternalStore } from 'react';
import { countryName, tripCountryCodes } from './tripCountries';

let query = '';
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function setTripSearch(next: string): void {
  if (next === query) return;
  query = next;
  subs.forEach((f) => f());
}

export function useTripSearch(): string {
  return useSyncExternalStore(subscribe, () => query, () => '');
}

export function tripMatchesSearch(trip: { name?: string; title?: string | null; countries?: string | null }, search: string): boolean {
  const q = search.trim().toLowerCase();
  return !q || [trip.title, trip.name, ...tripCountryCodes(trip.countries).map(countryName)].join(' ').toLowerCase().includes(q);
}
