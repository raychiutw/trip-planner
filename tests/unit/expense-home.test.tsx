import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useExpenseHome, type ExpenseHomeOptions } from '../../src/components/expense/useExpenseHome';
import type { ExpenseLedger } from '../../src/lib/expense/types';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const E1 = '22222222-2222-4222-8222-222222222222';

const CURRENCIES = [
  { code: 'TWD', name: '新台幣', decimals: 0, countries: ['TW'] },
  { code: 'JPY', name: '日圓', decimals: 0, countries: ['JP'] },
  { code: 'KRW', name: '韓元', decimals: 0, countries: ['KR'] },
];

function ledger(over: Partial<ExpenseLedger> = {}): ExpenseLedger {
  return {
    tripId: 't1',
    settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: null, rates: {}, version: 1, updatedAt: null },
    members: [
      { id: A, name: '阿明', userId: 'u1', defaultIncluded: true, defaultShares: 1, sortOrder: 0, version: 0 },
      { id: B, name: '小美', userId: 'u2', defaultIncluded: true, defaultShares: 1, sortOrder: 1, version: 1 },
      { id: C, name: '小宇', userId: null, defaultIncluded: true, defaultShares: 1, sortOrder: 2, version: 1 },
    ],
    expenses: [{
      id: E1, currency: 'JPY', amount: 4800, payerId: A, splitMethod: 'equal',
      splits: [{ memberId: A }, { memberId: B }, { memberId: C }],
      title: '一蘭拉麵', date: '2027-03-12', category: 'food', note: null,
      createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 1, createdAt: '2027-03-12T10:00:00Z', updatedAt: '2027-03-12T10:00:00Z',
    }],
    repayments: [],
    myMemberId: B,
    canWrite: true,
    ...over,
  };
}

function Harness(props: ExpenseHomeOptions) {
  const home = useExpenseHome(props);
  return (
    <>
      <div data-testid="actions">{home.actions}</div>
      <div data-testid="main">{home.main}</div>
      <div data-testid="pane">{home.pane}</div>
      {home.overlays}
    </>
  );
}

function setup(over: Partial<ExpenseHomeOptions> = {}, url = '/trip/t1/expense') {
  const submit = vi.fn().mockResolvedValue(undefined);
  const l = over.ledger ?? ledger();
  render(
    <MemoryRouter initialEntries={[url]}>
      <Harness ledger={l} canWrite={l.canWrite} currencies={CURRENCIES} submit={submit} desktop={false} today="2027-03-14" {...over} />
    </MemoryRouter>,
  );
  return { submit };
}

describe('帳本列表', () => {
  it('每列顯示名稱、付款人、金額與我的份', () => {
    setup();
    const row = screen.getByRole('button', { name: /一蘭拉麵/ });
    expect(row).toHaveTextContent('阿明付');
    expect(row).toHaveTextContent('¥4,800');
    expect(row).toHaveTextContent('你的份 ¥1,600');
  });

  it('自己付的那筆顯示借出的金額', () => {
    setup({ ledger: ledger({ myMemberId: A }) });
    expect(screen.getByRole('button', { name: /一蘭拉麵/ })).toHaveTextContent('你借出 ¥3,200');
  });
});

describe('viewer 唯讀', () => {
  it('帳本首頁沒有新增支出，右鍵也不出編輯選單', () => {
    setup({ ledger: ledger({ canWrite: false }) });
    expect(screen.queryByRole('button', { name: '新增支出' })).toBeNull();
    fireEvent.contextMenu(screen.getByRole('button', { name: /一蘭拉麵/ }));
    expect(screen.queryByRole('menuitem', { name: '編輯…' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: '刪除' })).toBeNull();
  });

  it('看不到新增、編輯、刪除的入口', () => {
    setup({ ledger: ledger({ canWrite: false }) }, `/trip/t1/expense?op=detail&sel=${E1}`);
    expect(screen.queryByRole('button', { name: '新增支出' })).toBeNull();
    expect(screen.queryByRole('button', { name: '編輯' })).toBeNull();
    expect(screen.queryByRole('button', { name: '刪除支出' })).toBeNull();
    expect(screen.getAllByText('一蘭拉麵').length).toBeGreaterThan(0);
  });
});

describe('記一筆支出', () => {
  it('均分：付款人預設是自己、幣別預設日圓，送出一筆 expense.put', async () => {
    const { submit } = setup();
    fireEvent.click(screen.getByRole('button', { name: '新增支出' }));
    const dialog = screen.getByRole('dialog', { name: '新增支出' });
    expect(within(dialog).getByRole('combobox', { name: '付款人' })).toHaveValue(B);
    expect(within(dialog).getByRole('combobox', { name: '幣別' })).toHaveValue('JPY');
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '900' } });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '名稱' }), { target: { value: '計程車' } });
    expect(within(dialog).getByText('3 人均分，每人 ¥300')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    const op = submit.mock.calls[0]![0];
    expect(op.type).toBe('expense.put');
    expect(op.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(op.body).toMatchObject({ currency: 'JPY', amount: 900, payerId: B, splitMethod: 'equal', title: '計程車', date: '2027-03-14' });
    expect(op.body.splits).toEqual([{ memberId: A }, { memberId: B }, { memberId: C }]);
  });

  it('只有部分人參與：取消勾選的人顯示不參與，不在分攤裡', async () => {
    const { submit } = setup();
    fireEvent.click(screen.getByRole('button', { name: '新增支出' }));
    const dialog = screen.getByRole('dialog', { name: '新增支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '1000' } });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /小宇/ }));
    expect(within(dialog).getByText('不參與')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0].body.splits).toEqual([{ memberId: A }, { memberId: B }]);
  });

  it('指定金額加總不符時紅字提示還差多少，且不能加入', () => {
    const { submit } = setup();
    fireEvent.click(screen.getByRole('button', { name: '新增支出' }));
    const dialog = screen.getByRole('dialog', { name: '新增支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '1000' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: '金額' }));
    fireEvent.change(within(dialog).getByRole('textbox', { name: '阿明的金額' }), { target: { value: '300' } });
    expect(within(dialog).getByText('還差 ¥700')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    expect(submit).not.toHaveBeenCalled();
  });

  it('日圓輸入小數時提示金額格式', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '新增支出' }));
    const dialog = screen.getByRole('dialog', { name: '新增支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '12.5' } });
    expect(within(dialog).getByText('日圓不能有小數')).toBeTruthy();
  });
});

describe('編輯與刪除', () => {
  it('明細按編輯，改金額後完成，送出只含改動欄位的 expense.patch', async () => {
    const { submit } = setup({}, `/trip/t1/expense?op=detail&sel=${E1}`);
    fireEvent.click(screen.getByRole('button', { name: '編輯' }));
    const dialog = screen.getByRole('dialog', { name: '編輯支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '6000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '完成' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0]).toEqual({ type: 'expense.patch', id: E1, expectedVersion: 1, body: { amount: 6000 } });
  });

  it('明細的刪除支出先確認，再送 expense.delete', async () => {
    const { submit } = setup({}, `/trip/t1/expense?op=detail&sel=${E1}`);
    fireEvent.click(screen.getByRole('button', { name: '刪除支出' }));
    const alert = screen.getByRole('alertdialog');
    expect(alert).toHaveTextContent('刪除「一蘭拉麵」？');
    fireEvent.click(within(alert).getByRole('button', { name: '刪除支出' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ type: 'expense.delete', id: E1, expectedVersion: 1 }));
  });

  it('有修改過再按取消，先確認是否捨棄', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '新增支出' }));
    const dialog = screen.getByRole('dialog', { name: '新增支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '5' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('捨棄這筆支出？');
  });
});

describe('分帳成員', () => {
  it('新增只有名字的成員', async () => {
    const { submit } = setup({}, '/trip/t1/expense?op=members');
    fireEvent.click(screen.getByRole('button', { name: '新增成員' }));
    fireEvent.change(screen.getByRole('textbox', { name: '名字' }), { target: { value: '阿明的媽媽' } });
    fireEvent.click(screen.getByRole('button', { name: '加入' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0]).toMatchObject({ type: 'expenseMember.put', body: { name: '阿明的媽媽', defaultIncluded: true, defaultShares: 1 } });
  });

  it('改名、取消預設包含、改預設份數，送出 expenseMember.patch', async () => {
    const { submit } = setup({}, `/trip/t1/expense?op=members&sel=${C}`);
    fireEvent.change(screen.getByRole('textbox', { name: '名字' }), { target: { value: '小宇（小孩）' } });
    fireEvent.click(screen.getByRole('switch', { name: '新支出預設包含' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: '預設份數' }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0]).toEqual({ type: 'expenseMember.patch', id: C, expectedVersion: 1, body: { name: '小宇（小孩）', defaultIncluded: false, defaultShares: 2 } });
  });

  it('只有名字的成員可以對應到旅伴的帳號；已對應的可以取消對應', async () => {
    const { submit } = setup({}, `/trip/t1/expense?op=members&sel=${C}`);
    fireEvent.change(screen.getByRole('combobox', { name: '對應帳號' }), { target: { value: 'u1' } });
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ type: 'expenseMember.patch', id: C, expectedVersion: 1, body: { userId: 'u1' } }));
  });

  it('viewer 只能看成員，沒有新增與修改', () => {
    setup({ ledger: ledger({ canWrite: false }) }, '/trip/t1/expense?op=members');
    expect(screen.getByText('小宇')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '新增成員' })).toBeNull();
  });
});

describe('衝突待處理的「修正…」', () => {
  it('被拒絕的新增支出：用離線時送出的內容打開編輯，修正後用同一個 id 重新新增，並移除那筆衝突', async () => {
    const NEW = '33333333-3333-4333-8333-333333333333';
    const resolve = vi.fn().mockResolvedValue(undefined);
    const conflict = {
      id: 7, accountId: 'u2', createdAt: 'x', kind: 'rejected' as const, type: 'expense.put', method: 'PUT' as const,
      path: `/api/trips/t1/expenses/${NEW}`, fields: [], errorCode: 'DATA_VALIDATION', reason: 'CURRENCY_NOT_ALLOWED',
      body: { currency: 'KRW', amount: 38000, payerId: A, splitMethod: 'equal', splits: [{ memberId: A }, { memberId: B }], title: '藥妝店', date: '2027-03-13', category: null, note: null },
    };
    const { submit } = setup({ conflicts: { items: [conflict], resolve } }, `/trip/t1/expense?op=edit&sel=${NEW}&conflict=7`);
    const dialog = screen.getByRole('dialog', { name: '修正支出' });
    expect(within(dialog).getByRole('textbox', { name: '名稱' })).toHaveValue('藥妝店');
    expect(within(dialog).getByText('這個幣別不在這趟行程的幣別裡')).toBeTruthy();
    fireEvent.change(within(dialog).getByRole('combobox', { name: '幣別' }), { target: { value: 'JPY' } });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '4000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '完成' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0]).toMatchObject({ type: 'expense.put', id: NEW, body: { currency: 'JPY', amount: 4000, title: '藥妝店' } });
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledWith(7, 'discard'));
  });

  it('被拒絕的修改：以目前那筆加上我的修改打開，送出相對目前版本的修改', async () => {
    const resolve = vi.fn().mockResolvedValue(undefined);
    const conflict = {
      id: 8, accountId: 'u2', createdAt: 'x', kind: 'rejected' as const, type: 'expense.patch', method: 'PATCH' as const,
      path: `/api/trips/t1/expenses/${E1}`, fields: ['payerId'], errorCode: 'DATA_VALIDATION', reason: 'PAYER_UNKNOWN',
      body: { title: '一蘭拉麵（加點）', expectedVersion: 1 },
    };
    const { submit } = setup({ conflicts: { items: [conflict], resolve } }, `/trip/t1/expense?op=edit&sel=${E1}&conflict=8`);
    const dialog = screen.getByRole('dialog', { name: '修正支出' });
    expect(within(dialog).getByRole('textbox', { name: '名稱' })).toHaveValue('一蘭拉麵（加點）');
    fireEvent.click(within(dialog).getByRole('button', { name: '完成' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ type: 'expense.patch', id: E1, expectedVersion: 1, body: { title: '一蘭拉麵（加點）' } }));
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledWith(8, 'discard'));
  });
});

const E2 = '33333333-3333-4333-8333-333333333333';
const twdDinner = {
  ...ledger().expenses[0]!, id: E2, currency: 'TWD', amount: 900, payerId: B, title: '晚餐',
};

function hero() {
  return screen.getByTestId('expense-hero');
}

function statText(name: string) {
  const item = within(within(hero()).getByRole('list', { name: '我的收支' })).getAllByRole('listitem').find((li) => li.textContent?.startsWith(name));
  return item?.textContent?.slice(name.length);
}

describe('結算 hero', () => {
  it('成員：標題寫應付多少，統計格是我付了、我的份，副標是人數、筆數與總支出', () => {
    setup();
    expect(within(hero()).getByRole('heading', { level: 2 })).toHaveTextContent('你應付 ¥1,600');
    expect(statText('我付了')).toBe('¥0');
    expect(statText('我的份')).toBe('¥1,600');
    expect(hero()).toHaveTextContent('3 人 · 1 筆 · 總支出 ¥4,800');
    const transfers = screen.getByRole('region', { name: '跟你有關的轉帳' });
    expect(within(transfers).getAllByRole('listitem')).toHaveLength(1);
    expect(transfers).toHaveTextContent('小美（你） → 阿明');
    expect(within(transfers).getByRole('button', { name: '記還款：小美（你）付給阿明 ¥1,600' })).toBeTruthy();
  });

  it('先墊錢的人看到應收', () => {
    setup({ ledger: ledger({ myMemberId: A }) });
    expect(within(hero()).getByRole('heading', { level: 2 })).toHaveTextContent('你應收 ¥3,200');
    expect(statText('我付了')).toBe('¥4,800');
    expect(statText('我的份')).toBe('¥1,600');
  });

  it('還清之後標題是已結清', () => {
    const repaid = (id: string, fromId: string) => ({ id, currency: 'JPY', amount: 1600, fromId, toId: A, date: '2027-03-13', note: null, createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 1, createdAt: '2027-03-13T00:00:00Z', updatedAt: '2027-03-13T00:00:00Z' });
    setup({ ledger: ledger({ repayments: [repaid('r1', B), repaid('r2', C)] }) });
    expect(within(hero()).getByRole('heading', { level: 2 })).toHaveTextContent('已結清');
  });

  it('多幣別：應收應付各幣別都列，統計格只列有金額的幣別', () => {
    const l = ledger();
    setup({ ledger: { ...l, expenses: [...l.expenses, twdDinner] } });
    expect(within(hero()).getByRole('heading', { level: 2 })).toHaveTextContent('你應付 ¥1,600、應收 NT$600');
    expect(statText('我付了')).toBe('NT$900');
    expect(statText('我的份')).toBe('¥1,600 + NT$300');
    expect(hero()).toHaveTextContent('3 人 · 2 筆 · 總支出 ¥4,800 + NT$900');
    expect(hero()).toHaveTextContent('各幣別分開計算');
  });

  it('不是成員的 viewer：hero 是這趟總花費，沒有我的統計格；仍看全部建議轉帳，沒有記還款', () => {
    setup({ ledger: ledger({ myMemberId: null, canWrite: false }) });
    expect(within(hero()).getByRole('heading', { level: 2 })).toHaveTextContent('總支出 ¥4,800');
    expect(within(hero()).queryByRole('list')).toBeNull();
    const transfers = screen.getByRole('region', { name: '建議轉帳' });
    expect(within(transfers).getAllByRole('listitem')).toHaveLength(2);
    expect(within(transfers).queryByRole('button', { name: /記還款/ })).toBeNull();
  });

  it('還沒有支出也有 hero', () => {
    setup({ ledger: ledger({ expenses: [] }) });
    expect(within(hero()).getByRole('heading', { level: 2 })).toHaveTextContent('還沒有要結算的帳');
    expect(screen.getByTestId('expense-empty')).toBeTruthy();
  });
});

describe('記一筆還款', () => {
  it('從建議轉帳帶入：付款人、收款人、金額、幣別都已填好，送出一筆 repayment.put', async () => {
    const { submit } = setup();
    fireEvent.click(screen.getByRole('button', { name: /^記還款：/ }));
    const dialog = screen.getByRole('dialog', { name: '新增還款' });
    expect(within(dialog).getByRole('combobox', { name: '付錢的人' })).toHaveValue(B);
    expect(within(dialog).getByRole('combobox', { name: '收錢的人' })).toHaveValue(A);
    expect(within(dialog).getByRole('textbox', { name: '金額' })).toHaveValue('1600');
    expect(within(dialog).getByRole('combobox', { name: '幣別' })).toHaveValue('JPY');
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    const op = submit.mock.calls[0]![0];
    expect(op.type).toBe('repayment.put');
    expect(op.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(op.body).toEqual({ currency: 'JPY', amount: 1600, fromId: B, toId: A, date: '2027-03-14', note: null });
  });

  it('改用別的幣別還：提示分開結算不會沖抵原本幣別的債', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /^記還款：/ }));
    const dialog = screen.getByRole('dialog', { name: '新增還款' });
    expect(within(dialog).queryByText(/不會沖抵/)).toBeNull();
    fireEvent.change(within(dialog).getByRole('combobox', { name: '幣別' }), { target: { value: 'TWD' } });
    expect(within(dialog).getByText(/不會沖抵日圓/)).toBeTruthy();
  });

  it('從「⋯」選單記一筆：付錢的人預設是自己，選同一個人不能送出', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '記一筆還款' }));
    const dialog = screen.getByRole('dialog', { name: '新增還款' });
    expect(within(dialog).getByRole('combobox', { name: '付錢的人' })).toHaveValue(B);
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '500' } });
    fireEvent.change(within(dialog).getByRole('combobox', { name: '收錢的人' }), { target: { value: B } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('付錢和收錢的人不能是同一位');
    expect(within(dialog).getByRole('button', { name: '加入' })).toBeDisabled();
  });

  it('viewer 的「⋯」選單只有結算，沒有記一筆還款', () => {
    setup({ ledger: ledger({ canWrite: false }) });
    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    expect(screen.getByRole('menuitem', { name: '結算' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: '記一筆還款' })).toBeNull();
  });
});

describe('結算畫面', () => {
  const settleUrl = '/trip/t1/expense?op=settle';

  it('分開結算：每個幣別一張卡片，列出每人已付與應付和建議轉帳', () => {
    setup({}, settleUrl);
    const card = screen.getByRole('region', { name: '日圓 JPY' });
    const amin = within(card).getByTestId(`settle-balance-${A}`);
    expect(amin).toHaveTextContent('已付 ¥4,800');
    expect(amin).toHaveTextContent('應付 ¥1,600');
    expect(within(card).getAllByTestId('expense-transfer')).toHaveLength(2);
    expect(within(card).getAllByRole('button', { name: /^記還款：/ })).toHaveLength(2);
  });

  it('還清之後顯示已結清', () => {
    const repaid = (id: string, fromId: string) => ({ id, currency: 'JPY', amount: 1600, fromId, toId: A, date: '2027-03-14', note: null, createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 1, createdAt: '2027-03-14T00:00:00Z', updatedAt: '2027-03-14T00:00:00Z' });
    setup({ ledger: ledger({ repayments: [repaid('r1', B), repaid('r2', C)] }) }, settleUrl);
    expect(within(screen.getByRole('region', { name: '日圓 JPY' })).getByText('已結清')).toBeTruthy();
    expect(screen.getByRole('region', { name: '還款紀錄' })).toHaveTextContent('小美（你） → 阿明');
  });

  it('合併結算缺匯率：列出缺哪些幣別，輸入匯率後寫入分帳設定', async () => {
    const saveSettings = vi.fn().mockResolvedValue(null);
    setup({ ledger: ledger({ settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: 'TWD', rates: {}, version: 3, updatedAt: null } }), saveSettings }, settleUrl);
    fireEvent.click(screen.getByRole('radio', { name: '合併' }));
    expect(screen.getByRole('alert')).toHaveTextContent('還缺 日圓 JPY 的匯率');
    fireEvent.change(screen.getByRole('textbox', { name: '1 日圓 換多少新台幣' }), { target: { value: '0.21' } });
    fireEvent.click(screen.getByRole('button', { name: '儲存匯率' }));
    await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledWith({ settlementCurrency: 'TWD', rates: { JPY: '0.21' } }));
  });

  it('合併結算有匯率：只剩結算幣別的建議轉帳', () => {
    setup({ ledger: ledger({ settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: 'TWD', rates: { JPY: '0.2' } , version: 3, updatedAt: null } }) }, settleUrl);
    expect(screen.getByRole('radio', { name: '合併' })).toHaveAttribute('aria-checked', 'true');
    const card = screen.getByRole('region', { name: '合併成 新台幣 TWD' });
    expect(within(card).getAllByTestId('expense-transfer')[0]).toHaveTextContent('NT$320');
  });

  it('viewer 看得到結算，看不到記還款，也不能改匯率', () => {
    setup({ ledger: ledger({ canWrite: false, settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: 'TWD', rates: {}, version: 3, updatedAt: null } }) }, settleUrl);
    fireEvent.click(screen.getByRole('radio', { name: '分開' }));
    expect(screen.getAllByTestId('expense-transfer').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^記還款/ })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: '合併' }));
    expect(screen.getByRole('alert')).toHaveTextContent('還缺 日圓 JPY 的匯率');
    expect(screen.queryByRole('textbox', { name: /換多少/ })).toBeNull();
  });
});

describe('幣別與匯率', () => {
  const section = <div data-testid="currency-section">幣別區塊</div>;
  const unconfirmed = { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 0, updatedAt: null };

  it('「⋯」選單有幣別與匯率，打開後顯示幣別清單與結算幣別、匯率', async () => {
    const saveSettings = vi.fn().mockResolvedValue(null);
    setup({ currencySection: section, saveSettings });
    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    expect(screen.getByRole('menuitem', { name: '分帳成員' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: '幣別與匯率' }));
    const page = screen.getByTestId('expense-op-currencies');
    expect(within(page).getByTestId('currency-section')).toBeTruthy();
    fireEvent.change(within(page).getByRole('textbox', { name: '1 日圓 換多少新台幣' }), { target: { value: '0.21' } });
    fireEvent.click(within(page).getByRole('button', { name: '儲存匯率' }));
    await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledWith({ settlementCurrency: 'TWD', rates: { JPY: '0.21' } }));
  });

  it('viewer 也能打開幣別與匯率，但只能看', () => {
    setup({ ledger: ledger({ canWrite: false, settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: 'TWD', rates: { JPY: '0.2' }, version: 3, updatedAt: null } }), currencySection: section });
    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '幣別與匯率' }));
    const page = screen.getByTestId('expense-op-currencies');
    expect(within(page).getByTestId('currency-section')).toBeTruthy();
    expect(within(page).queryByRole('textbox')).toBeNull();
    expect(page).toHaveTextContent('1 日圓 = 0.2 新台幣');
  });

  it('還沒確認旅行幣別時，分帳頁提示確認；viewer 不提示', () => {
    setup({ ledger: ledger({ settings: unconfirmed }), currencySection: section });
    expect(within(screen.getByTestId('main')).getByTestId('currency-section')).toBeTruthy();
    cleanup();
    setup({ ledger: ledger({ canWrite: false, settings: unconfirmed }), currencySection: section });
    expect(screen.queryByTestId('currency-section')).toBeNull();
  });

  it('確認之後分帳頁不再提示', () => {
    setup({ currencySection: section });
    expect(screen.queryByTestId('currency-section')).toBeNull();
  });

  it('還沒確認旅行幣別時，結算畫面不能直接存匯率，改導去確認幣別', () => {
    const saveSettings = vi.fn().mockResolvedValue(null);
    setup({ ledger: ledger({ settings: unconfirmed }), currencySection: section, saveSettings }, '/trip/t1/expense?op=settle');
    fireEvent.click(screen.getByRole('radio', { name: '合併' }));
    expect(screen.queryByRole('button', { name: '儲存匯率' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '確認幣別' }));
    expect(within(screen.getByTestId('expense-op-currencies')).getByTestId('currency-section')).toBeTruthy();
    expect(saveSettings).not.toHaveBeenCalled();
  });
});

describe('桌機 viewer', () => {
  it('帳本列沒有情境選單，點列仍打開明細', () => {
    setup({ ledger: ledger({ canWrite: false }), desktop: true });
    const row = screen.getByRole("row", { name: /一蘭拉麵/ });
    fireEvent.contextMenu(row);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.keyDown(row, { key: 'F10', shiftKey: true });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(row);
    expect(within(screen.getByTestId('pane')).getByTestId('expense-op-detail')).toBeTruthy();
  });
});
