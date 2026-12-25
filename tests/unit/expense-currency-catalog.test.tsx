import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { __resetCurrencyCatalog, useCurrencyCatalog } from '../../src/lib/expense/currencyCatalog';

const LIST = [{ code: 'TWD', name: '新台幣', decimals: 0, countries: ['TW'] }];
const ok = () => new Response(JSON.stringify({ items: LIST }), { status: 200, headers: { 'content-type': 'application/json' } });
let fetchCurrencies: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  __resetCurrencyCatalog();
  vi.useFakeTimers();
  fetchCurrencies = vi.fn().mockRejectedValueOnce(new TypeError('Load failed')).mockImplementation(async () => ok());
  vi.stubGlobal('fetch', fetchCurrencies);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

describe('幣別清單第一次沒抓到', () => {
  it('頁面開著時自己再試，不必重新整理', async () => {
    const { result } = renderHook(() => useCurrencyCatalog());
    await flush();
    expect(result.current).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(result.current).toEqual(LIST);
    expect(fetchCurrencies).toHaveBeenCalledTimes(2);
  });

  it('恢復連線時馬上再試', async () => {
    const { result } = renderHook(() => useCurrencyCatalog());
    await flush();
    act(() => { window.dispatchEvent(new Event('online')); });
    await flush();
    expect(result.current).toEqual(LIST);
  });

  it('離開頁面後不再試', async () => {
    const { unmount } = renderHook(() => useCurrencyCatalog());
    await flush();
    unmount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchCurrencies).toHaveBeenCalledTimes(1);
  });
});
