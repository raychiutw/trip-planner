import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { logoutSession } from '../../src/lib/logout';
import { createIdbQueueStore } from '../../src/lib/offline/queueStore';
import { createOfflineQueue } from '../../src/lib/offline/queueEngine';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createIdbReadCacheStore } from '../../src/lib/offline/readCache';

describe('登出清除離線佇列', () => {
  it('logoutSession 清掉目前帳號的佇列與記住的帳號，其他帳號不動', async () => {
    const store = createIdbQueueStore();
    await store.setAccountId('u1');
    await store.append('u1', { type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: {} });
    await store.append('u2', { type: 'note.create', method: 'POST', path: '/api/trips/t2/notes', body: {} });

    await logoutSession();

    expect(await store.list('u1')).toEqual([]);
    expect(await store.getAccountId()).toBeNull();
    expect(await store.list('u2')).toHaveLength(1);
  });

  it('logoutSession 清掉本機的行程與筆記讀取快取', async () => {
    const cache = createIdbReadCacheStore();
    await cache.put('u1', '/api/trips/t1/notes', { flights: [] });

    await logoutSession();

    expect(await cache.get('u1', '/api/trips/t1/notes')).toBeUndefined();
  });

  it.each(['等鎖時', '寫入時'])('線上存檔還沒收尾就登出（%s）：本機不留下存好的值，再登入別的帳號也沒有', async (when) => {
    const store = createMemoryQueueStore();
    let release = () => {};
    let reached = () => {};
    const isReached = new Promise<void>((resolve) => { reached = resolve; });
    const held = new Promise<void>((resolve) => { release = resolve; });
    const remember = store.rememberSaved;
    if (when === '寫入時') store.rememberSaved = async (...args) => { reached(); await held; return remember(...args); };
    const queue = createOfflineQueue({
      send: async () => ({}), store, conflicts: createMemoryConflictStore(), ops: EXPENSE_OFFLINE_OPS,
      ...(when === '等鎖時' && { lock: async (_name, fn) => { reached(); await held; return fn(); } }),
    });
    await queue.setAccount('u1');
    const path = '/api/trips/t1/expenses/e1';
    const saving = queue.markSaved({ type: 'expense.patch', method: 'PATCH', path, body: { amount: 1200, expectedVersion: 1 }, base: { amount: 1000, version: 1 } });
    await isReached;
    await queue.logout();
    await queue.setAccount('u2');
    release();
    await saving;
    expect(await store.savedFields('u1', path)).toEqual({});
  });

  it('等鎖時登出，別的分頁重新登入同一個帳號並排入修改：不清掉新排入的', async () => {
    const store = createMemoryQueueStore();
    const conflicts = createMemoryConflictStore();
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    const openTab = () => createOfflineQueue({ send: async () => ({}), store, conflicts, ops: EXPENSE_OFFLINE_OPS, lock: async (_name, fn) => { await held; return fn(); } });
    const [tabA, tabB] = [openTab(), openTab()];
    const edit = (id: string) => ({ type: 'expense.patch', method: 'PATCH' as const, path: `/api/trips/t1/expenses/${id}`, body: { amount: 1200, expectedVersion: 1 }, base: { amount: 1000, version: 1 } });
    await tabA.setAccount('u1');
    const saving = tabA.markSaved(edit('e1'));
    await new Promise((resolve) => { setTimeout(resolve); });
    await tabA.logout();
    await tabB.setAccount('u1');
    await tabB.enqueue(edit('e2'));
    release();
    await saving;
    expect(await store.list('u1')).toHaveLength(1);
  });
});
