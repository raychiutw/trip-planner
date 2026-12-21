const NAME_OVERRIDES: Record<string, string> = { KR: '韓國', AE: '阿聯' };
const CODE = /^[A-Z]{2}$/;

let displayNames: Intl.DisplayNames | null | undefined;

function regionNames(): Intl.DisplayNames | null {
  if (displayNames === undefined) {
    try {
      displayNames = new Intl.DisplayNames(['zh-TW'], { type: 'region', style: 'short' });
    } catch {
      displayNames = null;
    }
  }
  return displayNames;
}

export function commonCountries(currencies: readonly { countries: readonly string[] }[] | null): string[] | null {
  if (!currencies) return null;
  return [...new Set(currencies.flatMap((c) => c.countries.map((code) => code.toUpperCase())))];
}

export function isTripCountry(code: string | null | undefined, known: readonly string[] | null): code is string {
  return !!code && !!known && known.includes(code.toUpperCase());
}

export function countryName(code: string): string {
  const upper = code.toUpperCase();
  if (NAME_OVERRIDES[upper]) return NAME_OVERRIDES[upper];
  try {
    return regionNames()?.of(upper) ?? upper;
  } catch {
    return upper;
  }
}

export function parseTripCountries(value: string | null | undefined): string[] {
  if (!value) return [];
  const codes = value.split(',').map((c) => c.trim().toUpperCase()).filter((c) => CODE.test(c));
  return [...new Set(codes)];
}

export function tripCountryCodes(value: string | null | undefined): string[] {
  return value ? parseTripCountries(value.replace(/[[\]"]/g, '')) : [];
}

export interface CountryChoices {
  added: readonly string[];
  removed: readonly string[];
}

export const NO_COUNTRY_CHOICES: CountryChoices = { added: [], removed: [] };

export function resolveTripCountries(base: readonly string[], fromDestinations: readonly string[], choices: CountryChoices): string[] {
  const suggested = fromDestinations.map((c) => c.toUpperCase());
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
