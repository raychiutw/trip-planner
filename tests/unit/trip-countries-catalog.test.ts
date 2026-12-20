import { describe, expect, it } from 'vitest';
import { commonCountries, countryName, isTripCountry, parseTripCountries } from '../../src/lib/tripCountries';

const CURRENCIES = [
  { code: 'TWD', name: '新台幣', decimals: 0, countries: ['TW'] },
  { code: 'USD', name: '美元', decimals: 2, countries: ['US', 'GU'] },
  { code: 'FJD', name: '斐濟幣', decimals: 2, countries: ['FJ'] },
  { code: 'XUS', name: '測試', decimals: 0, countries: ['US'] },
];

describe('常去國家由幣別清單推導', () => {
  it('依幣別清單的順序列出每個國家一次', () => {
    expect(commonCountries(CURRENCIES)).toEqual(['TW', 'US', 'GU', 'FJ']);
  });

  it('幣別清單還沒載入時沒有常去國家', () => {
    expect(commonCountries(null)).toBeNull();
  });

  it('目的地的國家要在常去國家裡才算數；清單還沒載入時一律不算', () => {
    const known = commonCountries(CURRENCIES);
    expect(isTripCountry('fj', known)).toBe(true);
    expect(isTripCountry('JP', known)).toBe(false);
    expect(isTripCountry('TW', null)).toBe(false);
  });

  it('行程存的國家只檢查格式，不受常去國家清單限制', () => {
    expect(parseTripCountries('jp, FJ,x1,JP,')).toEqual(['JP', 'FJ']);
  });

  it('國家名稱用台灣慣用的寫法', () => {
    expect(countryName('JP')).toBe('日本');
    expect(countryName('KR')).toBe('韓國');
    expect(countryName('HK')).toBe('香港');
    expect(countryName('FJ')).toBe('斐濟');
  });
});
