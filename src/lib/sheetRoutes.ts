import { routes } from './routes';

const CONFLICTS = /^\/trip\/([^/]+)\/expense\/conflicts\/?$/;
const DEVELOPER_APP = /^\/developer\/apps\/([^/]+)\/edit\/?$/;
const SHEET_PATHS: readonly RegExp[] = [/^\/trips\/new\/?$/, /^\/trip\/([^/]+)\/edit\/?$/, CONFLICTS, DEVELOPER_APP];
const BACKGROUND_PATHS = /^\/(trips|map|expense|favorites|explore|bot|add-to-trip|trip)(\/|$)|^\/developer\/apps\/?$/;

/** 用視窗畫在前一個畫面上方的網址。 */
export function isSheetPath(pathname: string): boolean {
  return SHEET_PATHS.some((re) => re.test(pathname));
}

/** 視窗開著時，能留在下面的畫面（登入、帳號、列印等不行）。 */
export function canBeSheetBackground(pathname: string): boolean {
  return BACKGROUND_PATHS.test(pathname) && !isSheetPath(pathname) && !/\/print\/?$/.test(pathname);
}

/** 直接打開視窗網址時，下面要放的畫面。 */
export function defaultSheetBackground(pathname: string): string {
  if (CONFLICTS.test(pathname)) return pathname.replace(/\/conflicts\/?$/, '');
  if (DEVELOPER_APP.test(pathname)) return routes.developerApps();
  const tripId = /^\/trip\/([^/]+)\/edit\/?$/.exec(pathname)?.[1];
  return tripId ? routes.tripsSelected(decodeURIComponent(tripId)) : routes.trips();
}
