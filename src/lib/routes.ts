/**
 * Route constants — single source of truth for in-app paths.
 *
 * Usage:
 *   import { routes } from '../lib/routes';
 *   navigate(routes.tripEdit(tripId));
 *   navigate(routes.tripsSelected(tripId));
 */

export const routes = {
  // Top-level
  trips: () => '/trips',
  tripsNew: () => '/trips/new',
  tripsSelected: (tripId: string) => `/trips?selected=${encodeURIComponent(tripId)}`,
  tripSort: (tripId: string) => `/trips?selected=${encodeURIComponent(tripId)}&sort=1`,
  trip: (tripId: string) => `/trip/${encodeURIComponent(tripId)}`,
  tripEdit: (tripId: string) => `/trip/${encodeURIComponent(tripId)}/edit`,
  tripCollab: (tripId: string) => `/trip/${encodeURIComponent(tripId)}/collab`,
  tripHealth: (tripId: string) => `/trip/${encodeURIComponent(tripId)}/health`,
  tripNotes: (tripId: string, section?: string) => `/trip/${encodeURIComponent(tripId)}/notes${section ? `/${section}` : ''}`,
  tripHistory: (tripId: string) => `/trip/${encodeURIComponent(tripId)}/history`,
  tripShare: (tripId: string) => `/trip/${encodeURIComponent(tripId)}/share`,
  tripPrint: (tripId: string) => `/trip/${encodeURIComponent(tripId)}/print`,
  tripMap: (tripId: string) => `/trip/${encodeURIComponent(tripId)}/map`,
  tripSyncConflicts: (tripId: string) => `/trip/${encodeURIComponent(tripId)}/expense/conflicts`,
  tripAddStop: (tripId: string, open: { day?: string | null; tab?: string | null } = {}) => {
    const query = new URLSearchParams(Object.entries(open).filter((pair): pair is [string, string] => !!pair[1])).toString();
    return `/trip/${encodeURIComponent(tripId)}/add-stop${query && `?${query}`}`;
  },
  tripStopAction: (tripId: string, entryId: number, action: 'copy' | 'move') =>
    `/trip/${encodeURIComponent(tripId)}/stop/${entryId}/${action}`,
  tripStopSheet: (tripId: string, entryId: number, page: 'edit' | 'places' | 'place-info' | 'change-poi') =>
    `/trip/${encodeURIComponent(tripId)}/stop/${entryId}/${page}`,

  // Auth
  login: () => '/login',
  signup: () => '/signup',

  // Account / settings
  account: () => '/account',
  accountAppearance: () => '/account/appearance',
  settingsConnectedApps: () => '/settings/connected-apps',
  accountAccessTokens: () => '/account/access-tokens',
  settingsSessions: () => '/settings/sessions',

  // Developer
  developerApps: () => '/developer/apps',
  developerAppNew: () => '/developer/apps/new',
  developerAppEdit: (clientId: string) => `/developer/apps/${encodeURIComponent(clientId)}/edit`,

  // Other top-level
  bot: () => '/bot',
  botConnect: (from?: string) => (from ? `/bot/connect?from=${encodeURIComponent(from)}` : '/bot/connect'),
  map: () => '/map',
  explore: () => '/explore',
} as const;

export function viewedDay(): string | null {
  return /^#day(\d+)$/.exec(window.location.hash)?.[1] ?? null;
}

/**
 * Validate an untrusted `?returnTo=` / `?next=` style redirect target.
 * v2.33.38 round 3: previously no shared helper, each callsite did ad-hoc
 * checks. Centralizing here prevents open-redirect bugs:
 *   - Reject empty / non-string input.
 *   - Reject protocol-relative `//evil.com`（會打到不同 host）。
 *   - Reject absolute URL `https://evil.com` (would leave the SPA).
 *   - Accept only same-origin path starting with `/path`.
 *
 * Returns the safe path, or `fallback` (default `/trips`).
 */
export function safeReturnTo(raw: unknown, fallback = '/trips'): string {
  if (typeof raw !== 'string' || !raw) return fallback;
  // 拒 protocol-relative `//host` 與 absolute URL `https://host`
  if (raw.startsWith('//')) return fallback;
  if (!raw.startsWith('/')) return fallback;
  // backslash variants (Safari) - reject
  if (raw.includes('\\')) return fallback;
  return raw;
}

export const stopOnTripPage = ({ tripId, entryId }: { tripId: string; entryId: number }): [string, { state: { scrollAnchor: string } }] => [
  `${routes.tripsSelected(tripId)}&focus=${entryId}`,
  { state: { scrollAnchor: `entry-${entryId}` } },
];
