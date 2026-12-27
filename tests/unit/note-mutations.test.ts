/**
 * 筆記寫入模組（src/lib/noteMutations.ts，#1832）：五個筆記區塊的新增、修改、刪除、排序、維護者切換集中在這裡。
 * 失敗照 typedApi 的語意丟 ApiError，錯誤處理與提示仍由畫面決定。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const apiFetch = vi.fn();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (path: string, init?: RequestInit) => apiFetch(path, init),
}));

import { createNote, updateNote, deleteNote, reorderNotes, setNoteMaintenance } from '../../src/lib/noteMutations';

beforeEach(() => { apiFetch.mockReset(); });

describe('createNote', () => {
  it('一次 POST 填好的欄位（camelCase 轉 snake_case），回傳新建立的列', async () => {
    apiFetch.mockResolvedValue({ id: 7, version: 0 });
    expect(await createNote('trip-1', 'flights', { airline: '全日空', cabinClass: '經濟艙' })).toEqual({ id: 7, version: 0 });
    const [path, init] = apiFetch.mock.calls[0]!;
    expect(path).toBe('/trips/trip-1/notes/flights');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ airline: '全日空', cabin_class: '經濟艙' });
  });
});

describe('updateNote', () => {
  it('PATCH 改過的欄位（camelCase 轉 snake_case）並帶 expectedVersion，回傳更新後的列', async () => {
    apiFetch.mockResolvedValue({ id: 3, version: 2, checkInAt: '2026-07-26T15:00' });
    const updated = await updateNote('trip-1', 'lodgings', { id: 3, version: 1 }, { checkInAt: '2026-07-26T15:00', phone: '' });
    expect(updated).toEqual({ id: 3, version: 2, checkInAt: '2026-07-26T15:00' });
    const [path, init] = apiFetch.mock.calls[0]!;
    expect(path).toBe('/trips/trip-1/notes/lodgings/3');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ check_in_at: '2026-07-26T15:00', phone: '', expectedVersion: 1 });
  });
});

describe('deleteNote', () => {
  it('DELETE 該列', async () => {
    apiFetch.mockResolvedValue(undefined);
    await deleteNote('trip-1', 'flights', { id: 9, version: 2 });
    expect(apiFetch).toHaveBeenCalledWith('/trips/trip-1/notes/flights/9?expectedVersion=2', expect.objectContaining({ method: 'DELETE' }));
  });

  it('失敗時丟出原本的錯誤，讓畫面顯示', async () => {
    apiFetch.mockRejectedValue(new Error('你沒有此操作的權限'));
    await expect(deleteNote('trip-1', 'flights', { id: 9, version: 2 })).rejects.toThrow('你沒有此操作的權限');
  });
});

describe('reorderNotes', () => {
  it('PATCH reorder，依傳入順序給 sortOrder', async () => {
    apiFetch.mockResolvedValue({});
    await reorderNotes('trip-1', 'reservations', [5, 2, 8]);
    const [path, init] = apiFetch.mock.calls[0]!;
    expect(path).toBe('/trips/trip-1/notes/reservations/reorder');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ items: [{ id: 5, sortOrder: 0 }, { id: 2, sortOrder: 1 }, { id: 8, sortOrder: 2 }] });
  });
});

describe('setNoteMaintenance', () => {
  it('PATCH 維護者並帶 expectedVersion，回傳更新後的列', async () => {
    apiFetch.mockResolvedValue({ id: 4, version: 6, managedBy: 'human' });
    const updated = await setNoteMaintenance('trip-1', 'emergency', { id: 4, version: 5 }, 'human');
    expect(updated).toEqual({ id: 4, version: 6, managedBy: 'human' });
    const [path, init] = apiFetch.mock.calls[0]!;
    expect(path).toBe('/trips/trip-1/notes/emergency/4/maintenance');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ managedBy: 'human', expectedVersion: 5 });
  });
});
