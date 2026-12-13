import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { mapsUnavailableMessage } from '../../src/lib/mapsUnavailable';

const monthly = { error: { code: 'MAPS_QUOTA_EXHAUSTED', message: '本月查詢額度已用完', reason: 'monthly_limit', resumeAt: '2027-01-01T08:00:00.000Z', resumeDate: '2027-01-01' } };
const upstream = { error: { code: 'MAPS_QUOTA_EXHAUSTED', message: '查詢額度暫時用完，請稍後再試', reason: 'upstream_rate_limit', resumeAt: '2026-12-13T09:01:00.000Z', resumeDate: '2026-12-13' } };
const locked = { error: { code: 'MAPS_LOCKED', message: 'Google Maps 暫停' } };

async function apiError(body: unknown, status = 503): Promise<ApiError> {
  return ApiError.fromResponse(new Response(JSON.stringify(body), { status }));
}

describe('mapsUnavailableMessage', () => {
  it('每月額度用完：告訴使用者哪一天恢復', async () => {
    expect(mapsUnavailableMessage(await apiError(monthly))).toBe('本月查詢額度已用完，2027 年 1 月 1 日恢復');
  });

  it('暫時性額度用完：請稍後再試', async () => {
    expect(mapsUnavailableMessage(await apiError(upstream))).toBe('查詢額度暫時用完，請稍後再試');
  });

  it('手動停用：地圖查詢暫停中', async () => {
    expect(mapsUnavailableMessage(await apiError(locked))).toBe('地圖查詢暫停中，請稍後再試');
  });

  it('也接受 typedApiRaw 失敗結果的已解析 body', () => {
    expect(mapsUnavailableMessage({ ...monthly, error: { ...monthly.error, resumeDate: '2027-02-01' } })).toBe('本月查詢額度已用完，2027 年 2 月 1 日恢復');
    expect(mapsUnavailableMessage(locked)).toBe('地圖查詢暫停中，請稍後再試');
  });

  it('每月額度用完但缺恢復日期時不編造日期', () => {
    expect(mapsUnavailableMessage({ error: { code: 'MAPS_QUOTA_EXHAUSTED', reason: 'monthly_limit', resumeDate: 'soon' } })).toBe('本月查詢額度已用完，下個月恢復');
  });

  it('其他錯誤回 null，讓呼叫端沿用原本的文案', async () => {
    expect(mapsUnavailableMessage(await apiError({ error: { code: 'MAPS_UPSTREAM_FAILED' } }, 502))).toBeNull();
    expect(mapsUnavailableMessage(new Error('offline'))).toBeNull();
    expect(mapsUnavailableMessage('<html>')).toBeNull();
    expect(mapsUnavailableMessage(undefined)).toBeNull();
  });
});
