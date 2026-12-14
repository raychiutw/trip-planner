/**
 * useRoute — cache + null-on-failure unit tests (post v2.23.0 google-maps-migration)
 *
 *  - Successful fetch → cache stored
 *  - Fetch failure → setResult(null) (no Haversine fallback per P11/T13)
 *  - cacheKey stable across coord precision noise
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import 'fake-indexeddb/auto';
import { useRoute, __internal, type Coord } from '../../src/hooks/useRoute';
import { getToasts, resetToasts } from '../../src/lib/toastBus';

const FROM: Coord = { lat: 26.2124, lng: 127.6792 };
const TO: Coord = { lat: 26.6933, lng: 127.8773 };

describe('useRoute', () => {
  beforeEach(() => {
    indexedDB.deleteDatabase('trip-planner-routes');
    vi.restoreAllMocks();
  });

  it('cacheKey is stable across coord precision noise', () => {
    const k1 = __internal.cacheKey({ lat: 26.212400001, lng: 127.67919999 }, TO);
    const k2 = __internal.cacheKey(FROM, TO);
    expect(k1).toBe(k2);
  });

  it('returns null when enabled=false', async () => {
    const { result } = renderHook(() => useRoute(FROM, TO, { enabled: false }));
    expect(result.current).toBeNull();
  });

  it('returns null when from or to is null', async () => {
    const { result } = renderHook(() => useRoute(null, TO));
    expect(result.current).toBeNull();
  });

  it('returns null on fetch error (no Haversine fallback per P11/T13)', async () => {
    // v2.33.106 T-3: 用 waitFor 等 fetch promise reject + hook setState 完成，
    // 取代 setTimeout(50) — CI 慢機可能 race；正常 < 50ms 也可能比 hook 完成更慢。
    const fetchMock = vi.fn().mockRejectedValue(new Error('network'));
    global.fetch = fetchMock;
    const { result } = renderHook(() => useRoute(FROM, TO));
    // 先等 fetch 被 call（hook effect 啟動）
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    // 再等 result settle 到 null（rejection 處理完成）
    await waitFor(() => expect(result.current).toBeNull());
  });

  it('returns null on backend 502/503 (MAPS_UPSTREAM_FAILED / MAPS_LOCKED)', async () => {
    // v2.33.106 T-3: 同上 — 用 waitFor 取代 setTimeout(50) race。
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'MAPS_LOCKED' } }), { status: 503, headers: { 'Content-Type': 'application/json' } }),
    );
    global.fetch = fetchMock;
    const { result } = renderHook(() => useRoute(FROM, TO));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(result.current).toBeNull());
  });

  it('returns polyline on successful fetch (Google Routes shape)', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        polyline: [[26.1, 127.5], [26.5, 127.9]],
        duration: 1200,
        distance: 55000,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
    const { result } = renderHook(() => useRoute(FROM, TO));
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.duration).toBe(1200);
    expect(result.current?.distance).toBe(55000);
    expect(result.current?.polyline).toHaveLength(2);
  });
});

describe('useRoute 地圖額度用完或手動停用時提示使用者', () => {
  let seq = 0;
  const fresh = (): Coord => ({ lat: 25 + ++seq / 100, lng: 121.5 });
  const quota = { error: { code: 'MAPS_QUOTA_EXHAUSTED', message: '本月查詢額度已用完', reason: 'monthly_limit', resumeAt: '2027-01-01T08:00:00.000Z', resumeDate: '2027-01-01' } };

  function respond(status: number, body: unknown) {
    return vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  }

  beforeEach(() => {
    resetToasts();
  });

  it('每月額度用完：以共用文案跳 toast，路線仍回 null', async () => {
    global.fetch = respond(503, quota);
    const [a, b] = [fresh(), fresh()];
    const { result } = renderHook(() => useRoute(a, b));

    await waitFor(() => expect(getToasts().map((t) => [t.message, t.type])).toEqual([['本月查詢額度已用完，1 月 1 日恢復', 'error']]));
    expect(result.current).toBeNull();
  });

  it('手動停用：以 server 文案跳 toast', async () => {
    global.fetch = respond(503, { error: { code: 'MAPS_LOCKED', message: '地圖查詢暫停中，請稍後再試' } });
    const [a, b] = [fresh(), fresh()];
    renderHook(() => useRoute(a, b));

    await waitFor(() => expect(getToasts().map((t) => t.message)).toEqual(['地圖查詢暫停中，請稍後再試']));
  });

  it('多段路線同時失敗只跳一次', async () => {
    const fetchMock = respond(503, quota);
    global.fetch = fetchMock;
    const [a, b, c] = [fresh(), fresh(), fresh()];
    renderHook(() => { useRoute(a, b); useRoute(b, c); });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(getToasts()).toHaveLength(1));
  });

  it('其他上游錯誤不跳 toast', async () => {
    const fetchMock = respond(502, { error: { code: 'MAPS_UPSTREAM_FAILED', message: '地圖服務暫時無法使用' } });
    global.fetch = fetchMock;
    const [a, b] = [fresh(), fresh()];
    const { result } = renderHook(() => useRoute(a, b));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(result.current).toBeNull());
    expect(getToasts()).toEqual([]);
  });
});
