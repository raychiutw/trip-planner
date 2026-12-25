import { routes } from './routes';

const CONFLICTS = /^\/trip\/([^/]+)\/expense\/conflicts\/?$/;
const DEVELOPER_APP = /^\/developer\/apps\/([^/]+)\/edit\/?$/;
const OVER_TRIP = /^\/trip\/([^/]+)\/(?:edit|add-stop)\/?$/;
const LEGACY_ADD_STOP = /^\/trip\/([^/]+)\/(add-entry|add-custom-stop|stop\/0\/change-poi)\/?$/;
const PAGE_SHEETS: readonly RegExp[] = [/^\/trips\/new\/?$/, OVER_TRIP, CONFLICTS, DEVELOPER_APP];
const STOP_SHEET = /^\/trip\/([^/]+)\/stop\/(?!0\/)([^/]+)\/(edit|places|place-info|change-poi|move|copy)\/?$/;
const BACKGROUND_PATHS = /^\/(trips|map|expense|favorites|explore|bot|add-to-trip|trip)(\/|$)|^\/developer\/apps\/?$/;

export function isStopSheetPath(pathname: string): boolean {
  return STOP_SHEET.test(pathname);
}

export function isSheetPath(pathname: string): boolean {
  return PAGE_SHEETS.some((re) => re.test(pathname)) || isStopSheetPath(pathname);
}

export function staysInStopSheet(from: string, to: string): boolean {
  const a = STOP_SHEET.exec(from);
  const b = STOP_SHEET.exec(to);
  const moves = (action: string) => action === 'move' || action === 'copy';
  return !!a && !!b && a[1] === b[1] && a[2] === b[2] && moves(a[3]!) === moves(b[3]!);
}

export function canBeSheetBackground(pathname: string): boolean {
  return BACKGROUND_PATHS.test(pathname) && !isSheetPath(pathname) && !LEGACY_ADD_STOP.test(pathname) && !/\/print\/?$/.test(pathname);
}

export function defaultSheetBackground(pathname: string): string {
  if (CONFLICTS.test(pathname)) return pathname.replace(/\/conflicts\/?$/, '');
  if (DEVELOPER_APP.test(pathname)) return routes.developerApps();
  const tripId = (OVER_TRIP.exec(pathname) ?? STOP_SHEET.exec(pathname))?.[1];
  return tripId ? routes.tripsSelected(decodeURIComponent(tripId)) : routes.trips();
}

export function legacyAddStopTarget(pathname: string, search: string): string | null {
  const [, tripId, page] = LEGACY_ADD_STOP.exec(pathname) ?? [];
  if (!tripId) return null;
  const query = new URLSearchParams(search);
  return routes.tripAddStop(decodeURIComponent(tripId), {
    day: query.get('day'),
    tab: page === 'add-custom-stop' ? 'custom' : query.get('tab'),
  });
}
