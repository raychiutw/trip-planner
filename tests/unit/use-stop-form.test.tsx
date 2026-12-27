import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readStop, useStopForm } from '../../src/hooks/useStopForm';
import { getOfflineQueue } from '../../src/lib/offline';

const STOP = { id: 5, version: 3, startTime: '09:00', endTime: '10:00', description: '原本', master: { poiId: 1, name: '金閣寺' } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let online = true;
let onWrite: () => Response;
let writes: unknown[];

beforeEach(async () => {
  online = true;
  writes = [];
  onWrite = () => json({ id: 5, version: 4 });
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch');
    if (init?.method !== 'PATCH') return json(STOP);
    writes.push(JSON.parse(String(init.body)));
    return onWrite();
  }));
  await getOfflineQueue().setAccount('u1');
});

afterEach(async () => {
  online = true;
  await getOfflineQueue().logout();
  vi.unstubAllGlobals();
});

async function edit(description: string) {
  const { result } = renderHook(() => useStopForm('t1', 5, 2));
  const stop = await readStop('t1', 5);
  act(() => result.current.accept(stop));
  act(() => result.current.setField('description')(description));
  return result;
}

it('離線按 ✓：排入待送並帶上改之前的內容，之後才能和旅伴的修改比對', async () => {
  const result = await edit('我的');
  online = false;
  await act(async () => { expect(await result.current.save()).toBe(true); });
  expect(await getOfflineQueue().listPending()).toMatchObject([{
    body: { description: '我的', expectedVersion: 3 },
    base: { title: '金閣寺', start_time: '09:00', end_time: '10:00', description: '原本' },
  }]);
});

it('旅伴先改過、重讀時斷線：不拿舊資料當最新版本，內容留在畫面上', async () => {
  const result = await edit('我的');
  onWrite = () => { online = false; return json({ error: { code: 'STALE_ENTRY' } }, 409); };
  await act(async () => { expect(await result.current.save()).toBe(false); });
  expect(result.current.failure).toEqual({ message: '無法載入最新版本；你的修改仍保留。', retry: true });
  expect(result.current.form.description).toBe('我的');
  expect(writes).toHaveLength(1);
  expect(getOfflineQueue().getSnapshot().pending).toBe(0);
});

it('存不了：說明內容還在、可以再試', async () => {
  const result = await edit('我的');
  onWrite = () => json({}, 500);
  await act(async () => { await result.current.save(); });
  expect(result.current.failure).toEqual({ message: '停留點沒有存到，輸入的內容還在。可以再試一次。', retry: true });
});

it('自己的離線修改剛變成衝突、畫面還沒換成旅伴的內容：先問，選保留才蓋掉', async () => {
  let server = { ...STOP };
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch');
    if (init?.method !== 'PATCH') return json(server);
    const body = JSON.parse(String(init.body)) as { description: string; expectedVersion: number };
    if (body.expectedVersion !== server.version) return json({ error: { code: 'STALE_ENTRY' } }, 409);
    server = { ...server, description: body.description, version: server.version + 1 };
    return json({ id: 5, version: server.version });
  }));
  const offline = await edit('離線改的');
  online = false;
  await act(async () => { await offline.current.save(); });
  server = { ...server, description: '旅伴的', version: 4 };
  online = true;
  const result = await edit('又改了');
  expect(result.current.saved.description).toBe('離線改的');
  await getOfflineQueue().flush();
  await act(async () => { expect(await result.current.save()).toBe(false); });
  expect(server.description).toBe('旅伴的');
  expect(result.current.conflictLabels).toEqual(['說明']);
  await act(async () => { expect(await result.current.save({ keepMine: true })).toBe(true); });
  expect(server.description).toBe('又改了');
});
