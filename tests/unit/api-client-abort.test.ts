/**
 * 請求被取消（換頁、元件卸載）不是離線：錯誤分類成 NET_ABORTED，也不讓連線狀態變成離線（#1832）。
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { apiFetch, apiFetchRaw } from '../../src/lib/apiClient';
import { registerNetworkCallbacks } from '../../src/lib/networkBus';
import { ApiError } from '../../src/lib/errors';

function rejectWithAbortSignal() {
  vi.spyOn(global, 'fetch').mockImplementation((_input, init) => new Promise((_resolve, reject) => {
    const signal = init?.signal;
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
}

function watchOffline() {
  const onOffline = vi.fn();
  const unsubscribe = registerNetworkCallbacks(onOffline, () => {});
  return { onOffline, unsubscribe };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('請求被取消', () => {
  it('apiFetch：呼叫端 abort → NET_ABORTED，且不回報離線', async () => {
    rejectWithAbortSignal();
    const { onOffline, unsubscribe } = watchOffline();
    const ctl = new AbortController();
    const p = apiFetch('/trips', { signal: ctl.signal }).catch((e) => e);
    ctl.abort();
    const err = await p;
    unsubscribe();
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('NET_ABORTED');
    expect(onOffline).not.toHaveBeenCalled();
  });

  it('apiFetchRaw：呼叫端 abort → NET_ABORTED，且不回報離線', async () => {
    rejectWithAbortSignal();
    const { onOffline, unsubscribe } = watchOffline();
    const ctl = new AbortController();
    const p = apiFetchRaw('/trips', { signal: ctl.signal }).catch((e) => e);
    ctl.abort();
    const err = await p;
    unsubscribe();
    expect((err as ApiError).code).toBe('NET_ABORTED');
    expect(onOffline).not.toHaveBeenCalled();
  });

  it('逾時（TimeoutError）仍算連線問題並回報離線', async () => {
    rejectWithAbortSignal();
    const { onOffline, unsubscribe } = watchOffline();
    const ctl = new AbortController();
    const p = apiFetch('/trips', { signal: ctl.signal }).catch((e) => e);
    ctl.abort(new DOMException('timeout', 'TimeoutError'));
    const err = await p;
    unsubscribe();
    expect(['NET_TIMEOUT', 'NET_OFFLINE']).toContain((err as ApiError).code);
    expect(onOffline).toHaveBeenCalledTimes(1);
  });

  it('網路失敗（TypeError）照舊回報離線', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const { onOffline, unsubscribe } = watchOffline();
    const err = await apiFetch('/trips').catch((e) => e);
    unsubscribe();
    expect(['NET_TIMEOUT', 'NET_OFFLINE']).toContain((err as ApiError).code);
    expect(onOffline).toHaveBeenCalledTimes(1);
  });

  it('取消不跳錯誤提示（嚴重度 minor）', () => {
    expect(ApiError.fromNetworkError(new DOMException('aborted', 'AbortError')).severity).toBe('minor');
  });
});
