import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGoogleMap } from '../../src/hooks/useGoogleMap';

const calls = vi.hoisted(() => ({
  panTo: vi.fn(), setZoom: vi.fn(), setCenter: vi.fn(), fitBounds: vi.fn(),
}));
vi.mock('@googlemaps/js-api-loader', () => ({
  setOptions: vi.fn(),
  importLibrary: vi.fn(async () => ({
    Map: class { panTo = calls.panTo; setZoom = calls.setZoom; setCenter = calls.setCenter; fitBounds = calls.fitBounds; getZoom = () => 14; },
  })),
}));
vi.mock('../../src/lib/maps/mapLoad', () => ({ registerMapLoad: async () => undefined }));

async function ready(getInsets?: () => { top: number; bottom: number } | null) {
  const hook = renderHook(() => {
    const m = useGoogleMap({ getInsets });
    m.containerRef.current ??= document.createElement('div');
    return m;
  });
  await waitFor(() => expect(hook.result.current.map).not.toBeNull());
  return hook.result.current;
}

const worldY = (lat: number, zoom: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** zoom;
};
const PIN = { lat: 26.2124, lng: 127.6792 };

describe('地圖被上下疊層蓋住時的鏡頭', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_MAPS_BROWSER_KEY', 'test');
    vi.stubGlobal('google', { maps: {
      ControlPosition: {},
      LatLngBounds: class { extend() { return this; } },
    } });
    Object.values(calls).forEach((c) => c.mockReset());
  });

  it('自動縮放的邊距含上下疊層高度', async () => {
    const m = await ready(() => ({ top: 120, bottom: 140 }));
    act(() => m.fitBounds([PIN, { lat: 26.5, lng: 127.9 }]));
    const padding = calls.fitBounds.mock.calls[0]![1];
    expect(padding.top).toBeGreaterThanOrEqual(120 + 40);
    expect(padding.bottom).toBeGreaterThanOrEqual(140);
    expect(padding.left).toBeGreaterThanOrEqual(60);
    expect(padding.right).toBeGreaterThanOrEqual(60);
  });

  it('聚焦標記時落在沒被蓋住的範圍正中間', async () => {
    const m = await ready(() => ({ top: 120, bottom: 200 }));
    act(() => m.flyTo(PIN, 16));
    const target = calls.panTo.mock.calls[0]![0];
    expect(target.lng).toBe(PIN.lng);
    expect(worldY(target.lat, 16) - worldY(PIN.lat, 16)).toBeCloseTo((200 - 120) / 2, 1);
  });

  it('只有一個景點時同樣讓開疊層', async () => {
    const m = await ready(() => ({ top: 0, bottom: 100 }));
    act(() => m.fitBounds([PIN]));
    const target = calls.setCenter.mock.calls[0]![0];
    expect(worldY(target.lat, 14) - worldY(PIN.lat, 14)).toBeCloseTo(50, 1);
  });

  it('沒有疊層（桌機、其他地圖）時不變', async () => {
    const m = await ready(() => null);
    act(() => { m.flyTo(PIN, 16); m.fitBounds([PIN, { lat: 26.5, lng: 127.9 }]); });
    expect(calls.panTo).toHaveBeenCalledWith(PIN);
    expect(calls.fitBounds.mock.calls[0]![1]).toBe(40);
  });
});
