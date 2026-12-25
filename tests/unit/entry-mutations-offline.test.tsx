/**
 * #1845 停留點的 2 個離線操作（新增、修改）：不 mock apiClient，fetch 換成假網路，
 * 走真的 entryMutations → 佇列 → 送出。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEntry, deleteEntry, updateEntry } from '../../src/lib/entryMutations';
import { EVENT } from '../../src/lib/events';
import { getConflictInbox, getOfflineQueue, getReadCache, onOfflineConflict, onOfflineSynced } from '../../src/lib/offline';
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

  describe('離線期間旅伴也改過同一個停留點', () => {
    const BASE = { title: '金閣寺', start_time: '09:00', end_time: '10:00', description: '原本' };
    const LATEST = { id: 5, version: 5, startTime: '09:00', endTime: '10:00', description: '原本', master: { poiId: 1, name: '金閣寺' } };
    let latest: Record<string, unknown>;

    const editOffline = async (body: Record<string, unknown>) => {
      online = false;
      await updateEntry('t1', 5, 2, { ...body, expectedVersion: 3 }, { queueWhenOffline: true, base: BASE });
      respond = (call) => {
        if (call.method === 'GET') return json(latest);
        return (call.body as { expectedVersion?: number }).expectedVersion === 5
          ? json({ id: 5, version: 6 })
          : json({ error: { code: 'STALE_ENTRY', message: 'expected version 3, current 5' } }, 409);
      };
      online = true;
      return getOfflineQueue().flush();
    };
    const inbox = async () => {
      await getConflictInbox().refresh();
      return getConflictInbox().getSnapshot().items;
    };

    it('改的是不同欄位 → 自動合併重送，只送自己改的', async () => {
      latest = { ...LATEST, startTime: '09:30', description: '原本' };
      expect(await editOffline({ description: '我的', end_time: '11:00' })).toEqual({ synced: 1, rejected: [] });
      expect(writes().at(-1)!.body).toEqual({ description: '我的', end_time: '11:00', expectedVersion: 5 });
      expect(await inbox()).toEqual([]);
    });

    it('旅伴改成和我一樣 → 視為存好，不重送', async () => {
      latest = { ...LATEST, startTime: '09:30' };
      expect((await editOffline({ start_time: '09:30' })).synced).toBe(1);
      expect(writes()).toHaveLength(1);
    });

    it('改到同一欄 → 進同步衝突，畫面改顯示對方的；選「你的」以新版本送出', async () => {
      latest = { ...LATEST, startTime: '08:00' };
      const conflicted: unknown[] = [];
      const synced: unknown[] = [];
      const stop = [onOfflineConflict((op) => conflicted.push(op.args)), onOfflineSynced((op) => synced.push(op.args))];
      expect(await editOffline({ start_time: '10:00', description: '我的' })).toEqual({ synced: 0, rejected: [] });
      const [conflict] = await inbox();
      expect(conflict).toMatchObject({ kind: 'stale', fields: ['start_time'], base: BASE, theirs: { title: '金閣寺', start_time: '08:00', version: 5 } });
      expect(conflicted).toEqual([{ tripId: 't1', dayNum: 2, entryId: 5 }]);

      await getConflictInbox().resolve(conflict!.id, 'mine');
      expect(writes().at(-1)!.body).toEqual({ start_time: '10:00', description: '我的', expectedVersion: 5 });
      expect(synced).toEqual([{ tripId: 't1', dayNum: 2, entryId: 5 }]);
      expect(await inbox()).toEqual([]);
      stop.forEach((off) => off());
    });

    it('選「對方的」：衝突欄位不送，只有我改到的欄位仍送出', async () => {
      latest = { ...LATEST, startTime: '08:00' };
      await editOffline({ start_time: '10:00', description: '我的' });
      await getConflictInbox().resolve((await inbox())[0]!.id, 'theirs');
      expect(writes().at(-1)!.body).toEqual({ description: '我的', expectedVersion: 5 });
    });

    it('讀最新版本時又斷線 → 留在待送，不遺失', async () => {
      online = false;
      await updateEntry('t1', 5, 2, { description: '我的', expectedVersion: 3 }, { queueWhenOffline: true, base: BASE });
      respond = (call) => {
        if (call.method === 'GET') throw new TypeError('Failed to fetch');
        return json({ error: { code: 'STALE_ENTRY' } }, 409);
      };
      online = true;
      expect(await getOfflineQueue().flush()).toEqual({ synced: 0, rejected: [] });
      expect(getOfflineQueue().getSnapshot().pending).toBe(1);
      expect(await inbox()).toEqual([]);
    });

    it.each([
      ['儲存時就發現已刪除', (call: Call) => (call.method === 'GET' ? json(LATEST) : json({ error: { code: 'DATA_NOT_FOUND' } }, 404))],
      ['讀最新版本時發現已刪除', (call: Call) => (call.method === 'GET' ? json({ error: { code: 'DATA_NOT_FOUND' } }, 404) : json({ error: { code: 'STALE_ENTRY' } }, 409))],
    ])('%s → 內容留在同步衝突', async (_name, reply) => {
      online = false;
      await updateEntry('t1', 5, 2, { description: '我的', expectedVersion: 3 }, { queueWhenOffline: true, base: BASE });
      respond = reply;
      online = true;
      await getOfflineQueue().flush();
      expect(await inbox()).toMatchObject([{ kind: 'rejected', errorCode: 'DATA_NOT_FOUND', body: { description: '我的' }, base: { title: '金閣寺' } }]);
    });
  });

  it('卡片上直接改時間沒有版本號：照樣以最後寫入為準，被拒絕時留在同步衝突', async () => {
    online = false;
    await updateEntry('t1', 5, 2, { start_time: '12:00' }, { queueWhenOffline: true, base: { title: '金閣寺', start_time: '09:00', end_time: '11:00', description: null } });
    respond = () => json({ error: { code: 'DATA_VALIDATION' } }, 400);
    online = true;
    await getOfflineQueue().flush();
    expect(writes()).toEqual([{ method: 'PATCH', path: '/api/trips/t1/entries/5', body: { start_time: '12:00' } }]);
    await getConflictInbox().refresh();
    expect(getConflictInbox().getSnapshot().items).toMatchObject([{ kind: 'rejected', errorCode: 'DATA_VALIDATION', base: { title: '金閣寺' }, body: { start_time: '12:00' } }]);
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
