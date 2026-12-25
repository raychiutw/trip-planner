/** 地圖選點的純計算：座標檢查、起始中心、移動步距。 */

export interface Coord {
  lat: number;
  lng: number;
}

const TOKYO_STATION: Coord = { lat: 35.6812, lng: 139.7671 };

export function isValidCoord(c: Coord | null | undefined): c is Coord {
  if (!c) return false;
  if (typeof c.lat !== 'number' || typeof c.lng !== 'number') return false;
  if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) return false;
  if (c.lat < -90 || c.lat > 90) return false;
  if (c.lng < -180 || c.lng > 180) return false;
  return true;
}

export function coordOf(place: { lat?: number | null; lng?: number | null } | null | undefined): Coord | null {
  return place?.lat != null && place.lng != null ? { lat: place.lat, lng: place.lng } : null;
}

export interface SelectDefaultCenterOptions {
  prevEntry?: Coord | null;
  tripDestinations?: Array<Coord | null | undefined>;
}

/**
 * Resolve the initial map center for the picker.
 *
 * Fallback chain per design doc:
 *   1. prevEntry (most recent map context)
 *   2. trip.destinations[0..N] (first valid)
 *   3. Tokyo Station hard fallback (globally useful, non-region-specific)
 */
export function selectDefaultCenter(opts: SelectDefaultCenterOptions): Coord {
  if (isValidCoord(opts.prevEntry ?? null)) return opts.prevEntry!;
  for (const dest of opts.tripDestinations ?? []) {
    if (isValidCoord(dest ?? null)) return dest!;
  }
  return TOKYO_STATION;
}

const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const TILE_SIZE = 256;
const METERS_PER_DEGREE = 111_320;
const NUDGE_PIXELS = 24;
const NUDGE_STEPS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000];

function longitudeScale(lat: number): number {
  return Math.max(0.01, Math.abs(Math.cos((lat * Math.PI) / 180)));
}

/**
 * Web Mercator meters-per-pixel at given zoom + latitude.
 *
 * Formula: m/px = (earth circumference × cos(lat)) / (tileSize × 2^zoom)
 */
function metersPerPixel(zoom: number, latitudeDeg: number): number {
  const cos = Math.cos((latitudeDeg * Math.PI) / 180);
  return (EARTH_CIRCUMFERENCE_M * Math.abs(cos)) / (TILE_SIZE * 2 ** zoom);
}

export function distanceMeters(a: Coord, b: Coord): number {
  return Math.hypot((b.lat - a.lat) * METERS_PER_DEGREE, (b.lng - a.lng) * METERS_PER_DEGREE * longitudeScale(a.lat));
}

export function coordLabel({ lat, lng }: Coord): string {
  return `${lat < 0 ? '南緯' : '北緯'} ${Math.abs(lat).toFixed(5)}，${lng < 0 ? '西經' : '東經'} ${Math.abs(lng).toFixed(5)}`;
}

export function nudgeMeters(zoom: number, lat: number): number {
  const raw = metersPerPixel(zoom, lat) * NUDGE_PIXELS;
  return Math.max(NUDGE_STEPS[0]!, ...NUDGE_STEPS.filter((step) => step <= raw));
}

export function nudge(from: Coord, north: number, east: number, meters: number): Coord {
  return {
    lat: Math.min(85, Math.max(-85, from.lat + (north * meters) / METERS_PER_DEGREE)),
    lng: from.lng + (east * meters) / (METERS_PER_DEGREE * longitudeScale(from.lat)),
  };
}
