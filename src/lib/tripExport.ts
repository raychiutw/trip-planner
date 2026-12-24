/**
 * Trip export — JSON (round-trip) format. PDF lives in the component layer
 * (renderTripPrintPdf) because it renders a React component; this file is a leaf.
 *
 * v2.37.0 (PR2): CSV + Markdown export removed (unused). JSON export switched to
 * a round-trip schema { schemaVersion, meta, days, notes, segments } consumed by
 * the import feature (PR3) — segments are serialized by POSITIONAL entry index
 * (entry id is auto-increment and changes on import).
 */
import { typedApi, unwrap } from './api/typed';
import { ApiError } from './errors';
import type { Trip } from '../types/trip';

/* ===== Helpers ===== */

function downloadBlob(content: string, filename: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

/**
 * Sanitize a filename component: strip path separators, control chars, and
 * Windows-reserved characters. v2.33.36 security audit round 1 — `tripName`
 * came straight from user input (`a.download = "${tripName}-${date}.json"`),
 * which Safari historically interpreted as a path (download traversal).
 */
export function safeFileBase(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const stripped = raw.replace(/[\\/\x00-\x1f<>:"|?*]/g, '_').trim();
  return stripped.slice(0, 80) || 'trip';
}

/** "{tripName}-{YYYY-MM-DD}" safe filename base, shared by JSON + PDF export. */
export function tripFileBase(trip: Pick<Trip, 'name'> | null): string {
  const tripName = trip?.name || 'trip';
  const today = new Date().toISOString().slice(0, 10);
  return safeFileBase(`${tripName}-${today}`);
}

/* ===== Round-trip JSON schema (v1) ===== */

export interface TripExportSegment {
  /** Positional index of the from-entry in the flattened trip-wide entry list.
   *  Always >= 0 in exported output — orphan segments (idx would be -1) are dropped
   *  by buildTripExportJson, never serialized. */
  fromEntryIdx: number;
  toEntryIdx: number;
  mode: string;
  /** v2.55.45 交通方式細分（monorail/bus/metro/train/hsr/自由文字/null）。round-trip 保留。 */
  submode: string | null;
  min: number | null;
  distanceM: number | null;
  source: string | null;
  /** v2.55.46 同一地點/免交通（1/null）。round-trip 保留。 */
  noTravel: number | null;
  description: string | null;
}

export interface TripExportV1 {
  schemaVersion: 1;
  meta: Record<string, unknown>;
  /** Raw `?all=1` days; each timeline entry carries an added `entryPosition`. */
  days: Array<Record<string, unknown>>;
  /** 5-section trip notes (航班/住宿/預訂/行前須知/緊急聯絡). */
  notes: Record<string, unknown>;
  segments: TripExportSegment[];
}

const EMPTY_NOTES: Record<string, unknown> = {
  flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [],
};

const asArr = (v: unknown): Array<Record<string, unknown>> =>
  Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [];

/**
 * Build the round-trip export object. PURE — unit-tested. Flattens entries in
 * day order (then timeline order, as `?all=1` returns them) to assign a stable
 * `entryPosition`, then re-keys every segment from auto-increment entry ids to
 * those positions so import can remap to fresh ids. Orphan segments (referencing
 * a missing entry) are dropped.
 */
export function buildTripExportJson(input: {
  meta: Record<string, unknown>;
  days: Array<Record<string, unknown>>;
  segments: Array<Record<string, unknown>>;
  notes: Record<string, unknown>;
}): TripExportV1 {
  const idToIdx = new Map<number, number>();
  let pos = 0;
  const days = input.days.map((d) => ({
    ...d,
    timeline: asArr(d.timeline).map((e) => {
      const entryPosition = pos++;
      if (typeof e.id === 'number') idToIdx.set(e.id, entryPosition);
      return { ...e, entryPosition };
    }),
  }));

  const segments: TripExportSegment[] = asArr(input.segments)
    .map((s) => {
      const from = typeof s.fromEntryId === 'number' ? idToIdx.get(s.fromEntryId) : undefined;
      const to = typeof s.toEntryId === 'number' ? idToIdx.get(s.toEntryId) : undefined;
      return {
        fromEntryIdx: from ?? -1,
        toEntryIdx: to ?? -1,
        mode: typeof s.mode === 'string' ? s.mode : '',
        submode: typeof s.submode === 'string' ? s.submode : null,
        min: typeof s.min === 'number' ? s.min : null,
        distanceM: typeof s.distanceM === 'number' ? s.distanceM : null,
        source: typeof s.source === 'string' ? s.source : null,
        noTravel: s.noTravel === 1 ? 1 : null,
        description: typeof s.description === 'string' ? s.description : null,
      };
    })
    .filter((s) => s.fromEntryIdx >= 0 && s.toEntryIdx >= 0);

  return { schemaVersion: 1, meta: input.meta, days, notes: input.notes ?? EMPTY_NOTES, segments };
}

async function fetchExportData(tripId: string) {
  const path = { id: tripId };
  // meta + days are the core structure — if either fails the export is meaningless,
  // so they stay fatal (Promise.all rejects). segments + notes: 只有 404 視為「沒有資料」，
  // 網路錯誤／5xx 一律讓匯出失敗（#1440），否則匯出檔會靜默少掉資料、再匯入就永久遺失。
  const only404 = <T,>(fallback: T) => (e: unknown): T => {
    if (e instanceof ApiError && e.status === 404) return fallback;
    throw e;
  };
  const [meta, days, segments, notes] = await Promise.all([
    typedApi.get('/api/trips/{id}', { path }).then(unwrap) as unknown as Promise<Record<string, unknown>>,
    typedApi.get('/api/trips/{id}/days', { path, query: { all: '1' } }).then(unwrap) as unknown as Promise<Array<Record<string, unknown>>>,
    (typedApi.get('/api/trips/{id}/segments', { path }).then(unwrap) as unknown as Promise<Array<Record<string, unknown>>>).catch(only404([])),
    (typedApi.get('/api/trips/{id}/notes', { path }).then(unwrap) as unknown as Promise<Record<string, unknown>>).catch(only404(EMPTY_NOTES)),
  ]);
  return { meta, days: asArr(days), segments: asArr(segments), notes: notes ?? EMPTY_NOTES };
}

/* ===== Public API ===== */

/** Download the trip as a round-trip JSON file. Throws on failure (caller toasts). */
export async function downloadTripJson(opts: { tripId: string; trip: Pick<Trip, 'name'> | null }): Promise<void> {
  const data = await fetchExportData(opts.tripId);
  const output = buildTripExportJson(data);
  downloadBlob(JSON.stringify(output, null, 2), `${tripFileBase(opts.trip)}.json`, 'application/json');
}
