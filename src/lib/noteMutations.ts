import { typedApi, unwrap } from './api/typed';
import { resolveTempId, sendOrQueue } from './offline/sendOrQueue';
import { newTempId, optimisticNoteRow } from './offline/tripOfflineOps';

export type NoteSection = 'lodgings' | 'flights' | 'emergency' | 'reservations' | 'pretrip';
export type MaintainedNoteSection = Extract<NoteSection, 'emergency' | 'pretrip'>;

export interface NoteRowRef {
  id: number;
  version: number;
}

export type NoteFields = Record<string, string | number>;
type FieldPatch = { [field: string]: string | number; expectedVersion: number };
type SortItem = { id: number; sortOrder: number };
type Sent = Promise<{ ok: boolean }>;

interface SectionRoutes {
  create: (id: string, body: NoteFields) => Sent;
  update: (id: string, rowId: string, body: FieldPatch) => Sent;
  remove: (id: string, rowId: string) => Sent;
  reorder: (id: string, items: SortItem[]) => Sent;
}

const ROUTES: Record<NoteSection, SectionRoutes> = {
  lodgings: {
    create: (id, body) => typedApi.post('/api/trips/{id}/notes/lodgings', { path: { id }, body }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/lodgings/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/lodgings/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/lodgings/reorder', { path: { id }, body: { items } }),
  },
  flights: {
    create: (id, body) => typedApi.post('/api/trips/{id}/notes/flights', { path: { id }, body }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/flights/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/flights/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/flights/reorder', { path: { id }, body: { items } }),
  },
  emergency: {
    create: (id, body) => typedApi.post('/api/trips/{id}/notes/emergency', { path: { id }, body }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/emergency/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/emergency/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/emergency/reorder', { path: { id }, body: { items } }),
  },
  reservations: {
    create: (id, body) => typedApi.post('/api/trips/{id}/notes/reservations', { path: { id }, body }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/reservations/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/reservations/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/reservations/reorder', { path: { id }, body: { items } }),
  },
  pretrip: {
    create: (id, body) => typedApi.post('/api/trips/{id}/notes/pretrip', { path: { id }, body }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/pretrip/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/pretrip/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/pretrip/reorder', { path: { id }, body: { items } }),
  },
};

function toSnake(field: string): string {
  return field.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
}

function notePath(tripId: string, section: NoteSection, rowId?: number): string {
  return `/api/trips/${encodeURIComponent(tripId)}/notes/${section}${rowId === undefined ? '' : `/${rowId}`}`;
}

function toBody(fields: NoteFields): NoteFields {
  return Object.fromEntries(Object.entries(fields).map(([field, value]) => [toSnake(field), value]));
}

export async function createNote<T>(tripId: string, section: NoteSection, fields: NoteFields): Promise<T> {
  const tempId = newTempId();
  const row = { ...optimisticNoteRow(section, tempId), ...fields };
  const body = toBody(fields);
  const sent = await sendOrQueue(
    { type: 'note.create', method: 'POST', path: notePath(tripId, section), body, tempId, args: { tripId, section, row } },
    async () => unwrap(await ROUTES[section].create(tripId, body)) as T,
  );
  return sent.queued ? (row as T) : sent.result;
}

export async function updateNote<T>(
  tripId: string,
  section: NoteSection,
  row: NoteRowRef,
  fields: NoteFields,
): Promise<T> {
  const rowId = resolveTempId(row.id);
  const body = { ...toBody(fields), expectedVersion: row.version };
  const sent = await sendOrQueue(
    { type: 'note.update', method: 'PATCH', path: notePath(tripId, section, rowId), body, args: { tripId, section, rowId, fields } },
    async () => unwrap(await ROUTES[section].update(tripId, String(rowId), body)) as T,
  );
  return sent.queued ? ({ ...row, id: rowId, ...fields } as T) : sent.result;
}

export async function deleteNote(tripId: string, section: NoteSection, rowId: number): Promise<void> {
  const id = resolveTempId(rowId);
  await sendOrQueue(
    { type: 'note.delete', method: 'DELETE', path: notePath(tripId, section, id), args: { tripId, section, rowId: id } },
    async () => { unwrap(await ROUTES[section].remove(tripId, String(id))); },
  );
}

export async function reorderNotes(tripId: string, section: NoteSection, orderedIds: readonly number[]): Promise<void> {
  await ROUTES[section].reorder(tripId, orderedIds.map((id, i) => ({ id, sortOrder: i })));
}

export async function setNoteMaintenance<T>(
  tripId: string,
  section: MaintainedNoteSection,
  row: NoteRowRef,
  managedBy: 'ai' | 'human',
): Promise<T> {
  return unwrap(
    await typedApi.patch('/api/trips/{id}/notes/{section}/{rowId}/maintenance', {
      path: { id: tripId, section, rowId: String(row.id) },
      body: { managedBy, expectedVersion: row.version },
    }),
  ) as T;
}
