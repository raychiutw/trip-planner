/**
 * 筆記寫入 —— 五個筆記區塊（住宿、航班、緊急聯絡、預訂、行前）的新增、修改、刪除、排序、維護者切換。
 *
 * 以前每個區塊元件各自呼叫 typedApi；集中到這裡，之後的離線佇列只需要接這一處。
 * 失敗照 typedApi 的語意丟 ApiError（不轉 Result），錯誤訊息與提示仍由畫面決定。
 */
import { typedApi, unwrap } from './api/typed';

export type NoteSection = 'lodgings' | 'flights' | 'emergency' | 'reservations' | 'pretrip';
export type MaintainedNoteSection = Extract<NoteSection, 'emergency' | 'pretrip'>;

export interface NoteRowRef {
  id: number;
  version: number;
}

type FieldPatch = { [field: string]: string | number; expectedVersion: number };
type SortItem = { id: number; sortOrder: number };
type Sent = Promise<{ ok: boolean }>;

interface SectionRoutes {
  create: (id: string) => Sent;
  update: (id: string, rowId: string, body: FieldPatch) => Sent;
  remove: (id: string, rowId: string) => Sent;
  reorder: (id: string, items: SortItem[]) => Sent;
}

const ROUTES: Record<NoteSection, SectionRoutes> = {
  lodgings: {
    create: (id) => typedApi.post('/api/trips/{id}/notes/lodgings', { path: { id }, body: {} }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/lodgings/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/lodgings/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/lodgings/reorder', { path: { id }, body: { items } }),
  },
  flights: {
    create: (id) => typedApi.post('/api/trips/{id}/notes/flights', { path: { id }, body: {} }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/flights/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/flights/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/flights/reorder', { path: { id }, body: { items } }),
  },
  emergency: {
    create: (id) => typedApi.post('/api/trips/{id}/notes/emergency', { path: { id }, body: {} }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/emergency/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/emergency/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/emergency/reorder', { path: { id }, body: { items } }),
  },
  reservations: {
    create: (id) => typedApi.post('/api/trips/{id}/notes/reservations', { path: { id }, body: {} }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/reservations/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/reservations/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/reservations/reorder', { path: { id }, body: { items } }),
  },
  pretrip: {
    create: (id) => typedApi.post('/api/trips/{id}/notes/pretrip', { path: { id }, body: {} }),
    update: (id, rowId, body) => typedApi.patch('/api/trips/{id}/notes/pretrip/{rowId}', { path: { id, rowId }, body }),
    remove: (id, rowId) => typedApi.delete('/api/trips/{id}/notes/pretrip/{rowId}', { path: { id, rowId } }),
    reorder: (id, items) => typedApi.patch('/api/trips/{id}/notes/pretrip/reorder', { path: { id }, body: { items } }),
  },
};

function toSnake(field: string): string {
  return field.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
}

export async function createNote<T>(tripId: string, section: NoteSection): Promise<T> {
  return unwrap(await ROUTES[section].create(tripId)) as T;
}

export async function updateNoteField<T>(
  tripId: string,
  section: NoteSection,
  row: NoteRowRef,
  field: string,
  value: string | number,
): Promise<T> {
  return unwrap(
    await ROUTES[section].update(tripId, String(row.id), { [toSnake(field)]: value, expectedVersion: row.version }),
  ) as T;
}

export async function deleteNote(tripId: string, section: NoteSection, rowId: number): Promise<void> {
  unwrap(await ROUTES[section].remove(tripId, String(rowId)));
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
