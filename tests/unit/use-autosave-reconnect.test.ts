// @vitest-environment jsdom
/** 存失敗後只在真的斷線又恢復時自動重送；其他請求成功不算，否則會一直重送同一筆（#1933）。 */
import { it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAutosave } from '../../src/hooks/useAutosave';
import { reportFetchResult } from '../../src/lib/networkBus';

async function failOnce() {
  const save = vi.fn().mockRejectedValue(new Error('伺服器忙碌'));
  const { result } = renderHook(() => useAutosave<{ note: string }>({ scopeKey: 'entry', save }));
  act(() => result.current.patch({ note: '改走小路' }));
  await act(async () => { await result.current.flush(); });
  expect(result.current.state).toBe('error');
  return { save, result };
}

it('連線正常時別的請求成功：維持錯誤，等使用者重試', async () => {
  const { save, result } = await failOnce();
  await act(async () => reportFetchResult(true));
  expect(save).toHaveBeenCalledTimes(1);
  expect(result.current.state).toBe('error');
});

it('斷線後恢復：自動重送', async () => {
  const { save, result } = await failOnce();
  await act(async () => reportFetchResult(false));
  save.mockResolvedValue({});
  await act(async () => reportFetchResult(true));
  expect(save).toHaveBeenCalledTimes(2);
  expect(result.current.hasUnsaved()).toBe(false);
});
