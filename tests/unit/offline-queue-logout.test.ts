import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { logoutSession } from '../../src/lib/logout';
import { createIdbQueueStore } from '../../src/lib/offline/queueStore';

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
});
