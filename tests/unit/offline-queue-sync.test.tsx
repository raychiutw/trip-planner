import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OfflineQueueStatus } from '../../src/components/OfflineQueueStatus';
import { ApiError } from '../../src/lib/errors';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import { unsavedEdits } from '../../src/lib/unsavedEdits';

const OPS = [{ type: 'note.create' }];

function setNavigatorOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { value: online, configurable: true });
}

async function seededQueue(send: OfflineSend, count: number) {
  const store = createMemoryQueueStore();
  const seed = createOfflineQueue({ send, store, ops: OPS });
  await seed.setAccount('u1');
  for (let i = 0; i < count; i++) await seed.enqueue({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes', body: { i } });
  return createOfflineQueue({ send, store, ops: OPS });
}

describe('離線佇列接上 app', () => {
  it('離線冷啟動時，提示列出記住的帳號尚未送出的筆數', async () => {
    setNavigatorOnline(false);
    const calls: string[] = [];
    const queue = await seededQueue(async (_m, path) => { calls.push(path); throw new ApiError('NET_OFFLINE', 0); }, 2);

    render(<OfflineQueueStatus queue={queue} userId={null} />);

    await waitFor(() => expect(screen.getByTestId('offline-pending-count').textContent).toBe('2 筆尚未送出'));
    expect(calls).toEqual([]);
  });

  it('帳號確認後送出佇列，筆數歸零', async () => {
    setNavigatorOnline(true);
    const calls: string[] = [];
    const queue = await seededQueue(async (_m, path) => { calls.push(path); return {}; }, 2);

    const { rerender } = render(<OfflineQueueStatus queue={queue} userId={undefined} />);
    await waitFor(() => expect(queue.getSnapshot().pending).toBe(2));
    expect(calls).toEqual([]);

    rerender(<OfflineQueueStatus queue={queue} userId="u1" />);

    await waitFor(() => expect(calls).toHaveLength(2));
    await waitFor(() => expect(queue.getSnapshot().pending).toBe(0));
  });

  it('確認帳號時留著沒存到的草稿，換帳號才清掉', async () => {
    const queue = await seededQueue(async () => ({}), 0);
    const kept = () => unsavedEdits.ofTrip('t1').length;
    const { rerender } = render(<OfflineQueueStatus queue={queue} userId="u1" />);
    unsavedEdits.keep({ tripId: 't1', entryId: 1, field: 'time', base: { end: '10:30' }, mine: { end: '11:15' }, failure: { status: 500 } }, unsavedEdits.nextTurn(), () => () => undefined);
    rerender(<OfflineQueueStatus queue={queue} userId={undefined} />);
    rerender(<OfflineQueueStatus queue={queue} userId="u1" />);
    expect(kept()).toBe(1);
    rerender(<OfflineQueueStatus queue={queue} userId="u2" />);
    expect(kept()).toBe(0);
  });

  it('恢復連線時重送', async () => {
    setNavigatorOnline(false);
    let online = false;
    const calls: string[] = [];
    const queue = await seededQueue(async (_m, path) => {
      calls.push(path);
      if (!online) throw new ApiError('NET_OFFLINE', 0);
      return {};
    }, 1);

    render(<OfflineQueueStatus queue={queue} userId="u1" />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(queue.getSnapshot().pending).toBe(1);

    online = true;
    setNavigatorOnline(true);
    act(() => { window.dispatchEvent(new Event('online')); });

    await waitFor(() => expect(queue.getSnapshot().pending).toBe(0));
    expect(calls).toHaveLength(2);
  });

  it('短暫斷線（還沒顯示離線）後收到 online 事件也會重送', async () => {
    setNavigatorOnline(true);
    let reachable = false;
    const calls: string[] = [];
    const queue = await seededQueue(async (_m, path) => {
      calls.push(path);
      if (!reachable) throw new ApiError('NET_TIMEOUT', 0);
      return {};
    }, 1);

    render(<OfflineQueueStatus queue={queue} userId="u1" />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(queue.getSnapshot().pending).toBe(1);

    reachable = true;
    act(() => { window.dispatchEvent(new Event('online')); });

    await waitFor(() => expect(queue.getSnapshot().pending).toBe(0));
    expect(calls).toHaveLength(2);
  });
});
