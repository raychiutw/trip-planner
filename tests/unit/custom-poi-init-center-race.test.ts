/**
 * v2.32.1 fix — LocationPickerMap initialCenter race regression test。
 *
 * Bug context：ChangePoiPage 用 useGoogleMap
 * 一 mount 就鎖 initialCenter。原本 customDestinations 初值 []，render 跑
 * `<CustomPoiForm initialCenter={Tokyo-fallback}>`，等 fetch resolve 後 React
 * 重 render，但 useGoogleMap 不接受 dynamic center → 地圖永遠卡 Tokyo。
 *
 * Fix：初值改 null（區分「未載入」與「載入後 0 個」），render 等 destinations !== null
 * 才 mount CustomPoiForm。fetch fail 走 catch setDestinations([]) → fallback chain
 * 仍走 Tokyo 但至少 mount。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const CHANGE_POI_SRC = readFileSync(
  path.resolve(__dirname, '../../src/pages/ChangePoiPage.tsx'),
  'utf8',
);

describe('ChangePoiPage — destinations init null + render gate', () => {
  it('customDestinations 初值為 null（非 []）', () => {
    // 載入中為 null、失敗為 []、ready 為清單 —— 由 useTripDestinations 負責（行為見 use-trip-read.test.tsx）。
    expect(CHANGE_POI_SRC).toMatch(/const customDestinations = useTripDestinations<TripDestApiLite>\(tripId\)/);
  });

  it('fetch effect 改 mount-gated（不再 tab !== custom return）', () => {
    expect(CHANGE_POI_SRC).not.toMatch(/if \(!tripId \|\| tab !== 'custom'\) return/);
  });

  it('fetch catch fallback 標 [] 避免永遠卡 null', () => {
    // 失敗退回 [] 的行為由 useTripDestinations 的測試鎖住（use-trip-read.test.tsx）。
    expect(CHANGE_POI_SRC).toMatch(/useTripDestinations</);
  });

  it('<CustomPoiForm> render 等 customDestinations !== null', () => {
    expect(CHANGE_POI_SRC).toMatch(/tab === 'custom' && customDestinations !== null/);
  });

  it('未載入時顯 placeholder loading', () => {
    expect(CHANGE_POI_SRC).toContain('change-poi-custom-loading');
  });
});
