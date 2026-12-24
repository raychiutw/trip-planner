/**
 * NewTripPage 的原始碼守門。畫面與流程由 form-header-actions-1559、new-trip-countries、
 * new-trip-currencies、destination-search-pages 走真的元件驗證，這裡只守「不該出現的欄位」與端點。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = readFileSync(
  path.resolve(__dirname, '../../src/pages/NewTripPage.tsx'),
  'utf-8',
);

describe('NewTripPage — wiring smoke (v2.33.48 round 7c)', () => {
  it('default export 是 NewTripPage', () => {
    expect(SRC).toMatch(/export default function NewTripPage\(\)/);
  });

  it('呼 useRequireAuth (auth gate)', () => {
    expect(SRC).toMatch(/useRequireAuth\(\)/);
  });

  it('POST /trips 是 create-trip endpoint', () => {
    expect(SRC).toMatch(/typedApiRaw\.post\(['"]\/api\/trips['"]/);
  });

  it('dateMode state 含 select + flexible 兩 option', () => {
    expect(SRC).toMatch(/'select'\s*\|\s*'flexible'/);
  });

  it('v2.31.36 migration 0068 dropped fields not present in write payload', () => {
    // selfDrive* and defaultTravelMode columns 已 DROPPED；本 page 不該再
    // 寫這些欄位（CLAUDE.md v2.31.36 + 2.30.0 history）。
    expect(SRC).not.toMatch(/['"]default_travel_mode['"]/);
    expect(SRC).not.toMatch(/['"]self_drive/);
  });

  it('v2.27.0+ trip schema: 不寫 entry_pois_version (caller 角度)', () => {
    // NewTripPage 只建空 trip，不該帶 entry POI / version 欄位
    expect(SRC).not.toMatch(/entry_pois_version/);
  });
});
