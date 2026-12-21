import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ApiError } from '../../src/lib/errors';
import { useOfflineRejectionToast } from '../../src/hooks/useOfflineRejectionToast';
import type { OfflineRejection } from '../../src/lib/offline/queueEngine';
import { getToasts, resetToasts } from '../../src/lib/toastBus';
import type { ErrorCodeType } from '../../src/types/api';

function emitter() {
  const listeners = new Set<(r: OfflineRejection) => void>();
  return {
    subscribe: (fn: (r: OfflineRejection) => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    emit: (r: OfflineRejection) => { for (const fn of listeners) fn(r); },
  };
}

afterEach(() => resetToasts());

describe('沒進衝突待處理的被拒絕寫入', () => {
  it('不再被默默丟掉：顯示錯誤提示，說明哪一筆沒存進去', () => {
    const bus = emitter();
    renderHook(() => useOfflineRejectionToast(bus.subscribe));

    act(() => bus.emit({
      op: { type: 'note.update', method: 'PATCH', path: '/api/trips/t1/notes/1', seq: 1, accountId: 'u1', createdAt: '' },
      error: new ApiError('DATA_VALIDATION' as ErrorCodeType, 400),
    }));

    const [toast] = getToasts();
    expect(toast.type).toBe('error');
    expect(toast.message).toMatch(/^離線時的變更沒有存進去：/);
  });

  it('卸載後不再提示', () => {
    const bus = emitter();
    const { unmount } = renderHook(() => useOfflineRejectionToast(bus.subscribe));
    unmount();

    bus.emit({ op: { type: 'note.update', method: 'PATCH', path: '/x', seq: 1, accountId: 'u1', createdAt: '' }, error: new ApiError('DATA_VALIDATION' as ErrorCodeType, 400) });

    expect(getToasts()).toEqual([]);
  });
});
