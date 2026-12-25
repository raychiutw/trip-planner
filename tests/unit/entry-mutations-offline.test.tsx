/**
 * #1845 停留點的 2 個離線操作（新增、修改）：不 mock apiClient，fetch 換成假網路，
 * 走真的 entryMutations → 佇列 → 送出。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEntry, deleteEntry, updateEntry } from '../../src/lib/entryMutations';
import { EVENT } from '../../src/lib/events';
import { getOfflineQueue, getReadCache } from '../../src/lib/offline';
import { daysKey } from '../../src/lib/offline/tripOfflineOps';

type Call = { method: string; path: string; body: unknown };

let online = true;
let calls: Call[] = [];
let respond: (call: Call) => Response = () => json({});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function listen() {
  const events: Array<Record<string, unknown>> = [];
  const h = (e: Event) => events.push((e as CustomEvent).detail as Record<string, unknown>);
  window.addEventListener(EVENT.entryUpdated, h);
  return { events, off: () => window.removeEventListener(EVENT.entryUpdated, h) };
}

beforeEach(async () => {
  online = true;
  calls = [];
  respond = () => json({});
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch');
    const u = new URL(url, 'http://x');
    const call = { method: init?.method ?? 'GET', path: u.pathname + u.search, body: init?.body ? JSON.parse(String(init.body)) : undefined };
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

const writes = () => calls.filter((c) => c.method !== 'GET' && !c.path.includes('recompute'));

describe('離線時的停留點寫入', () => {
  it('新增：回傳成功與暫時 id、通知畫面重抓，連線後才 POST', async () => {
    online = false;
    const L = listen();
    const r = await createEntry('t1', 2, { name: '金閣寺', source: 'custom', lat: 35, lng: 135 }, { queueWhenOffline: true });
    L.off();

    expect(r.ok).toBe(true);
    const id = r.ok ? r.data.id! : 0;
    expect(id).toBeLessThan(0);
    if (r.ok) expect(await r.recompute).toBe(true);
    expect(L.events).toEqual([{ tripId: 't1', entryId: id, dayNum: 2 }]);
    expect(writes()).toEqual([]);

    respond = () => json({ id: 55 });
    online = true;
    await getOfflineQueue().flush();
    expect(writes()).toEqual([{ method: 'POST', path: '/api/trips/t1/days/2/entries', body: { name: '金閣寺', source: 'custom', lat: 35, lng: 135 } }]);
  });

  it('離線新增後再改時間：同步時改用伺服器 id', async () => {
    online = false;
    const r = await createEntry('t1', 2, { name: '金閣寺', source: 'custom' }, { queueWhenOffline: true });
    const id = r.ok ? r.data.id! : 0;
    const u = await updateEntry('t1', id, 2, { start_time: '10:00' }, { queueWhenOffline: true });
    expect(u.ok).toBe(true);

    respond = (call) => json(call.method === 'POST' ? { id: 55 } : { id: 55 });
    online = true;
    await getOfflineQueue().flush();
    expect(writes()).toEqual([
      { method: 'POST', path: '/api/trips/t1/days/2/entries', body: { name: '金閣寺', source: 'custom' } },
      { method: 'PATCH', path: '/api/trips/t1/entries/55', body: { start_time: '10:00' } },
    ]);
  });

  it('沒有選擇離線排入的呼叫端，離線時照舊回失敗並顯示「需要連線」', async () => {
    online = false;
    const r = await createEntry('t1', 2, { name: 'X', source: 'custom' });
    expect(r).toMatchObject({ ok: false, status: 0 });
    expect(r.ok ? '' : r.message).toContain('需要連線');
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });

  it('修改時間以外的欄位（例如換天）不排入，離線時回「需要連線」', async () => {
    online = false;
    const r = await updateEntry('t1', 5, 2, { day_id: 9 }, { queueWhenOffline: true });
    expect(r.ok).toBe(false);
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });

  it('帶版本號的修改照樣排入；自己先前排的修改同步後，改用新的版本號', async () => {
    online = false;
    await updateEntry('t1', 5, 2, { start_time: '10:00' }, { queueWhenOffline: true });
    const r = await updateEntry('t1', 5, 2, { description: '說明', expectedVersion: 3 }, { queueWhenOffline: true });
    expect(r).toMatchObject({ ok: true, queued: true });

    let version = 3;
    respond = () => json({ id: 5, version: ++version });
    online = true;
    expect((await getOfflineQueue().flush()).rejected).toEqual([]);
    expect(writes().map((c) => c.body)).toEqual([{ start_time: '10:00' }, { description: '說明', expectedVersion: 4 }]);
  });

  it('離線期間別人也改過 → 版本號不跟著換，由伺服器擋下，不蓋掉別人的修改', async () => {
    online = false;
    await updateEntry('t1', 5, 2, { start_time: '10:00' }, { queueWhenOffline: true });
    await updateEntry('t1', 5, 2, { description: '說明', expectedVersion: 3 }, { queueWhenOffline: true });

    respond = (call) => ((call.body as { expectedVersion?: number }).expectedVersion === undefined
      ? json({ id: 5, version: 5 })
      : json({ error: { code: 'STALE_ENTRY', message: 'expected version 3, current 5' } }, 409));
    online = true;
    const { rejected } = await getOfflineQueue().flush();
    expect(writes()[1]!.body).toEqual({ description: '說明', expectedVersion: 3 });
    expect(rejected.map(({ error }) => error.code)).toEqual(['STALE_ENTRY']);
  });

  it('刪除停留點不在離線範圍：離線時回「需要連線」', async () => {
    online = false;
    const r = await deleteEntry('t1', 5, 2);
    expect(r.ok ? '' : r.message).toContain('需要連線');
  });

  it('伺服器拒絕（400）照舊回失敗，不排入', async () => {
    respond = () => json({ error: { code: 'DATA_VALIDATION', message: '抵達時間需早於離開時間' } }, 400);
    const r = await updateEntry('t1', 5, 2, { start_time: '12:00' }, { queueWhenOffline: true });
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(getOfflineQueue().getSnapshot().pending).toBe(0);
  });
});

describe('行程讀取快取疊加離線的停留點操作', () => {
  it('離線重新整理時，快取的天數顯示離線新增的停留點與改過的時間', async () => {
    const server = [
      { id: 1, dayNum: 1, timeline: [{ id: 10, title: 'A', startTime: '09:00' }] },
      { id: 2, dayNum: 2, timeline: [] },
    ];
    respond = () => json(server);
    const load = () => fetch('/api/trips/t1/days?all=1').then((r) => r.json());
    await getReadCache().read(daysKey('t1', true), load);

    online = false;
    const r = await createEntry('t1', 2, { name: '金閣寺', source: 'custom', lat: 35, lng: 135 }, { queueWhenOffline: true });
    await updateEntry('t1', 10, 1, { start_time: '10:30' }, { queueWhenOffline: true });

    const shown = await getReadCache().read<typeof server>(daysKey('t1', true), load);
    expect(shown[0]!.timeline).toEqual([{ id: 10, title: 'A', startTime: '10:30', time: '10:30' }]);
    expect(shown[1]!.timeline).toEqual([expect.objectContaining({ id: r.ok ? r.data.id : 0, title: '金閣寺', dayId: 2, master: expect.objectContaining({ name: '金閣寺', lat: 35, lng: 135 }) })]);
  });
});
