import type { Coord, MapPin } from './mapTypes';

const MERGE_DISTANCE_PX = 32;
const SPREAD_DISTANCE_PX = 40;
const SPREAD_ZOOM = 16;
const SPLIT_MAX_ZOOM = 17;
const SPLIT_SPAN_PX = 240;

export interface MarkerPlacement {
  pins: MapPin[];
  position: Coord;
}

interface Point { x: number; y: number }

function toPixels({ lat, lng }: Coord, zoom: number): Point {
  const scale = 256 * 2 ** zoom;
  const mercatorY = Math.asinh(Math.tan((lat * Math.PI) / 180));
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - mercatorY / (2 * Math.PI)) * scale };
}

function toCoord({ x, y }: Point, zoom: number): Coord {
  const scale = 256 * 2 ** zoom;
  return {
    lat: (Math.atan(Math.sinh((0.5 - y / scale) * 2 * Math.PI)) * 180) / Math.PI,
    lng: (x / scale) * 360 - 180,
  };
}

function groupByDistance<T>(items: T[], coordOf: (item: T) => Coord, zoom: number): T[][] {
  const groups: { anchor: Point; items: T[] }[] = [];
  for (const item of items) {
    const point = toPixels(coordOf(item), zoom);
    const near = groups.find(({ anchor }) => Math.hypot(anchor.x - point.x, anchor.y - point.y) <= MERGE_DISTANCE_PX);
    if (near) near.items.push(item);
    else groups.push({ anchor: point, items: [item] });
  }
  return groups.map((g) => g.items);
}

function spread(pins: MapPin[], zoom: number): MarkerPlacement[] {
  const first = pins[0]!;
  if (pins.length === 1) return [{ pins, position: { lat: first.lat, lng: first.lng } }];
  const center = toPixels(first, zoom);
  const radius = SPREAD_DISTANCE_PX / (2 * Math.sin(Math.PI / pins.length));
  return pins.map((pin, i) => {
    const angle = Math.PI + (i * 2 * Math.PI) / pins.length;
    return {
      pins: [pin],
      position: toCoord({ x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }, zoom),
    };
  });
}

/**
 * 每個停留點在這個縮放層級要畫在哪裡。太近的合併成一筆；選中的一律單獨一筆。
 * 放大到 SPLIT_MAX_ZOOM 仍分不開的停留點，從 SPREAD_ZOOM 起在原地攤開，不必再放大也選得到。
 */
export function placeMarkers(pins: MapPin[], zoom: number, focusId?: number): MarkerPlacement[] {
  const places = zoom >= SPREAD_ZOOM
    ? groupByDistance(pins, (pin) => pin, Math.max(zoom, SPLIT_MAX_ZOOM))
    : pins.map((pin) => [pin]);
  const isFocused = (place: MapPin[]) => place.some((pin) => pin.id === focusId);
  const groups = groupByDistance(places.filter((place) => !isFocused(place)), (place) => place[0]!, zoom);
  return [...groups, ...places.filter(isFocused).map((place) => [place])].flatMap((group) => {
    const first = group[0]![0]!;
    return group.length === 1
      ? spread(group[0]!, zoom)
      : [{ pins: group.flat(), position: { lat: first.lat, lng: first.lng } }];
  });
}

/** 點合併標記後的鏡頭：放大到分出最多顆，又不會把成員推出畫面。 */
export function splitView(pins: MapPin[], currentZoom: number): { center: Coord; zoom: number } {
  const lats = pins.map((p) => p.lat);
  const lngs = pins.map((p) => p.lng);
  const southWest = { lat: Math.min(...lats), lng: Math.min(...lngs) };
  const northEast = { lat: Math.max(...lats), lng: Math.max(...lngs) };

  let zoom = Math.min(Math.floor(currentZoom) + 1, SPLIT_MAX_ZOOM);
  let most = placeMarkers(pins, zoom).length;
  for (let z = zoom + 1; z <= SPLIT_MAX_ZOOM; z++) {
    const a = toPixels(southWest, z);
    const b = toPixels(northEast, z);
    if (most > 1 && Math.max(b.x - a.x, a.y - b.y) > SPLIT_SPAN_PX) break;
    const count = placeMarkers(pins, z).length;
    if (count > most) {
      most = count;
      zoom = z;
    }
  }
  return {
    center: { lat: (southWest.lat + northEast.lat) / 2, lng: (southWest.lng + northEast.lng) / 2 },
    zoom,
  };
}
