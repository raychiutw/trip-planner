import { describe, it, expect } from 'vitest';
import { tripCountdown, countdownText } from '../../src/lib/tripCountdown';
import { resolveTripTimeZone } from '../../src/lib/tripTimeZone';

const OKINAWA = { startDate: '2026-07-01', endDate: '2026-07-05', timeZone: 'Asia/Tokyo' };

describe('tripCountdown', () => {
  it('出發前：還有幾天', () => {
    const c = tripCountdown(OKINAWA, new Date('2026-06-19T03:00:00Z'));
    expect(c).toEqual({ kind: 'upcoming', days: 12 });
    expect(countdownText(c!)).toEqual({ label: '出發倒數', value: '12 天' });
  });

  it('出發前一天：1 天', () => {
    expect(tripCountdown(OKINAWA, new Date('2026-06-30T12:00:00+09:00'))).toEqual({ kind: 'upcoming', days: 1 });
  });

  it('出發當天：第 1 天，不是 0 天', () => {
    const c = tripCountdown(OKINAWA, new Date('2026-07-01T00:05:00+09:00'));
    expect(c).toEqual({ kind: 'ongoing', day: 1 });
    expect(countdownText(c!)).toEqual({ label: '行程中', value: '第 1 天' });
  });

  it('行程中：第 N 天', () => {
    expect(countdownText(tripCountdown(OKINAWA, new Date('2026-07-03T15:00:00+09:00'))!).value).toBe('第 3 天');
  });

  it('最後一天仍在行程中', () => {
    expect(tripCountdown(OKINAWA, new Date('2026-07-05T23:59:00+09:00'))).toEqual({ kind: 'ongoing', day: 5 });
  });

  it('結束後：已結束，不出現負數', () => {
    const c = tripCountdown(OKINAWA, new Date('2026-07-06T00:01:00+09:00'));
    expect(c).toEqual({ kind: 'ended' });
    expect(countdownText(c!)).toEqual({ label: '行程', value: '已結束' });
  });

  it('跨時區：以行程時區的日期為準，不看裝置所在地', () => {
    const taipeiLateNight = new Date('2026-06-30T23:30:00+08:00');
    expect(tripCountdown(OKINAWA, taipeiLateNight)).toEqual({ kind: 'ongoing', day: 1 });
    expect(tripCountdown({ ...OKINAWA, timeZone: 'Asia/Taipei' }, taipeiLateNight)).toEqual({ kind: 'upcoming', days: 1 });
  });

  it('跨時區：時區在 UTC 以西時，同一瞬間還是前一天', () => {
    const trip = { startDate: '2026-07-01', endDate: '2026-07-05', timeZone: 'America/Los_Angeles' };
    expect(tripCountdown(trip, new Date('2026-07-01T05:00:00Z'))).toEqual({ kind: 'upcoming', days: 1 });
  });

  it('單日行程沒有結束日：當天是第 1 天，隔天已結束', () => {
    const trip = { startDate: '2026-07-01', endDate: null, timeZone: 'Asia/Tokyo' };
    expect(tripCountdown(trip, new Date('2026-07-01T10:00:00+09:00'))).toEqual({ kind: 'ongoing', day: 1 });
    expect(tripCountdown(trip, new Date('2026-07-02T10:00:00+09:00'))).toEqual({ kind: 'ended' });
  });

  it('沒有出發日或日期格式不對：不顯示倒數', () => {
    expect(tripCountdown({ startDate: null, endDate: null }, new Date())).toBeNull();
    expect(tripCountdown({ startDate: '7/1', endDate: null }, new Date())).toBeNull();
  });

  it('時區名稱無效時退回裝置日期，不丟例外', () => {
    const now = new Date(2026, 5, 29, 12, 0, 0);
    expect(tripCountdown({ ...OKINAWA, timeZone: 'Not/AZone' }, now)).toEqual({ kind: 'upcoming', days: 2 });
  });

  it('與 App 同一組案例：閏年 2 月底', () => {
    const trip = { startDate: '2028-03-01', endDate: '2028-03-03', timeZone: 'Asia/Tokyo' };
    expect(tripCountdown(trip, new Date('2028-02-28T12:00:00+09:00'))).toEqual({ kind: 'upcoming', days: 2 });
  });

  it('與 App 同一組案例：同一瞬間在不同行程時區', () => {
    const instant = new Date('2026-06-30T15:30:00Z');
    expect(tripCountdown(OKINAWA, instant)).toEqual({ kind: 'ongoing', day: 1 });
    expect(tripCountdown({ ...OKINAWA, timeZone: 'Asia/Taipei' }, instant)).toEqual({ kind: 'upcoming', days: 1 });
    const lastNight = new Date('2026-07-05T15:00:00Z');
    expect(tripCountdown({ ...OKINAWA, timeZone: 'Asia/Seoul' }, lastNight)).toEqual({ kind: 'ended' });
    expect(tripCountdown({ ...OKINAWA, timeZone: 'Asia/Taipei' }, lastNight)).toEqual({ kind: 'ongoing', day: 5 });
  });
});

describe('resolveTripTimeZone', () => {
  it('tripId 前綴優先', () => {
    expect(resolveTripTimeZone('okinawa-trip-2026-Ray', null)).toBe('Asia/Tokyo');
    expect(resolveTripTimeZone('busan-x', 'TW')).toBe('Asia/Seoul');
  });

  it('前綴不認得時，只有一國就用該國時區', () => {
    expect(resolveTripTimeZone('abc123', 'jp')).toBe('Asia/Tokyo');
    expect(resolveTripTimeZone('abc123', '["KR"]')).toBe('Asia/Seoul');
    expect(resolveTripTimeZone('abc123', 'TW')).toBe('Asia/Taipei');
  });

  it('多國、沒有國家或不認得的國家：未知', () => {
    expect(resolveTripTimeZone('abc123', 'JP,KR')).toBeUndefined();
    expect(resolveTripTimeZone('abc123', null)).toBeUndefined();
    expect(resolveTripTimeZone('abc123', 'FR')).toBeUndefined();
    expect(resolveTripTimeZone(null, null)).toBeUndefined();
  });
});
