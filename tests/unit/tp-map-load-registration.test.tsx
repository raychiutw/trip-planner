import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { mockJsApiLoader, setupGoogleMapsMock } from './__mocks__/google-maps';

vi.mock('@googlemaps/js-api-loader', () => mockJsApiLoader);

const apiFetchRaw = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
vi.mock('../../src/lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/lib/apiClient')>()),
  apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init),
}));

import TpMap from '../../src/components/trip/TpMap';
import { ApiError } from '../../src/lib/errors';

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function renderMap() {
  return render(<TpMap pins={[]} mode="overview" />);
}

beforeEach(() => {
  setupGoogleMapsMock();
  mockJsApiLoader.importLibrary.mockClear();
  apiFetchRaw.mockReset();
  vi.stubEnv('VITE_GOOGLE_MAPS_BROWSER_KEY', 'test-key');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('TpMap 載入前登記每月地圖額度', () => {
  it('登記成功才載入 Google 地圖', async () => {
    apiFetchRaw.mockResolvedValue(json(200, { allowed: true }));
    renderMap();

    await waitFor(() => expect(google.maps.Map).toHaveBeenCalledTimes(1));
    expect(apiFetchRaw).toHaveBeenCalledTimes(1);
    expect(apiFetchRaw.mock.calls[0]?.[0]).toBe('/maps/load');
    expect(apiFetchRaw.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(screen.queryByText('地圖暫停服務')).toBeNull();
  });

  it('本月額度用完：不載入地圖，顯示額度已用完與恢復日期', async () => {
    apiFetchRaw.mockResolvedValue(json(503, {
      error: {
        code: 'MAPS_QUOTA_EXHAUSTED',
        message: '本月查詢額度已用完',
        reason: 'monthly_limit',
        resumeAt: '2026-12-31T16:00:00.000Z',
        resumeDate: '2027-01-01',
      },
    }));
    renderMap();

    expect(await screen.findByText('本月地圖額度已用完，2027 年 1 月 1 日恢復；行程其他功能不受影響。')).toBeTruthy();
    expect(mockJsApiLoader.importLibrary).not.toHaveBeenCalled();
    expect(google.maps.Map).not.toHaveBeenCalled();
  });

  it('手動停用：不載入地圖，顯示查詢暫停中', async () => {
    apiFetchRaw.mockResolvedValue(json(503, { error: { code: 'MAPS_LOCKED', message: '地圖查詢暫停中，請稍後再試' } }));
    renderMap();

    expect(await screen.findByText('地圖查詢暫停中，請稍後再試；行程其他功能不受影響。')).toBeTruthy();
    expect(mockJsApiLoader.importLibrary).not.toHaveBeenCalled();
  });

  it('登記太頻繁：不載入地圖，請使用者稍後再試', async () => {
    apiFetchRaw.mockResolvedValue(json(429, { error: { code: 'RATE_LIMITED', message: 'too many' } }, { 'Retry-After': '3600' }));
    renderMap();

    expect(await screen.findByText('地圖載入太頻繁，請稍後再試；行程其他功能不受影響。')).toBeTruthy();
    expect(mockJsApiLoader.importLibrary).not.toHaveBeenCalled();
  });

  it('登記端點本身失敗（網路錯誤）：不載入地圖，顯示一般載入失敗', async () => {
    apiFetchRaw.mockRejectedValue(new ApiError('NET_TIMEOUT', 0));
    renderMap();

    expect(await screen.findByText('地圖載入失敗，請稍後再試；行程其他功能不受影響。')).toBeTruthy();
    expect(mockJsApiLoader.importLibrary).not.toHaveBeenCalled();
  });

  it('登記端點回非預期的伺服器錯誤：不載入地圖，顯示一般載入失敗', async () => {
    apiFetchRaw.mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }));
    renderMap();

    expect(await screen.findByText('地圖載入失敗，請稍後再試；行程其他功能不受影響。')).toBeTruthy();
    expect(mockJsApiLoader.importLibrary).not.toHaveBeenCalled();
  });
});
