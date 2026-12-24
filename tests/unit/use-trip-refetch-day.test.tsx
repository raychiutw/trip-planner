/** 重讀某一天時，畫面要留著原本的資料：清掉的話時間軸會整段重掛，展開與編輯到一半的內容都不見（#1933）。 */
import { it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/api/typed', () => ({ typedApi: { get }, unwrap: (v: unknown) => v }));
vi.mock('../../src/lib/offline', () => ({
  getReadCache: () => ({ read: (_key: string, load: () => Promise<unknown>) => load(), update: async () => {}, peek: async () => undefined }),
  onOfflineSynced: () => () => {},
}));

import { useTrip } from '../../src/hooks/useTrip';

const day = (label: string) => ({ id: 1, dayNum: 1, label, timeline: [] });
let answerDay: (value: unknown) => void;

beforeEach(() => {
  get.mockReset();
  get.mockImplementation((path: string) => {
    if (path === '/api/trips/{id}') return Promise.resolve({ id: 't1' });
    if (path === '/api/trips/{id}/days') return Promise.resolve([day('舊')]);
    return new Promise((resolve) => { answerDay = resolve; });
  });
});

it('等待期間重新 render 仍是原本的資料，回來後換成新的', async () => {
  const { result, rerender } = renderHook(() => useTrip('t1'));
  await waitFor(() => expect(result.current.allDays[1]?.label).toBe('舊'));
  act(() => result.current.refetchDay(1));
  rerender();
  expect(result.current.allDays[1]?.label).toBe('舊');
  await act(async () => answerDay(day('新')));
  expect(result.current.allDays[1]?.label).toBe('新');
  expect(result.current.currentDay?.label).toBe('新');
});
