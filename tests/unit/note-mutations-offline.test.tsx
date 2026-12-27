/**
 * #1845 筆記的 3 個離線操作：不 mock apiClient，只把 fetch 換成會斷線／回應的假網路，
 * 走真的 noteMutations → 佇列 → 送出。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNote, deleteNote, reorderNotes, updateNote } from '../../src/lib/noteMutations';
import { getOfflineQueue, getReadCache } from '../../src/lib/offline';
import { notesKey } from '../../src/lib/offline/tripOfflineOps';

type Call = { method: string; path: string; body: unknown };

let online = true;
let calls: Call[] = [];
let respond: (call: Call) => Response = () => json({});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(async () => {
  online = true;
  calls = [];
  respond = () => json({});
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch');
    const call = { method: init?.method ?? 'GET', path: new URL(url, 'http://x').pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    return respond(call);
  }));
  await getOfflineQueue().setAccount('u1');
});

afterEach(async () => {
  online = true;
  await getOfflineQueue().logout();
  vi.unstubAllGlobals();
});

async function goOnlineAndFlush() {
  online = true;
  return getOfflineQueue().flush();
}

describe('離線時的筆記寫入', () => {
  it('新增：先回傳暫時的列並排入佇列，連線後才 POST', async () => {
    online = false;
    const row = await createNote<{ id: number; version: number; name: string; phone: string }>('t1', 'lodgings', { name: '民宿' });

    expect(row.id).toBeLessThan(0);
    expect(row).toMatchObject({ version: 0, name: '民宿', phone: '' });
    expect(getOfflineQueue().getSnapshot().pending).toBe(1);
    expect(calls).toEqual([]);

    respond = () => json({ id: 41, version: 0 });
    await goOnlineAndFlush();
    expect(calls).toEqual([{ method: 'POST', path: '/api/trips/t1/notes/lodgings', body: { name: '民宿' } }]);
  });

  it('修改既有列：回傳改好的列（version 不變），連線後帶原 expectedVersion PATCH', async () => {
    online = false;
    const updated = await updateNote('t1', 'flights', { id: 3, version: 2, airline: 'JL' } as never, { flightNo: 'JL96' });

    expect(updated).toEqual({ id: 3, version: 2, airline: 'JL', flightNo: 'JL96' });
    await goOnlineAndFlush();
    expect(calls).toEqual([{ method: 'PATCH', path: '/api/trips/t1/notes/flights/3', body: { flight_no: 'JL96', expectedVersion: 2 } }]);
  });

  it('刪除：排入佇列不丟錯，連線後 DELETE', async () => {
    online = false;
    await expect(deleteNote('t1', 'emergency', { id: 9, version: 0 })).resolves.toBeUndefined();
    await goOnlineAndFlush();
    expect(calls).toEqual([{ method: 'DELETE', path: '/api/trips/t1/notes/emergency/9', body: undefined }]);
  });

  it('離線新增後再改、再刪同一列：同步時都改用伺服器 id，修改帶伺服器回的 version', async () => {
    online = false;
    const row = await createNote<{ id: number; version: number }>('t1', 'reservations', { title: '午餐' });
    const edited = await updateNote<{ id: number; version: number }>('t1', 'reservations', row, { title: '晚餐' });
    await updateNote('t1', 'reservations', edited, { phone: '03-1234' });
    await deleteNote('t1', 'reservations', row);

    respond = (call) => json(call.method === 'POST' ? { id: 41, version: 0 } : { id: 41, version: 1 });
    const result = await goOnlineAndFlush();

    expect(result.synced).toBe(4);
    expect(calls).toEqual([
      { method: 'POST', path: '/api/trips/t1/notes/reservations', body: { title: '午餐' } },
      { method: 'PATCH', path: '/api/trips/t1/notes/reservations/41', body: { title: '晚餐', expectedVersion: 0 } },
      { method: 'PATCH', path: '/api/trips/t1/notes/reservations/41', body: { phone: '03-1234', expectedVersion: 1 } },
      { method: 'DELETE', path: '/api/trips/t1/notes/reservations/41', body: undefined },
    ]);
  });

  it('離線新增後直接刪除：送伺服器 id', async () => {
    online = false;
    await deleteNote('t1', 'pretrip', await createNote<{ id: number; version: number }>('t1', 'pretrip', { title: '護照' }));
    respond = () => json({ id: 41, version: 0 });
    await goOnlineAndFlush();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /api/trips/t1/notes/pretrip', 'DELETE /api/trips/t1/notes/pretrip/41']);
  });

  it('同步後畫面還拿著暫時 id 的列，之後的修改直接送伺服器 id', async () => {
    online = false;
    const row = await createNote<{ id: number; version: number }>('t1', 'pretrip', { title: '護照' });
    respond = () => json({ id: 41, version: 0 });
    await goOnlineAndFlush();
    calls = [];

    respond = () => json({ id: 41, version: 1, title: '簽證' });
    expect(await updateNote('t1', 'pretrip', row, { title: '簽證' })).toEqual({ id: 41, version: 1, title: '簽證' });
    expect(calls).toEqual([{ method: 'PATCH', path: '/api/trips/t1/notes/pretrip/41', body: { title: '簽證', expectedVersion: 0 } }]);
  });

  it('線上但佇列還有沒送出的：新的寫入排在後面，不插隊直送', async () => {
    online = false;
    await deleteNote('t1', 'flights', { id: 1, version: 0 });
    online = true;
    respond = () => { throw new TypeError('Failed to fetch'); };
    vi.spyOn(getOfflineQueue(), 'flush').mockResolvedValue({ synced: 0, rejected: [] });

    await deleteNote('t1', 'flights', { id: 2, version: 0 });

    expect(calls).toEqual([]);
    expect((await getOfflineQueue().listPending()).map((op) => op.path)).toEqual([
      '/api/trips/t1/notes/flights/1?expectedVersion=0',
      '/api/trips/t1/notes/flights/2?expectedVersion=0',
    ]);
  });

  it('伺服器拒絕（409）照舊丟錯，不排入佇列', async () => {
    respond = () => json({ error: { code: 'STALE_ENTRY', message: '已被修改' } }, 409);
    await expect(updateNote('t1', 'flights', { id: 3, version: 2 }, { note: 'x' })).rejects.toMatchObject({ status: 409 });
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });

  it('排序不在離線範圍：離線時丟出「需要連線」', async () => {
    online = false;
    await expect(reorderNotes('t1', 'flights', [2, 1])).rejects.toThrow('需要連線');
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });
});

describe('筆記讀取快取疊加離線操作', () => {
  it('離線重新整理時，快取的筆記會顯示尚未送出的新增、修改、刪除', async () => {
    const server = { flights: [{ id: 1, version: 0, airline: 'JL' }, { id: 2, version: 0, airline: 'BR' }], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [] };
    respond = () => json(server);
    const load = () => fetch('/api/trips/t1/notes').then((r) => r.json());
    await getReadCache().read(notesKey('t1'), load);

    online = false;
    const created = await createNote<{ id: number }>('t1', 'pretrip', { title: '護照' });
    await updateNote('t1', 'flights', { id: 1, version: 0 }, { airline: 'NH' });
    await deleteNote('t1', 'flights', { id: 2, version: 0 });

    const shown = await getReadCache().read<typeof server>(notesKey('t1'), load);
    expect(shown.flights).toEqual([{ id: 1, version: 0, airline: 'NH' }]);
    expect(shown.pretripNotes.map((r: { id: number }) => r.id)).toEqual([created.id]);
  });
});
