import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useNotAdoptedToast } from '../../src/hooks/useNotAdoptedToast';
import type { ConflictRecord } from '../../src/lib/offline/conflictStore';
import { getToasts, resetToasts } from '../../src/lib/toastBus';
import { createVersionedRow } from './__helpers__/versionedRow';

type Row = Record<string, unknown> & { version: number };
const PATH = '/api/trips/t1/expenses/e1';
const V1: Row = { id: 'e1', title: '晚餐', payerId: 'a', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }], version: 1 };

async function conflicted(mine: Record<string, unknown>) {
  const server = createVersionedRow<Row>(V1);
  const { queue } = await server.openQueue();
  const edit = (shown: Row, changes: Record<string, unknown>) => ({ type: 'expense.patch', method: 'PATCH' as const, path: PATH, body: { ...changes, expectedVersion: shown.version }, base: shown });
  await queue.enqueue(edit(V1, mine));
  const v2 = server.partner({ amount: 1300 });
  await queue.flush();
  expect(await server.list()).toHaveLength(1);
  return { ...server, save: async (changes: Record<string, unknown>) => { server.partner(changes); await queue.markSaved(edit(v2, changes)); } };
}

afterEach(() => resetToasts());

describe('較早的衝突因為後來的存檔而收掉', () => {
  it('同組裡沒再輸入的欄位和存好的不同：說明沒有採用', async () => {
    const t = await conflicted({ amount: 1200, currency: 'USD' });
    await t.save({ amount: 1500 });
    expect(await t.list()).toEqual([]);
    expect(t.cloud()).toMatchObject({ amount: 1500, currency: 'JPY' });
    expect(t.notAdopted).toEqual([['currency']]);
  });

  it.each([
    ['全部重新輸入過', { amount: 1200, currency: 'USD' }, { amount: 1500, currency: 'TWD' }],
    ['只有重新輸入的欄位不同', { amount: 1200 }, { amount: 1500 }],
  ])('%s：不通知', async (_what, mine, saved) => {
    const t = await conflicted(mine);
    await t.save(saved);
    expect(await t.list()).toEqual([]);
    expect(t.notAdopted).toEqual([]);
  });

  it('通知寫出是哪一筆的哪一欄', () => {
    let emit!: (c: ConflictRecord, fields: string[]) => void;
    renderHook(() => useNotAdoptedToast((listener) => { emit = listener; return () => undefined; }));
    act(() => emit({ id: 1, accountId: 'u1', createdAt: '', kind: 'stale', type: 'expense.patch', method: 'PATCH', path: PATH, body: { currency: 'USD' }, base: V1, theirs: V1, fields: [] }, ['currency']));
    expect(getToasts()[0]!.message).toBe('「晚餐」較早改的幣別沒有採用，以你最後存的內容為準。');
  });
});
