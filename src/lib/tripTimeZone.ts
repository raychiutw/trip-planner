import { tripCountryCodes } from './tripCountries';

const COUNTRY_TIMEZONE: Record<string, string> = {
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  TW: 'Asia/Taipei',
};

const TRIP_PREFIX_COUNTRY: Record<string, string> = {
  okinawa: 'JP',
  kyoto: 'JP',
  busan: 'KR',
  banqiao: 'TW',
};

export function resolveTripTimeZone(tripId: string | null | undefined, countries?: string | null): string | undefined {
  const prefixCountry = tripId ? TRIP_PREFIX_COUNTRY[tripId.split('-')[0] ?? ''] : undefined;
  if (prefixCountry) return COUNTRY_TIMEZONE[prefixCountry];
  const codes = tripCountryCodes(countries);
  return codes.length === 1 ? COUNTRY_TIMEZONE[codes[0]!] : undefined;
}
