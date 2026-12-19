export const TRIP_COUNTRIES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'TW', name: '台灣' },
  { code: 'JP', name: '日本' },
  { code: 'KR', name: '韓國' },
  { code: 'HK', name: '香港' },
  { code: 'MO', name: '澳門' },
  { code: 'CN', name: '中國' },
  { code: 'TH', name: '泰國' },
  { code: 'VN', name: '越南' },
  { code: 'SG', name: '新加坡' },
  { code: 'MY', name: '馬來西亞' },
  { code: 'PH', name: '菲律賓' },
  { code: 'ID', name: '印尼' },
  { code: 'KH', name: '柬埔寨' },
  { code: 'US', name: '美國' },
  { code: 'GU', name: '關島' },
  { code: 'MP', name: '北馬利安納群島' },
  { code: 'PW', name: '帛琉' },
  { code: 'CA', name: '加拿大' },
  { code: 'AU', name: '澳洲' },
  { code: 'NZ', name: '紐西蘭' },
  { code: 'DE', name: '德國' },
  { code: 'FR', name: '法國' },
  { code: 'IT', name: '義大利' },
  { code: 'ES', name: '西班牙' },
  { code: 'NL', name: '荷蘭' },
  { code: 'BE', name: '比利時' },
  { code: 'AT', name: '奧地利' },
  { code: 'PT', name: '葡萄牙' },
  { code: 'GR', name: '希臘' },
  { code: 'FI', name: '芬蘭' },
  { code: 'IE', name: '愛爾蘭' },
  { code: 'LU', name: '盧森堡' },
  { code: 'SK', name: '斯洛伐克' },
  { code: 'SI', name: '斯洛維尼亞' },
  { code: 'EE', name: '愛沙尼亞' },
  { code: 'LV', name: '拉脫維亞' },
  { code: 'LT', name: '立陶宛' },
  { code: 'MT', name: '馬爾他' },
  { code: 'CY', name: '賽普勒斯' },
  { code: 'HR', name: '克羅埃西亞' },
  { code: 'GB', name: '英國' },
  { code: 'CH', name: '瑞士' },
  { code: 'CZ', name: '捷克' },
  { code: 'HU', name: '匈牙利' },
  { code: 'DK', name: '丹麥' },
  { code: 'SE', name: '瑞典' },
  { code: 'NO', name: '挪威' },
  { code: 'IS', name: '冰島' },
  { code: 'TR', name: '土耳其' },
  { code: 'AE', name: '阿聯' },
  { code: 'IN', name: '印度' },
  { code: 'MN', name: '蒙古' },
];

const NAMES = new Map(TRIP_COUNTRIES.map((c) => [c.code, c.name]));

export function isTripCountry(code: string | null | undefined): code is string {
  return !!code && NAMES.has(code.toUpperCase());
}

export function countryName(code: string): string {
  return NAMES.get(code.toUpperCase()) ?? code;
}

export function parseTripCountries(value: string | null | undefined): string[] {
  if (!value) return [];
  const codes = value.split(',').map((c) => c.trim().toUpperCase()).filter((c) => NAMES.has(c));
  return [...new Set(codes)];
}

export interface CountryChoices {
  added: readonly string[];
  removed: readonly string[];
}

export const NO_COUNTRY_CHOICES: CountryChoices = { added: [], removed: [] };

export function resolveTripCountries(base: readonly string[], fromDestinations: readonly (string | null | undefined)[], choices: CountryChoices): string[] {
  const suggested = fromDestinations.filter(isTripCountry).map((c) => c.toUpperCase());
  const all = [...new Set([...base, ...suggested, ...choices.added])];
  return all.filter((c) => !choices.removed.includes(c));
}

export function addCountry(choices: CountryChoices, code: string): CountryChoices {
  return {
    added: choices.added.includes(code) ? choices.added : [...choices.added, code],
    removed: choices.removed.filter((c) => c !== code),
  };
}

export function removeCountry(choices: CountryChoices, code: string): CountryChoices {
  return {
    added: choices.added.filter((c) => c !== code),
    removed: choices.removed.includes(code) ? choices.removed : [...choices.removed, code],
  };
}
