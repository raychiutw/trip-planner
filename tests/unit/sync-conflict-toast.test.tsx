import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getToasts, resetToasts } from '../../src/lib/toastBus';
import type { ConflictRecord } from '../../src/lib/offline/conflictStore';
import type { QueuedOp } from '../../src/lib/offline/queueStore';

const bus = vi.hoisted(() => ({ emit: (_op: unknown, _conflict: unknown) => {} }));
vi.mock('../../src/lib/offline', () => ({
  onOfflineConflict: (fn: (op: unknown, conflict: unknown) => void) => { bus.emit = fn; return () => { bus.emit = () => {}; }; },
}));

const { useSyncConflictToast } = await import('../../src/hooks/useSyncConflictToast');

const conflictOn = (tripId: string, over: Partial<ConflictRecord> = {}) =>
  bus.emit({ type: 'entry.update', args: { tripId } } as unknown as QueuedOp, { path: `/api/trips/${tripId}/entries/1`, ...over } as ConflictRecord);
const open = (bannerInView: boolean) => renderHook(() => useSyncConflictToast('t1', () => bannerInView), { wrapper: MemoryRouter });

afterEach(() => resetToasts());

describe('同步衝突的通知', () => {
  it('橫幅看得到時不再跳通知', () => {
    open(true);
    conflictOn('t1');
    expect(getToasts()).toEqual([]);
  });

  it('橫幅看不到時（捲下去或被其他畫面蓋住）照常通知，可以直接檢視', () => {
    open(false);
    conflictOn('t1');
    expect(getToasts()).toMatchObject([{ message: '離線時改的停留點有同步衝突', type: 'error', action: { label: '檢視' } }]);
  });

  it('筆記的衝突說是筆記', () => {
    open(false);
    bus.emit({ type: 'note.update', args: { tripId: 't1' } }, { path: '/api/trips/t1/notes/flights/1' });
    expect(getToasts()).toMatchObject([{ message: '離線時改的筆記有同步衝突', type: 'error', action: { label: '檢視' } }]);
  });

  it('分帳的衝突不在這裡通知', () => {
    open(false);
    bus.emit({ type: 'expense.patch', args: { tripId: 't1' } }, { path: '/api/trips/t1/expenses/1' });
    expect(getToasts()).toEqual([]);
  });

  it('別趟行程的衝突、沒有權限的衝突不在這裡通知', () => {
    open(false);
    conflictOn('t2');
    conflictOn('t1', { errorCode: 'PERM_DENIED' });
    expect(getToasts()).toEqual([]);
  });
});
