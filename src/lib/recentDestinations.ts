import { lsGet, lsSet } from './localStorage';

const KEY = 'tripline:newtrip:recent-dests';
const MAX = 5;

export function loadRecentDestinations(): string[] {
  const raw = lsGet<string[]>(KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter((s) => typeof s === 'string').slice(0, MAX);
}

export function rememberDestination(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return;
  lsSet(KEY, [trimmed, ...loadRecentDestinations().filter((d) => d !== trimmed)].slice(0, MAX));
}
