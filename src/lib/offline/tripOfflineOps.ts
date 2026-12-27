import { ApiError } from '../errors';
import { camelNoteFields, noteBase, NOTE_SECTIONS } from '../noteForms';
import type { OfflineOpSpec, SyncedRow } from './queueEngine';
import type { QueuedOp } from './queueStore';
import { withoutVersion } from './rowVersion';

export type OfflineNoteSection = 'lodgings' | 'flights' | 'emergency' | 'reservations' | 'pretrip';

const NOTES_RESPONSE_KEY: Record<OfflineNoteSection, string> = {
  lodgings: 'lodgings',
  flights: 'flights',
  reservations: 'reservations',
  pretrip: 'pretripNotes',
  emergency: 'emergencyContacts',
};

const NOTE_DEFAULTS: Record<OfflineNoteSection, Record<string, unknown>> = {
  lodgings: { name: '', address: '', checkInAt: '', checkOutAt: '', bookingNo: '', phone: '', note: '', dayId: null },
  flights: { airline: '', flightNo: '', cabinClass: '', departAirport: '', arriveAirport: '', departAt: '', arriveAt: '', note: '' },
  reservations: { kind: 'restaurant', title: '', reservedAt: '', partySize: 0, reservationNo: '', phone: '', note: '' },
  pretrip: { section: '', title: '', content: '', aiGenerated: 0, aiSource: null, origin: 'human', managedBy: 'human', semanticKey: null },
  emergency: { name: '', relationship: '', phone: '', email: '', kind: 'other', aiGenerated: 0, origin: 'human', managedBy: 'human', semanticKey: null },
};

const OPTIMISTIC_SORT_ORDER = 1 << 30;

const trip = (tripId: string) => `/api/trips/${encodeURIComponent(tripId)}`;
export const notesKey = (tripId: string) => `${trip(tripId)}/notes`;
export const tripMetaKey = (tripId: string) => trip(tripId);
export const daysKey = (tripId: string, all: boolean) => `${trip(tripId)}/days${all ? '?all=1' : ''}`;
export const dayKey = (tripId: string, dayNum: number | string) => `${trip(tripId)}/days/${dayNum}`;
export const entryKey = (tripId: string, entryId: number | string) => `${trip(tripId)}/entries/${entryId}`;

let tempSeq = 0;
export function newTempId(): number {
  tempSeq = (tempSeq + 1) % 1000;
  return -(Date.now() * 1000 + tempSeq);
}

export function hasTempId(path: string): boolean {
  return path.split(/[/?]/).some((seg) => /^-\d+$/.test(seg));
}

export function optimisticNoteRow(section: OfflineNoteSection, id: number): Record<string, unknown> {
  return { id, sortOrder: OPTIMISTIC_SORT_ORDER, version: 0, ...NOTE_DEFAULTS[section] };
}

type Row = { id?: unknown } & Record<string, unknown>;
type Args = Record<string, unknown>;

const argsOf = (op: QueuedOp): Args => op.args ?? {};
const isRow = (v: unknown): v is Row => v !== null && typeof v === 'object' && !Array.isArray(v);

function rowFromResponse(_op: QueuedOp, response: unknown): SyncedRow | null {
  if (!isRow(response) || typeof response.id !== 'number') return null;
  return typeof response.version === 'number' ? { id: response.id, version: response.version } : { id: response.id };
}

function rowFromUpdate(op: QueuedOp, response: unknown): SyncedRow | null {
  const row = rowFromResponse(op, response);
  return row?.version === undefined ? row : { ...row, previousVersion: row.version - 1 };
}

function latestNote(notes: unknown, op: QueuedOp): Args | null {
  const { section, rowId } = argsOf(op);
  const spec = NOTE_SECTIONS.find((s) => s.key === section);
  const rows = spec && isRow(notes) ? notes[spec.dataKey] : null;
  if (!spec || !Array.isArray(rows)) return null;
  const row = (rows as Row[]).find((r) => r.id === rowId);
  if (!row) throw new ApiError('DATA_NOT_FOUND', 404);
  return { ...noteBase(spec.key, row), version: row.version };
}

function patchNoteSection(cached: unknown, op: QueuedOp, edit: (rows: Row[]) => Row[]): unknown {
  const section = argsOf(op).section as OfflineNoteSection;
  const key = NOTES_RESPONSE_KEY[section];
  if (!isRow(cached) || !key) return cached;
  const rows = Array.isArray(cached[key]) ? (cached[key] as Row[]) : [];
  return { ...cached, [key]: edit(rows) };
}

const noteKeys = (op: QueuedOp) => [notesKey(String(argsOf(op).tripId))];

export const noteCreate: OfflineOpSpec = {
  type: 'note.create',
  keepWhenRejected: true,
  syncedRow: rowFromResponse,
  cacheKeys: noteKeys,
  patch: (cached, op) => patchNoteSection(cached, op, (rows) => {
    const row = argsOf(op).row as Row;
    return rows.some((r) => r.id === row.id) ? rows : [...rows, row];
  }),
};

const noteRebase = { latestPath: (op: QueuedOp) => notesKey(String(argsOf(op).tripId)), latestFrom: latestNote };

export const noteUpdate: OfflineOpSpec = {
  type: 'note.update',
  keepWhenRejected: true,
  rebase: noteRebase,
  syncedRow: rowFromUpdate,
  cacheKeys: noteKeys,
  patch: (cached, op) => patchNoteSection(cached, op, (rows) => {
    const { rowId } = argsOf(op);
    return rows.map((r) => (r.id === rowId ? { ...r, ...camelNoteFields(withoutVersion(op.body)) } : r));
  }),
};

export const noteDelete: OfflineOpSpec = {
  type: 'note.delete',
  rebase: noteRebase,
  cacheKeys: noteKeys,
  patch: (cached, op) => patchNoteSection(cached, op, (rows) => rows.filter((r) => r.id !== argsOf(op).rowId)),
};

function withTimeline(day: Row, edit: (timeline: Row[]) => Row[]): Row {
  return { ...day, timeline: edit(Array.isArray(day.timeline) ? (day.timeline as Row[]) : []) };
}

function patchDays(cached: unknown, op: QueuedOp, key: string, edit: (timeline: Row[], day: Row) => Row[]): unknown {
  const { tripId, dayNum } = argsOf(op);
  if (Array.isArray(cached)) {
    return cached.map((day: unknown) => (isRow(day) && (dayNum == null || day.dayNum === Number(dayNum)) ? withTimeline(day, (t) => edit(t, day)) : day));
  }
  if (isRow(cached) && key === dayKey(String(tripId), String(dayNum))) return withTimeline(cached, (t) => edit(t, cached));
  return cached;
}

export const entryAdd: OfflineOpSpec = {
  type: 'entry.add',
  syncedRow: rowFromResponse,
  cacheKeys: (op) => {
    const { tripId, dayNum } = argsOf(op);
    return [daysKey(String(tripId), true), dayKey(String(tripId), String(dayNum))];
  },
  patch: (cached, op, key) => patchDays(cached, op, key, (timeline, day) => {
    const entry = argsOf(op).entry as Row;
    return timeline.some((e) => e.id === entry.id) ? timeline : [...timeline, { ...entry, dayId: day.id }];
  }),
};

export interface StopFields {
  title?: unknown;
  startTime?: string | null;
  endTime?: string | null;
  description?: string | null;
}

export function stopBase({ title, startTime, endTime, description }: StopFields): Record<string, unknown> {
  return { title, start_time: startTime || null, end_time: endTime || null, description: description || null };
}

export const entryUpdate: OfflineOpSpec = {
  type: 'entry.update',
  keepWhenRejected: true,
  rebase: {
    latestFrom: (stop) => (isRow(stop)
      ? { ...stopBase({ ...stop, title: isRow(stop.master) ? stop.master.name : stop.title }), version: stop.version }
      : null),
  },
  syncedRow: rowFromUpdate,
  cacheKeys: (op) => {
    const { tripId, dayNum, entryId } = argsOf(op);
    return [daysKey(String(tripId), true), dayKey(String(tripId), String(dayNum)), entryKey(String(tripId), String(entryId))];
  },
  patch: (cached, op, key) => {
    const { tripId, entryId } = argsOf(op);
    const fields = offlineEntryFields(op.body as Args) ?? {};
    if (key === entryKey(String(tripId), String(entryId))) return isRow(cached) ? { ...cached, ...fields } : cached;
    const merge = (timeline: Row[]) => timeline.map((e) => (e.id === entryId ? { ...e, ...fields } : e));
    if (Array.isArray(cached)) return cached.map((day: unknown) => (isRow(day) ? withTimeline(day, merge) : day));
    return isRow(cached) ? withTimeline(cached, merge) : cached;
  },
};

export const TRIP_OFFLINE_OPS: readonly OfflineOpSpec[] = [noteCreate, noteUpdate, noteDelete, entryAdd, entryUpdate];

export function optimisticEntry(id: number, body: Record<string, unknown>): Record<string, unknown> {
  const start = (body.start_time ?? body.time ?? null) as string | null;
  const hasCoord = typeof body.lat === 'number' && typeof body.lng === 'number';
  const master = hasCoord
    ? { poiId: id, name: body.name, lat: body.lat, lng: body.lng, type: body.poi_type ?? null, note: body.note ?? null }
    : null;
  return {
    id,
    sortOrder: OPTIMISTIC_SORT_ORDER,
    title: body.name,
    time: start,
    startTime: start,
    endTime: body.end_time ?? null,
    description: body.description ?? null,
    note: body.note ?? null,
    source: body.source ?? null,
    travel: null,
    master,
    stopPois: master ? [{ ...master, sortOrder: 1 }] : [],
    alternates: [],
  };
}

const ENTRY_FIELD_NAMES: Record<string, string[]> = {
  start_time: ['startTime', 'time'],
  end_time: ['endTime'],
  description: ['description'],
};

export function offlineEntryFields(body: Record<string, unknown>): Record<string, unknown> | null {
  const keys = Object.keys(body).filter((k) => k !== 'expectedVersion');
  if (keys.length === 0 || keys.some((k) => !ENTRY_FIELD_NAMES[k])) return null;
  const fields: Record<string, unknown> = {};
  for (const k of keys) for (const name of ENTRY_FIELD_NAMES[k]!) fields[name] = body[k];
  return fields;
}
