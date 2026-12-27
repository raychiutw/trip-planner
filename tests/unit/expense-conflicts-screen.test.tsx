import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import ConflictsScreen from '../../src/components/expense/ConflictsScreen';
import { ApiError } from '../../src/lib/errors';
import { createConflictInbox } from '../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore } from '../../src/lib/offline/conflictStore';
import { EXPENSE_OFFLINE_OPS } from '../../src/lib/expense/ops';
import { createOfflineQueue, type OfflineSend } from '../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../src/types/api';

const CTX = {
  currencies: [{ code: 'JPY', decimals: 0, countries: ['JP'] }, { code: 'KRW', decimals: 0, countries: ['KR'] }],
  memberName: (id: string) => ({ a: '大雄', b: '小美' } as Record<string, string>)[id] ?? null,
  userName: (id: string) => (id === 'u-b' ? '小美' : null),
};
const BASE = { id: 'e1', title: '居酒屋', amount: 12000, currency: 'JPY', payerId: 'a', splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }], version: 3 };
const THEIRS = { ...BASE, amount: 13200, updatedBy: 'u-b', version: 4 };

function err(status: number, code: string, extra: Record<string, unknown> = {}) {
  return new ApiError(code as ErrorCodeType, status, undefined, { error: { code, ...extra } });
}

function BackToExpense() {
  return <div data-testid="back-to-expense">{useLocation().search}</div>;
}

async function setup() {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const failures = [err(409, 'STALE_ENTRY', { current: THEIRS }), err(400, 'DATA_VALIDATION', { reason: 'CURRENCY_NOT_ALLOWED' })];
  const send: OfflineSend = async (method, path, body) => {
    calls.push({ method, path, body });
    const failure = failures.shift();
    if (failure) throw failure;
    return {};
  };
  const store = createMemoryConflictStore();
  const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS, conflicts: store });
  const inbox = createConflictInbox({ store, queue });
  await queue.setAccount('u1');
  await queue.enqueue({ type: 'expense.patch', method: 'PATCH', path: '/api/trips/t1/expenses/e1', body: { amount: 12500, expectedVersion: 3 }, base: BASE });
  await queue.enqueue({ type: 'expense.put', method: 'PUT', path: '/api/trips/t1/expenses/e2', body: { title: '藥妝店', currency: 'KRW', amount: 38000, payerId: 'a', splitMethod: 'equal', splits: [{ memberId: 'a' }] } });
  await queue.flush();
  await inbox.refresh();
  calls.length = 0;

  render(
    <MemoryRouter initialEntries={['/trip/t1/expense/conflicts']}>
      <Routes>
        <Route path="/trip/:tripId/expense/conflicts" element={<ConflictsScreen inbox={inbox} tripId="t1" ctx={CTX} />} />
        <Route path="/trip/:tripId/expense" element={<BackToExpense />} />
      </Routes>
    </MemoryRouter>,
  );
  return { calls, inbox };
}

describe('衝突待處理畫面', () => {
  it('逐筆一組：雙方的值依幣別格式化，沒有預先選好，被拒絕的有說明', async () => {
    await setup();
    expect(screen.getByRole('dialog', { name: '同步衝突' })).toBeTruthy();
    expect(screen.getAllByTestId('expense-conflict')).toHaveLength(2);

    const stale = within(screen.getByRole('group', { name: '居酒屋 · 金額與分攤（一起選）' }));
    expect(stale.getByRole('radio', { name: /^你的：.*12,500/ })).not.toBeChecked();
    expect(stale.getByRole('radio', { name: /^小美的：.*13,200/ })).not.toBeChecked();

    const rejected = within(screen.getByRole('group', { name: '藥妝店 · 被拒絕、請修正' }));
    expect(rejected.getByText(/幣別「KRW」已不在/)).toBeTruthy();
    expect(screen.getByText('已選 0 / 2 筆')).toBeTruthy();
  });

  it('「修正…」打開那筆的編輯視窗，已經選好的先套用', async () => {
    const { calls } = await setup();
    fireEvent.click(screen.getByRole('radio', { name: /^你的/ }));
    fireEvent.click(screen.getByRole('button', { name: '修正…' }));
    await waitFor(() => expect(screen.getByTestId('back-to-expense')).toHaveTextContent(/^\?op=edit&sel=e2&conflict=\d+$/));
    expect(calls).toHaveLength(1);
  });

  it('選好後按「完成」才套用：保留我的重送，捨棄的移除，全部處理完回到分帳', async () => {
    const { calls, inbox } = await setup();

    fireEvent.click(screen.getByRole('radio', { name: /^你的/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: '捨棄這筆' }));
    expect(screen.getByText('已選 2 / 2 筆')).toBeTruthy();
    expect(calls).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: '完成' }));

    await waitFor(() => expect(screen.getByTestId('back-to-expense')).toBeTruthy());
    expect(calls).toEqual([{ method: 'PATCH', path: '/api/trips/t1/expenses/e1', body: { amount: 12500, expectedVersion: 4 } }]);
    expect(inbox.getSnapshot().items).toEqual([]);
  });

  it('只選一部分也能完成，沒選的留到下次', async () => {
    const { inbox } = await setup();

    fireEvent.click(screen.getByRole('radio', { name: /^小美的/ }));
    fireEvent.click(screen.getByRole('button', { name: '完成' }));

    await waitFor(() => expect(screen.getByTestId('back-to-expense')).toBeTruthy());
    expect(inbox.getSnapshot().items).toHaveLength(1);
  });

  it('沒處理成功時視窗留著，可以再試一次', async () => {
    const { inbox } = await setup();
    const resolve = vi.spyOn(inbox, 'resolveAll').mockRejectedValueOnce(new Error('x'));
    fireEvent.click(screen.getByRole('radio', { name: /^你的/ }));
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(await screen.findByText('有變更沒處理成功，請再試一次。')).toBeTruthy();
    fireEvent.click(screen.getByTestId('expense-conflicts-discard-scrim'));
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await waitFor(() => expect(screen.getByTestId('back-to-expense')).toBeTruthy());
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it('沒有衝突時說明都已同步', async () => {
    const { inbox } = await setup();
    await inbox.resolve(inbox.getSnapshot().items[0]!, 'discard');
    await inbox.resolve(inbox.getSnapshot().items[0]!, 'discard');
    expect(await screen.findByText('沒有待處理的衝突')).toBeTruthy();
  });
});

describe('較早的衝突', () => {
  it('自己後來又改過：兩個選項與說明都標明哪一份較早', async () => {
    const store = createMemoryConflictStore();
    const queue = createOfflineQueue({ send: async () => ({}), store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS, conflicts: store });
    const inbox = createConflictInbox({ store, queue });
    await queue.setAccount('u1');
    const fields = ['amount', 'currency', 'splitMethod', 'splits'];
    await store.add('u1', { kind: 'stale', type: 'expense.patch', method: 'PATCH', path: '/api/trips/t1/expenses/e1', body: { amount: 12500, expectedVersion: 3 }, base: BASE, theirs: THEIRS, fields, earlier: fields });
    await inbox.refresh();
    render(<MemoryRouter><ConflictsScreen inbox={inbox} tripId="t1" ctx={CTX} /></MemoryRouter>);

    expect(screen.getByRole('radio', { name: /^你較早改的：.*12,500/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /^雲端目前的：.*13,200/ })).not.toBeChecked();
    expect(screen.getByText(/你後來又改過金額與分攤，選「你較早改的」會換回較早的內容。/)).toBeTruthy();
  });
});

describe('選好之後內容又換了', () => {
  const PATH = '/api/trips/t1/expenses/e1';
  type Fields = Record<string, unknown>;

  async function live() {
    let row: Fields & { version: number } = { id: 'e1', title: '晚餐', note: '備註', amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }], version: 1 };
    const send: OfflineSend = async (method, url, body) => {
      const { expectedVersion, ...fields } = (body ?? Object.fromEntries([...new URLSearchParams(url.split('?')[1])].map(([k, v]) => [k, Number(v)]))) as Fields;
      if (expectedVersion === undefined) throw err(400, 'DATA_VALIDATION');
      if (method !== 'PATCH' || expectedVersion !== row.version) throw err(409, 'STALE_ENTRY', { current: { ...row } });
      row = { ...row, ...fields, version: row.version + 1 };
      return { ...row };
    };
    const store = createMemoryConflictStore();
    const queue = createOfflineQueue({ send, store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS, conflicts: store });
    const inbox = createConflictInbox({ store, queue });
    await queue.setAccount('u1');
    return {
      row: () => row,
      partner: (fields: Fields) => { row = { ...row, ...fields, version: row.version + 1 }; },
      edit: (seen: Fields, fields: Fields) => queue.enqueue({ type: 'expense.patch', method: 'PATCH', path: PATH, body: { ...fields, expectedVersion: seen.version }, base: seen }),
      remove: (seen: Fields) => queue.enqueue({ type: 'expense.delete', method: 'DELETE', path: `${PATH}?expectedVersion=${String(seen.version)}`, base: seen }),
      sync: () => act(async () => { await queue.flush(); await inbox.refresh(); }),
      records: () => store.list('u1'),
      show: () => render(
        <MemoryRouter initialEntries={['/trip/t1/expense/conflicts']}>
          <Routes>
            <Route path="/trip/:tripId/expense/conflicts" element={<ConflictsScreen inbox={inbox} tripId="t1" ctx={CTX} />} />
            <Route path="/trip/:tripId/expense" element={<BackToExpense />} />
          </Routes>
        </MemoryRouter>,
      ),
    };
  }
  const choose = (name: RegExp) => fireEvent.click(screen.getByRole('radio', { name }));
  const done = () => fireEvent.click(screen.getByRole('button', { name: '完成' }));
  const asksAgain = async () => {
    expect(await screen.findByText('內容剛有更新，請重新選擇。')).toBeTruthy();
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
    expect(screen.queryByRole('dialog', { name: '還有沒儲存的變更' })).toBeNull();
  };

  it('保留對方的之後又問到我先前改的名稱：備註照選擇，名稱還在、再選一次', async () => {
    const t = await live();
    const seen = t.row();
    await t.edit(seen, { title: '我的店名' });
    await t.remove({ ...seen, title: '我的店名' });
    t.partner({ title: '旅伴店名' });
    await t.sync();
    await t.edit(t.row(), { note: '我的備註' });
    t.partner({ note: '旅伴備註' });
    await t.sync();
    t.show();
    choose(/^保留/);
    choose(/^對方的：旅伴備註/);
    done();
    await asksAgain();
    expect(await t.records()).toMatchObject([{ body: { title: '我的店名' }, fields: ['title'] }]);
    expect(t.row()).toMatchObject({ title: '旅伴店名', note: '旅伴備註' });

    choose(/^你的/);
    expect(screen.queryByText('內容剛有更新，請重新選擇。')).toBeNull();
    done();
    await waitFor(() => expect(screen.getByTestId('back-to-expense')).toBeTruthy());
    expect(t.row()).toMatchObject({ title: '我的店名', note: '旅伴備註' });
  });

  it('同時選了「保留」和「對方的」，旅伴剛好改回原本的值：留下旅伴的內容，較早的輸入不再問', async () => {
    const t = await live();
    const seen = t.row();
    await t.edit(seen, { title: 'A' });
    await t.remove({ ...seen, title: 'A' });
    t.partner({ title: '旅伴一' });
    await t.sync();
    await t.edit(t.row(), { title: 'B' });
    t.partner({ title: '旅伴二' });
    await t.sync();
    t.show();
    t.partner({ title: '旅伴一' });
    choose(/^保留/);
    choose(/^對方的：旅伴二/);
    done();
    await waitFor(() => expect(screen.getByTestId('back-to-expense')).toBeTruthy());
    expect(t.row()).toMatchObject({ title: '旅伴一' });
    expect(await t.records()).toEqual([]);
  });

  it('套用途中旅伴又改了：選「你的」不會蓋掉沒看過的內容', async () => {
    const t = await live();
    const seen = t.row();
    await t.edit(seen, { title: 'A' });
    await t.remove({ ...seen, title: 'A' });
    t.partner({ title: '旅伴一' });
    await t.sync();
    await t.edit(t.row(), { title: 'B' });
    t.partner({ title: '旅伴二' });
    await t.sync();
    t.show();
    t.partner({ title: '旅伴三' });
    choose(/^保留/);
    choose(/^你的：B/);
    done();
    await asksAgain();
    expect(t.row()).toMatchObject({ title: '旅伴三' });
    expect(await t.records()).toMatchObject([{ body: { title: 'B' }, theirs: { title: '旅伴三' } }]);
  });

  it('選好還沒按完成，背景同步換掉內容：清掉選擇並說明', async () => {
    const t = await live();
    await t.edit(t.row(), { title: 'A' });
    t.partner({ title: '旅伴一' });
    await t.sync();
    t.show();
    choose(/^你的：A/);
    await t.edit(t.row(), { note: '我的備註' });
    t.partner({ title: '旅伴二', note: '旅伴備註' });
    await t.sync();
    await asksAgain();
    expect(screen.getByText('已選 0 / 1 筆')).toBeTruthy();
    done();
    await waitFor(() => expect(screen.getByTestId('back-to-expense')).toBeTruthy());
    expect(t.row()).toMatchObject({ title: '旅伴二', note: '旅伴備註' });
    expect(await t.records()).toHaveLength(1);
  });

  it('背景同步後內容其實一樣：選擇保留', async () => {
    const t = await live();
    await t.edit(t.row(), { title: 'A' });
    t.partner({ title: '旅伴一' });
    await t.sync();
    t.show();
    choose(/^你的：A/);
    await t.edit({ ...t.row() }, { title: 'A' });
    t.partner({ updatedBy: 'u-b' });
    await t.sync();
    expect(screen.queryByText('內容剛有更新，請重新選擇。')).toBeNull();
    done();
    await waitFor(() => expect(screen.getByTestId('back-to-expense')).toBeTruthy());
    expect(t.row()).toMatchObject({ title: 'A' });
  });
});

describe('分帳頁的衝突入口', () => {
  it('這趟行程有待處理的衝突時顯示筆數，按「檢視」打開衝突視窗；別趟的不算', async () => {
    const { ConflictsEntry } = await import('../../src/components/expense/ConflictsEntry');
    const store = createMemoryConflictStore();
    const queue = createOfflineQueue({ send: async () => ({}), store: createMemoryQueueStore(), ops: EXPENSE_OFFLINE_OPS, conflicts: store });
    await queue.setAccount('u1');
    const inbox = createConflictInbox({ store, queue });
    const c = { kind: 'rejected' as const, type: 'expense.put', method: 'PUT' as const, fields: [], errorCode: 'DATA_VALIDATION' };
    await store.add('u1', { ...c, path: '/api/trips/t1/expenses/a' });
    await store.add('u1', { ...c, path: '/api/trips/t1/expenses/b' });
    await store.add('u1', { ...c, path: '/api/trips/t2/expenses/c' });
    await inbox.refresh();

    render(
      <MemoryRouter initialEntries={['/trip/t1/expense']}>
        <Routes>
          <Route path="/trip/:tripId/expense" element={<ConflictsEntry inbox={inbox} tripId="t1" />} />
          <Route path="/trip/:tripId/expense/conflicts" element={<div data-testid="conflicts" />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('2 筆同步衝突');
    fireEvent.click(screen.getByRole('button', { name: '檢視' }));
    expect(screen.getByTestId('conflicts')).toBeTruthy();
  });
});
