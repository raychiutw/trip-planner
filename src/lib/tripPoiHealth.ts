export type PoiHealthStatus = 'closed' | 'missing';

export interface PoiHealthStop {
  entryId: number;
  dayNum: number;
  stopNumber: number;
  alternate: boolean;
}

export interface PoiHealthItem {
  poiId: number;
  name: string;
  status: PoiHealthStatus;
  reason: string | null;
  stops: PoiHealthStop[];
}

export interface TripPoiHealth {
  dayCount: number;
  stopCount: number;
  closed: number;
  missing: number;
  items: PoiHealthItem[];
}

export interface RawPoiHealth {
  closed: number;
  missing: number;
  items: { poi_id: number; poi_name: string; status: PoiHealthStatus; reason: string | null }[];
}

export interface RawHealthDay {
  dayNum: number;
  timeline?: { id: number; stopPois?: { poiId: number; sortOrder: number }[] }[];
}

function reasonLabel(status: PoiHealthStatus, reason: string | null): string | null {
  const text = reason?.trim();
  if (!text) return null;
  if (/[\u4e00-\u9fff]/.test(text)) return text;
  switch (text.toUpperCase()) {
    case 'CLOSED_PERMANENTLY': return '已永久歇業';
    case 'CLOSED_TEMPORARILY': return '暫時歇業';
    case 'NO_HOURS_DATA':
    case 'MISSING_HOURS': return '缺少營業資料';
    default: return status === 'closed' ? '店家可能已歇業' : '店家資料不完整';
  }
}

export function buildTripPoiHealth(raw: RawPoiHealth, days: RawHealthDay[]): TripPoiHealth {
  const stopsByPoi = new Map<number, PoiHealthStop[]>();
  for (const day of [...days].sort((a, b) => a.dayNum - b.dayNum)) {
    (day.timeline ?? []).forEach((entry, index) => {
      for (const poi of entry.stopPois ?? []) {
        const stops = stopsByPoi.get(poi.poiId) ?? [];
        stops.push({ entryId: entry.id, dayNum: day.dayNum, stopNumber: index + 1, alternate: poi.sortOrder !== 1 });
        stopsByPoi.set(poi.poiId, stops);
      }
    });
  }
  return {
    dayCount: days.length,
    stopCount: days.reduce((sum, day) => sum + (day.timeline?.length ?? 0), 0),
    closed: raw.closed,
    missing: raw.missing,
    items: raw.items.map((item) => ({
      poiId: item.poi_id,
      name: item.poi_name,
      status: item.status,
      reason: reasonLabel(item.status, item.reason),
      stops: stopsByPoi.get(item.poi_id) ?? [],
    })),
  };
}
