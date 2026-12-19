import { describe, expect, it } from 'vitest';
import { buildSettingsPatch } from '../../src/lib/tripCurrencies';

const saved = {
  tripId: 't1',
  homeCurrency: 'TWD',
  travelCurrencies: ['JPY', 'EUR'],
  settlementCurrency: 'TWD',
  rates: { JPY: '0.21', EUR: '34.5' },
  version: 3,
  updatedAt: '2026-12-20T00:00:00Z',
};

describe('分帳設定的修改內容（#1848）', () => {
  it('移除旅行幣別時一併拿掉它的匯率，帶目前的 version', () => {
    expect(buildSettingsPatch(saved, { homeCurrency: 'TWD', travelCurrencies: ['JPY'] })).toEqual({
      ok: true,
      patch: { expectedVersion: 3, travelCurrencies: ['JPY'], rates: { JPY: '0.21' } },
    });
  });

  it('要移除的是結算幣別：不送出，回報是哪個幣別', () => {
    expect(buildSettingsPatch({ ...saved, settlementCurrency: 'EUR', rates: { TWD: '0.03', JPY: '0.006' } }, { homeCurrency: 'TWD', travelCurrencies: ['JPY'] }))
      .toEqual({ ok: false, settlementCurrency: 'EUR' });
  });

  it('改本國幣別：舊的本國幣別不再保留，匯率跟著拿掉', () => {
    expect(buildSettingsPatch({ ...saved, settlementCurrency: 'JPY', rates: { TWD: '4.7', EUR: '160' } }, { homeCurrency: 'USD', travelCurrencies: ['JPY', 'EUR'] })).toEqual({
      ok: true,
      patch: { expectedVersion: 3, homeCurrency: 'USD', rates: { EUR: '160' } },
    });
  });
});
