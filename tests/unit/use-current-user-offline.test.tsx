/**
 * #1845 完全離線冷啟動：還原登入要連網，失敗時用本機記住的帳號留在 App 內，不導去登入頁。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useCurrentUser } from '../../src/hooks/useCurrentUser';
import { resetCurrentUserCache } from '../../src/lib/currentUserCache';
import { readAuthHint, writeAuthHint } from '../../src/lib/authHint';
import { getOfflineQueue } from '../../src/lib/offline';
import { createIdbQueueStore } from '../../src/lib/offline/queueStore';

const assumeAccount = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/auth', () => ({
  getNewApiAuth: () => ({
    isAuthenticated: () => true, getIdToken: () => null, assumeAccount,
    apiFetch: (path: string, init?: RequestInit) => fetch(path, init),
  }),
  getNewApiBase: () => '',
}));

let online = false;

beforeEach(() => {
  online = false;
  assumeAccount.mockClear();
  resetCurrentUserCache();
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.spyOn(global, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
});

afterEach(async () => {
  await getOfflineQueue().logout();
  vi.restoreAllMocks();
});

describe('離線冷啟動的目前使用者', () => {
  it('離線又還原不了登入時，用本機記住的帳號當目前使用者，不清掉已登入提示', async () => {
    await createIdbQueueStore().setAccountId('u1');
    writeAuthHint(true);

    const { result } = renderHook(() => useCurrentUser());

    await waitFor(() => expect(result.current.user).not.toBeUndefined());
    expect(result.current.user).toMatchObject({ id: 'u1' });
    expect(assumeAccount).toHaveBeenCalledWith('u1');
    expect(readAuthHint()).toBe(true);
  });

  it('離線但本機沒有記住的帳號（從沒登入或已登出）→ 未登入', async () => {
    const { result } = renderHook(() => useCurrentUser());

    await waitFor(() => expect(result.current.user).not.toBeUndefined());
    expect(result.current.user).toBeNull();
    expect(assumeAccount).not.toHaveBeenCalled();
  });

  it('有網路時連不上不算離線，照舊視為未登入', async () => {
    online = true;
    await createIdbQueueStore().setAccountId('u1');

    const { result } = renderHook(() => useCurrentUser());

    await waitFor(() => expect(result.current.user).not.toBeUndefined());
    expect(result.current.user).toBeNull();
    expect(assumeAccount).toHaveBeenCalledWith('u1');
  });

  it('伺服器明確回 401（登入已失效）時不用本機帳號', async () => {
    await createIdbQueueStore().setAccountId('u1');
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ error: { code: 'AUTH_REQUIRED' } }), { status: 401 }));

    const { result } = renderHook(() => useCurrentUser());

    await waitFor(() => expect(result.current.user).not.toBeUndefined());
    expect(result.current.user).toBeNull();
  });
});
