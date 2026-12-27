import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { pickMenu } from './__helpers__/tripSelect';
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
  const page = (l: ExpenseLedger, next: Partial<ExpenseHomeOptions> = {}) => (
    <MemoryRouter initialEntries={[url]}>
      <Harness canWrite={l.canWrite} currencies={CURRENCIES} submit={submit} desktop={false} today="2027-03-14" {...over} {...next} ledger={l} />
    </MemoryRouter>
  );
  const { rerender } = render(page(over.ledger ?? ledger()));
  return { submit, reload: (l: ExpenseLedger, next?: Partial<ExpenseHomeOptions>) => rerender(page(l, next)) };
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

describe('帳本首頁的樣子', () => {
  it('每列用分類圖示，沒分類的也有圖示', () => {
    const l = ledger();
    setup({ ledger: { ...l, expenses: [...l.expenses, { ...l.expenses[0]!, id: 'e9', title: '雜支', category: null }] } });
    expect(screen.getByRole('button', { name: /一蘭拉麵/ }).querySelector('[data-icon="utensils"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: /雜支/ }).querySelector('.tp-xp-cat [data-icon]')).toBeTruthy();
  });

  it('桌機的表格寫出分類，「你的份」一律是我分攤的金額', () => {
    setup({ ledger: ledger({ myMemberId: A }), desktop: true });
    const row = screen.getByRole('row', { name: /一蘭拉麵/ });
    expect(row).toHaveTextContent('餐飲');
    expect(row).toHaveTextContent('阿明（你）');
    expect(within(row).getAllByRole('cell').at(-1)).toHaveTextContent(/^¥1,600$/);
  });

  it('還沒有支出：只有空白說明與「記支出」，沒有 hero', () => {
    setup({ ledger: ledger({ expenses: [] }) });
    expect(screen.queryByTestId('expense-hero')).toBeNull();
    const empty = screen.getByTestId('expense-empty');
    expect(empty).toHaveTextContent('還沒有支出');
    fireEvent.click(within(empty).getByRole('button', { name: '記支出' }));
    expect(screen.getByRole('dialog', { name: '記支出' })).toBeTruthy();
  });

  it('旅行幣別還沒確認又沒有支出：先請使用者確認幣別', () => {
    const l = ledger({ expenses: [] });
    setup({ ledger: { ...l, settings: { ...l.settings, version: 0 } }, currencySection: <div data-testid="currency-section" /> });
    const empty = screen.getByTestId('expense-empty');
    expect(empty).toHaveTextContent('先確認旅行幣別');
    fireEvent.click(within(empty).getByRole('button', { name: '確認幣別' }));
    expect(screen.getByTestId('expense-op-currencies')).toBeTruthy();
  });

  it('檢視成員看到只能看的說明', () => {
    setup({ ledger: ledger({ canWrite: false }) });
    expect(screen.getByText('你是檢視成員，只能看')).toBeTruthy();
  });
});

describe('支出明細', () => {
  const url = `/trip/t1/expense?op=detail&sel=${E1}`;

  it('hero 寫分類、日期、名稱與金額，下面是付款人、分攤與備註', () => {
    const l = ledger();
    setup({ ledger: { ...l, expenses: [{ ...l.expenses[0]!, note: '本店二樓' }] } }, url);
    const top = screen.getByTestId('expense-detail-hero');
    expect(top).toHaveTextContent('餐飲 · 3/12（五）');
    expect(within(top).getByRole('heading')).toHaveTextContent('一蘭拉麵');
    expect(top).toHaveTextContent('¥4,800');
    expect(screen.getByRole('group', { name: '3 人均分' })).toHaveTextContent('小美（你） ¥1,600');
    expect(screen.getByRole('group', { name: '備註' })).toHaveTextContent('本店二樓');
  });

  it('可以複製一筆：帶入相同內容，取消後回到這筆明細', () => {
    setup({}, url);
    fireEvent.click(screen.getByRole('button', { name: '複製一筆' }));
    const dialog = screen.getByRole('dialog', { name: '記支出' });
    expect(within(dialog).getByRole('textbox', { name: '名稱' })).toHaveValue('一蘭拉麵');
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(screen.getByTestId('expense-detail')).toBeTruthy();
  });

  it('viewer 沒有複製一筆', () => {
    setup({ ledger: ledger({ canWrite: false }) }, url);
    expect(screen.queryByRole('button', { name: '複製一筆' })).toBeNull();
  });
});

describe('viewer 唯讀', () => {
  it('帳本首頁沒有新增支出，右鍵也不出編輯選單', () => {
    setup({ ledger: ledger({ canWrite: false }) });
    expect(screen.queryByRole('button', { name: '記支出' })).toBeNull();
    fireEvent.contextMenu(screen.getByRole('button', { name: /一蘭拉麵/ }));
    expect(screen.queryByRole('menuitem', { name: '編輯…' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: '刪除' })).toBeNull();
  });

  it('看不到新增、編輯、刪除的入口', () => {
    setup({ ledger: ledger({ canWrite: false }) }, `/trip/t1/expense?op=detail&sel=${E1}`);
    expect(screen.queryByRole('button', { name: '記支出' })).toBeNull();
    expect(screen.queryByRole('button', { name: '編輯' })).toBeNull();
    expect(screen.queryByRole('button', { name: '刪除支出' })).toBeNull();
    expect(screen.getAllByText('一蘭拉麵').length).toBeGreaterThan(0);
  });
});

describe('記一筆支出', () => {
  it('均分：付款人預設是自己、幣別預設日圓，送出一筆 expense.put', async () => {
    const { submit } = setup();
    fireEvent.click(screen.getByRole('button', { name: '記支出' }));
    const dialog = screen.getByRole('dialog', { name: '記支出' });
    expect(within(dialog).getByRole('button', { name: /^付款人/ })).toHaveTextContent('小美（你）');
    expect(within(dialog).getByRole('button', { name: /^幣別/ })).toHaveAccessibleName(/日圓/);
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
    fireEvent.click(screen.getByRole('button', { name: '記支出' }));
    const dialog = screen.getByRole('dialog', { name: '記支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '1000' } });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /小宇/ }));
    expect(within(dialog).getByText('不參與')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0].body.splits).toEqual([{ memberId: A }, { memberId: B }]);
  });

  it('指定金額加總不符時紅字提示還差多少，且不能加入', () => {
    const { submit } = setup();
    fireEvent.click(screen.getByRole('button', { name: '記支出' }));
    const dialog = screen.getByRole('dialog', { name: '記支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '1000' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: '金額' }));
    fireEvent.change(within(dialog).getByRole('textbox', { name: '阿明的金額' }), { target: { value: '300' } });
    expect(within(dialog).getByText('還差 ¥700 未分配')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    expect(submit).not.toHaveBeenCalled();
  });

  it('日圓輸入小數時提示金額格式', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '記支出' }));
    const dialog = screen.getByRole('dialog', { name: '記支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '12.5' } });
    expect(within(dialog).getByText('日圓不能有小數')).toBeTruthy();
  });
});

describe('記支出的視窗', () => {
  const open = (over: Partial<ExpenseHomeOptions> = {}) => {
    const { submit } = setup(over);
    fireEvent.click(screen.getByRole('button', { name: '記支出' }));
    return { submit, dialog: screen.getByRole('dialog', { name: '記支出' }) };
  };
  const type = (dialog: HTMLElement, name: string, value: string) => fireEvent.change(within(dialog).getByRole('textbox', { name }), { target: { value } });

  it('欄位順序：金額在最上方，接著名稱、分類、付款人、日期、分攤、備註', () => {
    const { dialog } = open();
    const fields = [
      within(dialog).getByRole('textbox', { name: '金額' }),
      within(dialog).getByRole('textbox', { name: '名稱' }),
      within(dialog).getByRole('button', { name: /^分類/ }),
      within(dialog).getByRole('button', { name: /^付款人/ }),
      within(dialog).getByRole('button', { name: /，日期$/ }),
      within(dialog).getByRole('radiogroup', { name: '分攤方式' }),
      within(dialog).getByRole('textbox', { name: '備註' }),
    ];
    for (let i = 1; i < fields.length; i++) {
      expect(fields[i - 1]!.compareDocumentPosition(fields[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('分類與付款人用選單挑，送出選到的值', async () => {
    const { submit, dialog } = open();
    type(dialog, '金額', '900');
    pickMenu(dialog, /^分類/, '交通');
    pickMenu(dialog, /^付款人/, '阿明');
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0].body).toMatchObject({ category: 'transport', payerId: A });
  });

  it('依份數分攤用加減調整，每人的金額跟著變', async () => {
    const { submit, dialog } = open();
    type(dialog, '金額', '1000');
    fireEvent.click(within(dialog).getByRole('radio', { name: '份數' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '小美的份數 加 1 份' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '小美的份數 加 1 份' }));
    expect(within(dialog).getByText('共 5 份')).toBeTruthy();
    expect(within(dialog).getByTestId(`expense-split-${B}`)).toHaveTextContent('¥600');
    expect(within(dialog).getByRole('button', { name: '阿明的份數 減 1 份' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0].body.splits).toEqual([{ memberId: A, value: 1 }, { memberId: B, value: 3 }, { memberId: C, value: 1 }]);
  });

  it('沒有人分攤時說明至少選一位，不能加入', () => {
    const { dialog } = open();
    type(dialog, '金額', '1000');
    for (const box of within(dialog).getAllByRole('checkbox')) fireEvent.click(box);
    expect(within(dialog).getByText('至少選一位。')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: '加入' })).toBeDisabled();
  });

  it('送出中不能重複送出，存好才關閉', async () => {
    let done = () => {};
    const submit = vi.fn(() => new Promise<void>((resolve) => { done = resolve; }));
    const { dialog } = open({ submit });
    type(dialog, '金額', '900');
    const add = within(dialog).getByRole('button', { name: '加入' });
    fireEvent.click(add);
    fireEvent.click(add);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(add).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: '取消' })).toBeDisabled();
    done();
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: '記支出' })).toBeNull());
  });

  it('沒有存到時視窗留著，輸入的內容還在', async () => {
    const { dialog } = open({ submit: vi.fn().mockRejectedValue(new Error('x')) });
    type(dialog, '金額', '900');
    fireEvent.click(within(dialog).getByRole('button', { name: '加入' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('沒有存到');
    expect(within(dialog).getByRole('textbox', { name: '金額' })).toHaveValue('900');
    expect(within(dialog).getByRole('button', { name: '加入' })).toBeEnabled();
  });

  it('從明細打開編輯，取消後回到同一筆明細', () => {
    setup({}, `/trip/t1/expense?op=detail&sel=${E1}`);
    fireEvent.click(screen.getByRole('button', { name: '編輯' }));
    expect(screen.getByTestId('expense-detail')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog', { name: '編輯支出' })).getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('expense-detail')).toBeTruthy();
  });
});

describe('編輯與刪除', () => {
  it('明細按編輯，改金額後完成，送出只含改動欄位的 expense.patch', async () => {
    const { submit } = setup({}, `/trip/t1/expense?op=detail&sel=${E1}`);
    fireEvent.click(screen.getByRole('button', { name: '編輯' }));
    const dialog = screen.getByRole('dialog', { name: '編輯支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '6000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0]).toEqual({ type: 'expense.patch', id: E1, expectedVersion: 1, body: { amount: 6000 }, base: ledger().expenses[0] });
  });

  it('編輯開著時旅伴改了同一筆：以打開時的版本送出，交給衝突處理，不蓋掉旅伴的修改', async () => {
    const opened = ledger().expenses[0]!;
    const { submit, reload } = setup({}, `/trip/t1/expense?op=detail&sel=${E1}`);
    fireEvent.click(screen.getByRole('button', { name: '編輯' }));
    const dialog = screen.getByRole('dialog', { name: '編輯支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '6000' } });
    reload(ledger({ expenses: [{ ...opened, title: '一蘭（旅伴改過）', version: 2 }] }));
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0]).toEqual({ type: 'expense.patch', id: E1, expectedVersion: 1, body: { amount: 6000 }, base: opened });
  });

  it('編輯開著時旅伴刪掉這筆：仍送出，不會當成已存好', async () => {
    const { submit, reload } = setup({}, `/trip/t1/expense?op=detail&sel=${E1}`);
    fireEvent.click(screen.getByRole('button', { name: '編輯' }));
    const dialog = screen.getByRole('dialog', { name: '編輯支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '6000' } });
    reload(ledger({ expenses: [] }));
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ type: 'expense.patch', id: E1, expectedVersion: 1, body: { amount: 6000 } })));
  });

  it('存好後再編輯同一筆：從最新的內容開始', async () => {
    const { reload } = setup({}, `/trip/t1/expense?op=detail&sel=${E1}`);
    fireEvent.click(screen.getByRole('button', { name: '編輯' }));
    fireEvent.change(screen.getByRole('textbox', { name: '金額' }), { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    reload(ledger({ expenses: [{ ...ledger().expenses[0]!, amount: 6000, version: 2 }] }));
    fireEvent.click(screen.getByRole('button', { name: '編輯' }));
    expect(screen.getByRole('textbox', { name: '金額' })).toHaveValue('6000');
  });

  it('連續記兩筆支出：第二筆是空白的，用自己的 id', async () => {
    const { submit } = setup();
    const add = async (amount: string) => {
      fireEvent.click(screen.getByRole('button', { name: '記支出' }));
      expect(screen.getByRole('textbox', { name: '金額' })).toHaveValue('');
      fireEvent.change(screen.getByRole('textbox', { name: '金額' }), { target: { value: amount } });
      fireEvent.click(screen.getByRole('button', { name: '加入' }));
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };
    await add('100');
    await add('200');
    const [first, second] = submit.mock.calls.map((c) => (c[0] as { id: string }).id);
    expect(first).not.toBe(second);
  });

  it('刪除支出沒有存到：說明留在帳本上方，可以重試', async () => {
    const { submit } = setup({}, `/trip/t1/expense?op=detail&sel=${E1}`);
    submit.mockRejectedValueOnce(new Error('403'));
    fireEvent.click(screen.getByRole('button', { name: '刪除支出' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '刪除支出' }));
    const alert = await screen.findByTestId('expense-save-error');
    expect(alert).toHaveTextContent('沒有刪除「一蘭拉麵」。');
    fireEvent.click(within(alert).getByRole('button', { name: '重試' }));
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0]);
    await waitFor(() => expect(screen.queryByTestId('expense-save-error')).toBeNull());
  });

  it('刪除成員沒有存到：說明留在成員清單上方', async () => {
    const { submit } = setup({ ledger: ledger({ expenses: [] }) }, `/trip/t1/expense?op=members&sel=${C}`);
    submit.mockRejectedValueOnce(new Error('403'));
    fireEvent.click(screen.getByTestId('expense-member-delete'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '刪除成員' }));
    expect(await screen.findByTestId('expense-save-error')).toHaveTextContent('沒有刪除「小宇」。');
    expect(screen.getByRole('button', { name: /小宇/ })).toBeTruthy();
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
    fireEvent.click(screen.getByRole('button', { name: '記支出' }));
    const dialog = screen.getByRole('dialog', { name: '記支出' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '5' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '捨棄變更' }));
    expect(screen.queryByRole('dialog', { name: '記支出' })).toBeNull();
  });

  it('沒改過就按取消，直接關閉不詢問', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '記支出' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '記支出' })).getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog')).toBeNull();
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
    const { submit } = setup({ ledger: ledger({ expenses: [] }) }, `/trip/t1/expense?op=members&sel=${C}`);
    fireEvent.change(screen.getByRole('textbox', { name: '名字' }), { target: { value: '小宇（小孩）' } });
    fireEvent.click(screen.getByRole('switch', { name: '預設包含' }));
    fireEvent.click(screen.getByRole('button', { name: '預設份數 加 1 份' }));
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0]).toEqual({ type: 'expenseMember.patch', id: C, expectedVersion: 1, body: { name: '小宇（小孩）', defaultIncluded: false, defaultShares: 2 }, base: ledger().members[2] });
  });

  it('只有名字的成員可以對應到旅伴的帳號；已對應的可以取消對應', async () => {
    const { submit } = setup({ ledger: ledger({ expenses: [] }) }, `/trip/t1/expense?op=members&sel=${C}`);
    fireEvent.click(screen.getByRole('button', { name: /^對應帳號/ }));
    fireEvent.click(screen.getByRole('option', { name: '阿明' }));
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ type: 'expenseMember.patch', id: C, expectedVersion: 1, body: { userId: 'u1' }, base: ledger().members[2] }));
  });

  it('編輯成員是 ✕ 與 ✓ 的視窗，下面還看得到成員清單；改過內容按 ✕ 先問', () => {
    setup({}, `/trip/t1/expense?op=members&sel=${C}`);
    const sheet = screen.getByRole('dialog', { name: '編輯分帳成員' });
    expect(screen.getByTestId('expense-members')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('switch', { name: '預設包含' }));
    fireEvent.click(within(sheet).getByRole('button', { name: '取消' }));
    fireEvent.click(screen.getByRole('button', { name: '捨棄變更' }));
    expect(screen.queryByRole('dialog', { name: '編輯分帳成員' })).toBeNull();
  });

  it('viewer 打開成員只能看，只有一顆 ✕', () => {
    setup({ ledger: ledger({ canWrite: false }) }, `/trip/t1/expense?op=members&sel=${C}`);
    const sheet = screen.getByRole('dialog', { name: '分帳成員' });
    expect(within(sheet).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['關閉']);
    fireEvent.click(within(sheet).getByRole('button', { name: '關閉' }));
    expect(screen.queryByRole('dialog')).toBeNull();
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
    pickMenu(dialog, /^幣別/, /日圓/);
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '4000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]![0]).toMatchObject({ type: 'expense.put', id: NEW, body: { currency: 'JPY', amount: 4000, title: '藥妝店' }, base: conflict.body });
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledWith(conflict, 'fixed'));
  });

  it('被拒絕的修改：以目前那筆加上我的修改打開，送出相對目前版本的修改', async () => {
    const resolve = vi.fn().mockResolvedValue(undefined);
    const conflict = {
      id: 8, accountId: 'u2', createdAt: 'x', kind: 'rejected' as const, type: 'expense.patch', method: 'PATCH' as const,
      path: `/api/trips/t1/expenses/${E1}`, fields: ['payerId'], errorCode: 'DATA_VALIDATION', reason: 'PAYER_UNKNOWN',
      body: { title: '一蘭拉麵（加點）', expectedVersion: 1 }, base: { ...ledger().expenses[0]! },
    };
    const { submit } = setup({ conflicts: { items: [conflict], resolve } }, `/trip/t1/expense?op=edit&sel=${E1}&conflict=8`);
    const dialog = screen.getByRole('dialog', { name: '修正支出' });
    expect(within(dialog).getByRole('textbox', { name: '名稱' })).toHaveValue('一蘭拉麵（加點）');
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ type: 'expense.patch', id: E1, expectedVersion: 1, body: { title: '一蘭拉麵（加點）' }, base: ledger().expenses[0] }));
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledWith(conflict, 'fixed'));
  });

  it.each([
    ['支出', `/trip/t1/expense?op=edit&sel=${E1}&conflict=8`, '名稱', {
      type: 'expense.patch', method: 'PATCH' as const, path: `/api/trips/t1/expenses/${E1}`, body: { title: '離線名稱', expectedVersion: 1 }, base: { ...ledger().expenses[0]! },
    }],
    ['還款', '/trip/t1/expense?repay=r9&conflict=8', '備註', {
      type: 'repayment.put', method: 'PUT' as const, path: '/api/trips/t1/repayments/r9', body: { currency: 'JPY', amount: 700, fromId: B, toId: A, date: '2027-03-13', note: '現金' },
    }],
  ])('修正%s打字到一半，那筆紀錄在背景移除：輸入的內容還在，存檔照常', async (what, url, field, op) => {
    const resolve = vi.fn().mockResolvedValue(undefined);
    const conflict = { id: 8, accountId: 'u2', createdAt: 'x', kind: 'rejected' as const, fields: [], errorCode: 'DATA_VALIDATION', ...op };
    const { submit, reload } = setup({ conflicts: { items: [conflict], resolve } }, url);
    fireEvent.change(screen.getByRole('textbox', { name: field }), { target: { value: '正在輸入' } });
    reload(ledger(), { conflicts: { items: [], resolve } });
    const dialog = screen.getByRole('dialog', { name: `修正${what}` });
    expect(within(dialog).getByRole('textbox', { name: field })).toHaveValue('正在輸入');
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(submit.mock.calls[0]![0].body)).toContain('正在輸入');
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: `修正${what}` })).toBeNull());
  });

  const REPAYMENT = { id: 'r9', currency: 'JPY', amount: 700, fromId: B, toId: A, date: '2027-03-13', note: '現金', createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, createdAt: 'x', updatedAt: 'x', version: 1 };
  const rejected = { id: 8, accountId: 'u2', createdAt: 'x', kind: 'rejected' as const, fields: [], errorCode: 'DATA_VALIDATION', method: 'PATCH' as const };

  describe.each([
    {
      what: '支出', url: `/trip/t1/expense?op=edit&sel=${E1}&conflict=8`, field: '名稱', now: { title: '旅伴改的', amount: 6000, category: 'transport' },
      op: { type: 'expense.patch', path: `/api/trips/t1/expenses/${E1}`, body: { title: '我的店名', splits: [{ memberId: A }], expectedVersion: 1 }, base: { ...ledger().expenses[0]! } },
      saved: { title: '我的店名', amount: 4800, splits: [{ memberId: A }] },
    },
    {
      what: '還款', url: '/trip/t1/expense?repay=r9&conflict=8', field: '備註', now: { note: '旅伴改的', amount: 900, date: '2027-03-14' },
      op: { type: 'repayment.patch', path: '/api/trips/t1/repayments/r9', body: { note: '轉帳', currency: 'TWD', expectedVersion: 1 }, base: REPAYMENT },
      saved: { note: '轉帳', currency: 'TWD', amount: 700 },
    },
  ])('$what被拒絕後，旅伴也改了同一欄', ({ what, url, field, now, op, saved }) => {
    const open = (over: Record<string, unknown> = now) => {
      const base = ledger();
      const rows = what === '支出' ? { expenses: [{ ...base.expenses[0]!, ...over, version: 2 }] } : { repayments: [{ ...REPAYMENT, ...over, version: 2 }] };
      const t = setup({ ledger: ledger(rows as Partial<ExpenseLedger>), conflicts: { items: [{ ...rejected, ...op }], resolve: vi.fn().mockResolvedValue(undefined) } }, url);
      return { ...t, dialog: screen.getByRole('dialog', { name: `修正${what}` }) };
    };
    const openCached = (over: Record<string, unknown>) => {
      const base = ledger();
      const rows = (change: Record<string, unknown>) => ledger((what === '支出' ? { expenses: [{ ...base.expenses[0]!, ...change }] } : { repayments: [{ ...REPAYMENT, ...change }] }) as Partial<ExpenseLedger>);
      const resolve = vi.fn().mockResolvedValue(undefined);
      const t = setup({ ledger: rows({}), conflicts: { items: [{ ...rejected, ...op }], resolve } }, url);
      const dialog = screen.getByRole('dialog', { name: `修正${what}` });
      expect(within(dialog).queryByRole('alert')).toBeNull();
      t.reload(rows({ ...over, version: 2 }));
      return { ...t, dialog, resolve };
    };
    const save = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));

    it('存檔前先問；同意後整組存成我的，沒改的欄位用旅伴的', async () => {
      const { submit, dialog } = open();
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/^協作者也修改了.+。你的修改已保留；再次儲存前請確認是否覆蓋對方的版本。$/);
      save(dialog);
      const ask = await screen.findByText('保留你的版本？');
      expect(ask).toBeInTheDocument();
      expect(submit).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '保留我的版本' }));
      await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
      expect(submit.mock.calls[0]![0]).toMatchObject({ expectedVersion: 2, body: saved });
      expect(Object.keys(submit.mock.calls[0]![0].body).sort()).toEqual(Object.keys(saved).sort());
    });

    it('打開時還是舊快取，之後才讀到旅伴的修改：一樣先問，輸入的內容還在，同意後存成我的', async () => {
      const { submit, dialog } = openCached(now);
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/^協作者也修改了/);
      expect(within(dialog).getByRole('textbox', { name: field })).toHaveValue(field === '名稱' ? '我的店名' : '轉帳');
      save(dialog);
      await screen.findByText('保留你的版本？');
      expect(submit).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '保留我的版本' }));
      await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
      expect(submit.mock.calls[0]![0]).toMatchObject({ expectedVersion: 2, body: saved, base: { version: 2 } });
      expect(Object.keys(submit.mock.calls[0]![0].body).sort()).toEqual(Object.keys(saved).sort());
    });

    it('打開後才讀到旅伴改了別的欄位：不用問，也不會把旅伴的改回去', () => {
      const { submit, dialog } = openCached(what === '支出' ? { category: 'transport' } : { date: '2027-03-14' });
      save(dialog);
      expect(submit).toHaveBeenCalledTimes(1);
      expect(submit.mock.calls[0]![0]).toMatchObject({ expectedVersion: 2 });
      expect(submit.mock.calls[0]![0].body).not.toHaveProperty(what === '支出' ? 'category' : 'date');
    });

    it('選「繼續編輯」不會存；把那些欄位改回旅伴的就不用問', () => {
      const { submit, dialog } = open({ [field === '名稱' ? 'title' : 'note']: '旅伴改的' });
      save(dialog);
      fireEvent.click(screen.getByRole('button', { name: '繼續編輯' }));
      expect(submit).not.toHaveBeenCalled();
      fireEvent.change(within(dialog).getByRole('textbox', { name: field }), { target: { value: '旅伴改的' } });
      expect(within(dialog).queryByRole('alert')).toBeNull();
      save(dialog);
      expect(submit).toHaveBeenCalledTimes(1);
    });

    it('打開時還是舊快取，讀到旅伴的修改後把自己的內容改回原本的：一樣先問，不會沒存就清掉紀錄', async () => {
      const mine = field === '名稱' ? 'title' : 'note';
      const { submit, dialog, resolve } = openCached({ [mine]: '旅伴改的' });
      const original = String((op.base as Record<string, unknown>)[mine]);
      fireEvent.change(within(dialog).getByRole('textbox', { name: field }), { target: { value: original } });
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/^協作者也修改了/);
      save(dialog);
      await screen.findByText('保留你的版本？');
      expect(resolve).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '保留我的版本' }));
      await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
      expect(submit.mock.calls[0]![0]).toMatchObject({ expectedVersion: 2, body: { [mine]: original } });
    });

    it('旅伴只改了別的欄位：不用問', () => {
      const { submit, dialog } = open(what === '支出' ? { category: 'transport' } : { date: '2027-03-14' });
      save(dialog);
      expect(submit).toHaveBeenCalledTimes(1);
      expect(submit.mock.calls[0]![0].body).not.toHaveProperty(what === '支出' ? 'category' : 'date');
    });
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
    const transfers = screen.getByRole('group', { name: '跟你有關的轉帳' });
    expect(within(transfers).getAllByTestId('expense-transfer')).toHaveLength(1);
    expect(transfers).toHaveTextContent('付給阿明');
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
    const transfers = screen.getByRole('group', { name: '建議轉帳' });
    expect(within(transfers).getAllByTestId('expense-transfer')).toHaveLength(2);
    expect(within(transfers).queryByRole('button', { name: /記還款/ })).toBeNull();
  });
});

describe('記一筆還款', () => {
  it('從建議轉帳帶入：付款人、收款人、金額、幣別都已填好，送出一筆 repayment.put', async () => {
    const { submit } = setup();
    fireEvent.click(screen.getByRole('button', { name: /^記還款：/ }));
    const dialog = screen.getByRole('dialog', { name: '記還款' });
    expect(within(dialog).getByRole('button', { name: /^付錢的人/ })).toHaveTextContent('小美（你）');
    expect(within(dialog).getByRole('button', { name: /^收錢的人/ })).toHaveTextContent('阿明');
    expect(within(dialog).getByText('已依結算建議帶入，可以修改。')).toBeTruthy();
    expect(within(dialog).getByRole('textbox', { name: '金額' })).toHaveValue('1600');
    expect(within(dialog).getByRole('button', { name: /^幣別/ })).toHaveTextContent('日圓 JPY');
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
    const dialog = screen.getByRole('dialog', { name: '記還款' });
    expect(within(dialog).queryByText(/不會沖抵/)).toBeNull();
    pickMenu(dialog, /^幣別/, '新台幣 TWD');
    expect(within(dialog).getByText(/不會沖抵日圓/)).toBeTruthy();
  });

  it('從「⋯」選單記一筆：付錢的人預設是自己，選同一個人不能送出', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '記一筆還款' }));
    const dialog = screen.getByRole('dialog', { name: '記還款' });
    expect(within(dialog).getByRole('button', { name: /^付錢的人/ })).toHaveTextContent('小美（你）');
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '500' } });
    pickMenu(dialog, /^收錢的人/, '小美（你）');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('付錢和收錢的人不能是同一位');
    expect(within(dialog).getByRole('button', { name: '加入' })).toBeDisabled();
  });

  const repaid = (over = {}) => ({ id: 'r1', currency: 'JPY', amount: 1600, fromId: B, toId: A, date: '2027-03-13', note: null, createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 2, createdAt: '2027-03-13T00:00:00Z', updatedAt: '2027-03-13T00:00:00Z', ...over });

  it('點還款紀錄可以修正，送出只含改動欄位的 repayment.patch', async () => {
    const { submit } = setup({ ledger: ledger({ repayments: [repaid()] }) }, '/trip/t1/expense?op=settle');
    fireEvent.click(screen.getByRole('button', { name: /小美（你） → 阿明/ }));
    const dialog = screen.getByRole('dialog', { name: '修正還款' });
    expect(within(dialog).getByText('修正後，結算會重新計算。')).toBeTruthy();
    fireEvent.change(within(dialog).getByRole('textbox', { name: '金額' }), { target: { value: '1000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ type: 'repayment.patch', id: 'r1', expectedVersion: 2, body: { amount: 1000 }, base: expect.objectContaining({ id: 'r1', version: 2 }) }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('viewer 與還沒同步的還款不能修正', () => {
    setup({ ledger: ledger({ repayments: [repaid({ version: 0 })] }) }, '/trip/t1/expense?op=settle');
    expect(screen.getByText(/未同步/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /小美（你） → 阿明/ })).toBeNull();
    cleanup();
    setup({ ledger: ledger({ canWrite: false, repayments: [repaid()] }) }, '/trip/t1/expense?op=settle');
    expect(screen.queryByRole('button', { name: /小美（你） → 阿明/ })).toBeNull();
  });

  it('被拒絕的還款：用離線時送出的內容打開，修正後重新新增並移除那筆衝突', async () => {
    const resolve = vi.fn().mockResolvedValue(undefined);
    const conflict = {
      id: 9, accountId: 'u2', createdAt: 'x', kind: 'rejected' as const, type: 'repayment.put', method: 'PUT' as const,
      path: '/api/trips/t1/repayments/r9', fields: [], errorCode: 'DATA_VALIDATION', reason: 'CURRENCY_NOT_ALLOWED',
      body: { currency: 'JPY', amount: 700, fromId: B, toId: A, date: '2027-03-13', note: '現金' },
    };
    const { submit } = setup({ conflicts: { items: [conflict], resolve } }, '/trip/t1/expense?repay=r9&conflict=9');
    const dialog = screen.getByRole('dialog', { name: '修正還款' });
    expect(within(dialog).getByRole('textbox', { name: '備註' })).toHaveValue('現金');
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ type: 'repayment.put', id: 'r9', body: { currency: 'JPY', amount: 700, fromId: B, toId: A, date: '2027-03-13', note: '現金' }, base: conflict.body }));
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledWith(conflict, 'fixed'));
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

  it('先畫出上次存的帳本，抓到新設定的結算幣別後直接顯示合併；自己選過就不改', () => {
    const settings = { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: null, rates: {}, version: 1, updatedAt: null };
    const synced = ledger({ settings: { ...settings, settlementCurrency: 'TWD', rates: { JPY: '0.2' }, version: 2 } });
    const { reload } = setup({ ledger: ledger({ settings }) }, settleUrl);
    expect(screen.getByRole('radio', { name: '分開' })).toHaveAttribute('aria-checked', 'true');
    reload(synced);
    expect(screen.getByRole('radio', { name: '合併' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: '分開' }));
    reload({ ...synced });
    expect(screen.getByRole('radio', { name: '分開' })).toHaveAttribute('aria-checked', 'true');
  });

  it('在這趟選過「分開」，換到另一趟的結算仍照那趟的設定', () => {
    const settings = { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: 'TWD', rates: { JPY: '0.2' }, version: 2, updatedAt: null };
    const { reload } = setup({ ledger: ledger({ settings }) }, settleUrl);
    const mode = (name: string) => screen.getByRole('radio', { name });
    fireEvent.click(mode('分開'));
    expect(mode('分開')).toHaveAttribute('aria-checked', 'true');
    reload(ledger({ tripId: 't2', settings: { ...settings, tripId: 't2' } }));
    expect(mode('合併')).toHaveAttribute('aria-checked', 'true');
  });

  it('分開結算：每個幣別一張卡片，列出每人已付與應付和建議轉帳', () => {
    setup({}, settleUrl);
    const card = screen.getByRole('group', { name: '每個人' });
    const amin = within(card).getByTestId(`settle-balance-${A}`);
    expect(amin).toHaveTextContent('已付 4,800 · 應付 1,600');
    expect(amin).toHaveTextContent('應收 3,200');
    expect(screen.getByText('單位是日圓。各幣別分開計算，不同幣別不會互抵。')).toBeTruthy();
    const transfers = within(screen.getByRole('group', { name: '建議轉帳' }));
    expect(transfers.getAllByTestId('expense-transfer')).toHaveLength(2);
    expect(transfers.getAllByRole('button', { name: /^記還款：/ })).toHaveLength(2);
    expect(screen.getByRole('group', { name: '還款紀錄' })).toHaveTextContent('還沒有還款');
  });

  it('多幣別分開結算：每個幣別各一張卡片', () => {
    const l = ledger();
    setup({ ledger: { ...l, expenses: [...l.expenses, twdDinner] } }, settleUrl);
    expect(screen.getByRole('group', { name: '日圓 JPY' })).toBeTruthy();
    expect(screen.getByRole('group', { name: '新台幣 TWD' })).toBeTruthy();
  });

  it('還清之後顯示已結清', () => {
    const repaid = (id: string, fromId: string) => ({ id, currency: 'JPY', amount: 1600, fromId, toId: A, date: '2027-03-14', note: null, createdBy: 'u1', updatedBy: 'u1', createdByBot: null, updatedByBot: null, version: 1, createdAt: '2027-03-14T00:00:00Z', updatedAt: '2027-03-14T00:00:00Z' });
    setup({ ledger: ledger({ repayments: [repaid('r1', B), repaid('r2', C)] }) }, settleUrl);
    expect(within(screen.getByTestId('settle-view')).getByRole('heading', { name: '已結清' })).toBeTruthy();
    expect(screen.getByText('之後補記支出，結算會再出現。')).toBeTruthy();
    expect(screen.getByRole('group', { name: '還款紀錄' })).toHaveTextContent('小美（你） → 阿明');
  });

  it('合併結算缺匯率：列出缺哪些幣別，「填匯率」打開幣別與匯率', async () => {
    const saveSettings = vi.fn().mockResolvedValue(null);
    setup({ ledger: ledger({ settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: 'TWD', rates: {}, version: 3, updatedAt: null } }), saveSettings }, settleUrl);
    fireEvent.click(screen.getByRole('radio', { name: '合併' }));
    expect(screen.getByRole('status')).toHaveTextContent('還缺日圓的匯率，補上後才能合併結算。');
    fireEvent.click(screen.getByRole('button', { name: '填匯率' }));
    fireEvent.change(screen.getByRole('textbox', { name: '1 日圓 換多少新台幣' }), { target: { value: '0.21' } });
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await vi.waitFor(() => expect(saveSettings).toHaveBeenCalledWith({ settlementCurrency: 'TWD', rates: { JPY: '0.21' } }));
  });

  it('合併結算有匯率：只剩結算幣別的建議轉帳', () => {
    setup({ ledger: ledger({ settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: 'TWD', rates: { JPY: '0.2' } , version: 3, updatedAt: null } }) }, settleUrl);
    expect(screen.getByRole('radio', { name: '合併' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('合併成新台幣。')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: '建議轉帳' })).getAllByTestId('expense-transfer')[0]).toHaveTextContent('NT$320');
  });

  it('viewer 看得到結算，看不到記還款，也不能改匯率', () => {
    setup({ ledger: ledger({ canWrite: false, settings: { tripId: 't1', homeCurrency: 'TWD', travelCurrencies: ['JPY'], settlementCurrency: 'TWD', rates: {}, version: 3, updatedAt: null } }) }, settleUrl);
    fireEvent.click(screen.getByRole('radio', { name: '分開' }));
    expect(screen.getAllByTestId('expense-transfer').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^記還款/ })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: '合併' }));
    expect(screen.getByRole('status')).toHaveTextContent('還缺日圓的匯率');
    expect(screen.queryByRole('button', { name: '填匯率' })).toBeNull();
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
    fireEvent.click(within(page).getByRole('button', { name: '儲存' }));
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
    expect(screen.queryByRole('button', { name: '儲存' })).toBeNull();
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
