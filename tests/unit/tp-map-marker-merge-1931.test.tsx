import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapPin } from '../../src/lib/mapTypes';

type LatLng = { lat: number; lng: number };

class FakeMap {
  zoom = 13;
  center: LatLng = { lat: 0, lng: 0 };
  private listeners = new Map<string, Set<() => void>>();
  addListener(name: string, fn: () => void) {
    const set = this.listeners.get(name) ?? new Set();
    this.listeners.set(name, set.add(fn));
    return { remove: () => set.delete(fn) };
  }
  getZoom() { return this.zoom; }
  setZoom(z: number) { this.zoom = z; }
  panTo(c: LatLng) { this.center = c; }
  setCenter(c: LatLng) { this.center = c; }
  fitBounds() {}
  idle() { this.listeners.get('idle')?.forEach((fn) => fn()); }
}

class FakeMarker {
  static all: FakeMarker[] = [];
  map: FakeMap | null = null;
  position!: LatLng;
  content!: HTMLElement;
  title = '';
  zIndex: number | null = null;
  gmpClickable = false;
  private clicks = new Set<() => void>();
  constructor(opts: Partial<FakeMarker>) {
    Object.assign(this, opts);
    FakeMarker.all.push(this);
  }
  addListener(_name: string, fn: () => void) {
    this.clicks.add(fn);
    return { remove: () => this.clicks.delete(fn) };
  }
  click() { this.clicks.forEach((fn) => fn()); }
}

let map: FakeMap;
vi.mock('@googlemaps/js-api-loader', () => ({
  setOptions: vi.fn(),
  importLibrary: vi.fn(async () => ({ Map: function Map() { return map; } })),
}));
vi.mock('../../src/lib/maps/mapLoad', () => ({
  registerMapLoad: async () => undefined,
  MapLoadBlockedError: class extends Error {},
}));
vi.mock('../../src/hooks/useRoute', () => ({ useRoute: () => null }));

import TpMap from '../../src/components/trip/TpMap';

const pin = (id: number, lat: number, lng: number, index = id): MapPin =>
  ({ id, type: 'entry', index, title: `景點${id}`, lat, lng, sortOrder: index });

const NEAR = [pin(1, 25.033, 121.565), pin(2, 25.0332, 121.5652), pin(3, 25.2, 121.8)];
const SAME = [pin(1, 25.033, 121.565), pin(2, 25.033, 121.565), pin(3, 25.033, 121.565), pin(4, 25.2, 121.8)];

const shown = () => FakeMarker.all.filter((m) => m.map !== null);
const byTitle = (title: string) => shown().find((m) => m.title === title);
const zoomTo = (z: number) => act(() => { map.zoom = z; map.idle(); });

async function open(props: Partial<React.ComponentProps<typeof TpMap>> & { pins: MapPin[] }) {
  const element = (extra = {}) => <TpMap mode="overview" fitOnce {...props} {...extra} />;
  const view = render(element());
  await waitFor(() => expect(shown().length).toBeGreaterThan(0));
  return { update: (extra: Partial<React.ComponentProps<typeof TpMap>>) => view.rerender(element(extra)) };
}

beforeEach(() => {
  map = new FakeMap();
  FakeMarker.all = [];
  vi.stubEnv('VITE_GOOGLE_MAPS_BROWSER_KEY', 'test');
  vi.stubGlobal('google', { maps: {
    ControlPosition: {},
    LatLngBounds: class { extend() { return this; } },
    event: { trigger: () => undefined },
    marker: { AdvancedMarkerElement: FakeMarker },
  } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('地圖標記太近時合併（#1931）', () => {
  it('縮小時重疊的停留點合併成一顆並顯示數量，放大後分開', async () => {
    await open({ pins: NEAR });
    await zoomTo(12);
    expect(shown()).toHaveLength(2);
    expect(byTitle('2 個停留點')?.content.textContent).toBe('2');
    expect(byTitle('第 3 站：景點3')).toBeDefined();
    await zoomTo(18);
    expect(shown().map((m) => m.title).sort()).toEqual(['第 1 站：景點1', '第 2 站：景點2', '第 3 站：景點3']);
  });

  it('點合併的標記會放大到能分辨裡面的停留點', async () => {
    await open({ pins: NEAR });
    await zoomTo(6);
    expect(byTitle('3 個停留點')).toBeDefined();
    act(() => byTitle('3 個停留點')!.click());
    expect(map.zoom).toBeGreaterThan(6);
    await zoomTo(map.zoom);
    expect(shown()).toHaveLength(2);
    act(() => byTitle('2 個停留點')!.click());
    await zoomTo(map.zoom);
    expect(byTitle('第 1 站：景點1')).toBeDefined();
    expect(byTitle('第 2 站：景點2')).toBeDefined();
    expect(map.center.lat).toBeCloseTo(25.0331, 3);
  });

  it('完全同一點的停留點，點合併標記後各自攤開、都選得到', async () => {
    const onMarkerClick = vi.fn();
    await open({ pins: SAME, onMarkerClick });
    await zoomTo(12);
    act(() => byTitle('3 個停留點')!.click());
    await zoomTo(map.zoom);
    const stops = [1, 2, 3].map((n) => byTitle(`第 ${n} 站：景點${n}`)!);
    expect(new Set(stops.map((m) => `${m.position.lat},${m.position.lng}`)).size).toBe(3);
    stops.forEach((m) => m.click());
    expect(onMarkerClick.mock.calls.map(([id]) => id)).toEqual([1, 2, 3]);
    await zoomTo(12);
    expect(byTitle('3 個停留點')).toBeDefined();
  });

  it('選中的停留點不被合併，其餘照常合併', async () => {
    const pins = [pin(1, 25.033, 121.565), pin(2, 25.0331, 121.5651), pin(3, 25.0332, 121.5652)];
    const view = await open({ pins });
    await zoomTo(12);
    expect(byTitle('3 個停留點')).toBeDefined();
    view.update({ focusId: 2 });
    await zoomTo(12);
    expect(byTitle('第 2 站：景點2')?.zIndex).toBe(1000);
    expect(byTitle('2 個停留點')).toBeDefined();
    expect(byTitle('2 個停留點')!.zIndex!).toBeLessThan(1000);
    expect(shown()).toHaveLength(2);
    view.update({ focusId: undefined });
    await zoomTo(12);
    expect(shown().map((m) => m.title)).toEqual(['3 個停留點']);
  });

  it('選中的停留點和別的停留點同一點時，放大後兩個都在且不重疊', async () => {
    const view = await open({ pins: SAME });
    view.update({ focusId: 2 });
    await zoomTo(16);
    const positions = [1, 2, 3].map((n) => byTitle(`第 ${n} 站：景點${n}`)!.position);
    expect(new Set(positions.map((p) => `${p.lat},${p.lng}`)).size).toBe(3);
  });

  it.each([17, 18, 19])('縮放 %i 時每個停留點都單獨顯示，不留合併的標記', async (zoom) => {
    const pins = [pin(1, 25.033, 121.565), pin(2, 25.033, 121.565), pin(3, 25.03308, 121.565), pin(4, 25.0332, 121.565)];
    await open({ pins });
    await zoomTo(zoom);
    expect(shown().map((m) => m.title).sort()).toEqual([1, 2, 3, 4].map((n) => `第 ${n} 站：景點${n}`));
  });

  it('合併的標記用第一個停留點那天的顏色，分開後序號與顏色不變', async () => {
    const [a, b, c] = NEAR as [MapPin, MapPin, MapPin];
    await open({ pins: NEAR, pinsByDay: new Map([[2, [a, b]], [3, [c]]]) });
    await zoomTo(12);
    expect(byTitle('2 個停留點')!.content.style.border).toContain('rgb(20, 184, 166)');
    await zoomTo(18);
    expect(byTitle('第 1 站：景點1')!.content.textContent).toBe('1');
    expect(byTitle('第 1 站：景點1')!.content.style.border).toContain('rgb(20, 184, 166)');
    expect(byTitle('第 3 站：景點3')!.content.style.border).toContain('rgb(245, 158, 11)');
  });
});
