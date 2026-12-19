/**
 * 筆記寫入 —— 五個筆記區塊（住宿、航班、緊急聯絡、預訂、行前）的新增、修改、刪除、排序、維護者切換。
 *
 * 以前每個區塊元件各自呼叫 typedApi；集中到這裡，之後的離線佇列只需要接這一處。
 * 失敗照 typedApi 的語意丟 ApiError（不轉 Result），錯誤訊息與提示仍由畫面決定。
 */
import { typedApi, unwrap } from './api/typed';

export type NoteSection = 'lodgings' | 'flights' | 'emergency' | 'reservations' | 'pretrip';

type CollectionPath = '/api/trips/{id}/notes/lodgings';
type RowPath = '/api/trips/{id}/notes/lodgings/{rowId}';
type ReorderPath = '/api/trips/{id}/notes/lodgings/reorder';

export type MaintainedNoteSection = Extract<NoteSection, 'emergency' | 'pretrip'>;

export interface NoteRowRef {
  id: number;
  version: number;
}

function collectionPath(section: NoteSection): CollectionPath {
  return `/api/trips/{id}/notes/${section}` as CollectionPath;
}

function rowPath(section: NoteSection): RowPath {
  return `/api/trips/{id}/notes/${section}/{rowId}` as RowPath;
}

function toSnake(field: string): string {
  return field.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
}

export async function createNote<T>(tripId: string, section: NoteSection): Promise<T> {
  return unwrap(await typedApi.post(collectionPath(section), { path: { id: tripId }, body: {} })) as T;
}

export async function updateNoteField<T>(
  tripId: string,
  section: NoteSection,
  row: NoteRowRef,
  field: string,
  value: string | number,
): Promise<T> {
  return unwrap(
    await typedApi.patch(rowPath(section), {
      path: { id: tripId, rowId: String(row.id) },
      body: { [toSnake(field)]: value, expectedVersion: row.version },
    }),
  ) as T;
}

export async function deleteNote(tripId: string, section: NoteSection, rowId: number): Promise<void> {
  unwrap(await typedApi.delete(rowPath(section), { path: { id: tripId, rowId: String(rowId) } }));
}

export async function reorderNotes(tripId: string, section: NoteSection, orderedIds: readonly number[]): Promise<void> {
  await typedApi.patch(`/api/trips/{id}/notes/${section}/reorder` as ReorderPath, {
    path: { id: tripId },
    body: { items: orderedIds.map((id, i) => ({ id, sortOrder: i })) },
  });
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
