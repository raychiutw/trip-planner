import { routes } from './routes';

const CONFLICTS = /^\/trip\/([^/]+)\/expense\/conflicts\/?$/;
const OVER_TRIP = /^\/trip\/([^/]+)\/(?:edit|add-stop)\/?$/;
const LEGACY_ADD_STOP = /^\/trip\/([^/]+)\/(add-entry|add-custom-stop|stop\/0\/change-poi)\/?$/;
const SHEET_PATHS: readonly RegExp[] = [/^\/trips\/new\/?$/, OVER_TRIP, CONFLICTS];
const BACKGROUND_PATHS = /^\/(trips|map|expense|favorites|explore|bot|add-to-trip|trip)(\/|$)/;

/** 用視窗畫在前一個畫面上方的網址。 */
export function isSheetPath(pathname: string): boolean {
  return SHEET_PATHS.some((re) => re.test(pathname));
}

/** 視窗開著時，能留在下面的畫面（登入、帳號、列印等不行）。 */
export function canBeSheetBackground(pathname: string): boolean {
  return BACKGROUND_PATHS.test(pathname) && !isSheetPath(pathname) && !LEGACY_ADD_STOP.test(pathname) && !/\/print\/?$/.test(pathname);
}

/** 直接打開視窗網址時，下面要放的畫面。 */
export function defaultSheetBackground(pathname: string): string {
  if (CONFLICTS.test(pathname)) return pathname.replace(/\/conflicts\/?$/, '');
  const tripId = OVER_TRIP.exec(pathname)?.[1];
  return tripId ? routes.tripsSelected(decodeURIComponent(tripId)) : routes.trips();
}

/** 舊的新增停留點網址要轉到哪裡；日期與分頁照帶。不是舊網址時是 null。 */
export function legacyAddStopTarget(pathname: string, search: string): string | null {
  const [, tripId, page] = LEGACY_ADD_STOP.exec(pathname) ?? [];
  if (!tripId) return null;
  const query = new URLSearchParams(search);
  return routes.tripAddStop(decodeURIComponent(tripId), {
    day: query.get('day'),
    tab: page === 'add-custom-stop' ? 'custom' : query.get('tab'),
  });
}
