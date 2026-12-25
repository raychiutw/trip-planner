import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import FormSheet, { type FormSheetProps } from '../../src/components/form/FormSheet';

beforeEach(() => {
  window.scrollTo = vi.fn();
});

function mount(props: Partial<FormSheetProps> = {}) {
  const onClose = vi.fn();
  const onSubmit = vi.fn();
  const view = (next: Partial<FormSheetProps>) => (
    <FormSheet title="新增東西" testId="sheet" onClose={onClose} submit={{ label: '建立', onSubmit }} {...next}>
      <input aria-label="名稱" defaultValue="沖繩" />
    </FormSheet>
  );
  const { rerender } = render(view(props));
  return { onClose, onSubmit, update: (next: Partial<FormSheetProps>) => rerender(view(next)) };
}

const cancel = () => screen.getByRole('button', { name: '取消' });

describe('FormSheet 標題列', () => {
  it('左 ✕ 讀作「取消」、右 ✓ 讀作動作名稱，並有相同的提示文字', () => {
    const { onSubmit } = mount();
    expect(screen.getByRole('dialog', { name: '新增東西' })).toBeInTheDocument();
    const [first, last] = [cancel(), screen.getByRole('button', { name: '建立' })];
    expect(first).toHaveAttribute('title', '取消');
    expect(last).toHaveAttribute('title', '建立');
    fireEvent.click(last);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('必填未完成時 ✓ 停用但留在原位', () => {
    const { onSubmit } = mount({ submit: { label: '建立', onSubmit: vi.fn(), disabled: true } });
    expect(screen.getByRole('button', { name: '建立' })).toBeDisabled();
    fireEvent.submit(screen.getByLabelText('名稱').closest('form')!);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('送出中：顯示進度，✕ 與 ✓ 都停用，Esc 與點背景都不能離開', () => {
    const onSubmit = vi.fn();
    const { onClose } = mount({ submit: { label: '建立', onSubmit, busy: true } });
    const submit = screen.getByRole('button', { name: '建立' });
    expect(submit).toHaveAttribute('aria-busy', 'true');
    expect(submit).toBeDisabled();
    expect(cancel()).toBeDisabled();
    fireEvent.submit(screen.getByLabelText('名稱').closest('form')!);
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('sheet-backdrop'));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('失敗訊息用 alert 顯示，已填的內容還在', () => {
    const { update } = mount({ submit: { label: '建立', onSubmit: vi.fn(), busy: true } });
    fireEvent.change(screen.getByLabelText('名稱'), { target: { value: '東京' } });
    update({ error: '建立失敗' });
    expect(screen.getByRole('alert')).toHaveTextContent('建立失敗');
    expect(screen.getByLabelText('名稱')).toHaveValue('東京');
  });
});

describe('FormSheet 離開', () => {
  it('沒改過：✕ 直接關閉', () => {
    const { onClose } = mount();
    fireEvent.click(cancel());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['按 ✕', () => fireEvent.click(cancel())],
    ['按 Esc', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['點背景', () => fireEvent.click(screen.getByTestId('sheet-backdrop'))],
  ])('改過：%s 先問，只有「捨棄變更」；選了才關閉', async (_name, leave) => {
    const { onClose } = mount({ dirty: true });
    leave();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('點旁邊或按 Esc 回到編輯', () => {
    const { onClose } = mount({ dirty: true });
    fireEvent.click(cancel());
    fireEvent.click(screen.getByTestId('sheet-discard-scrim'));
    expect(screen.queryByRole('button', { name: '捨棄變更' })).toBeNull();
    fireEvent.click(cancel());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: '捨棄變更' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('問要不要捨棄時不能送出，送出中不能捨棄', () => {
    const onSubmit = vi.fn();
    const { onClose, update } = mount({ dirty: true, submit: { label: '建立', onSubmit, shortcut: true } });
    fireEvent.click(cancel());
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    fireEvent.submit(screen.getByLabelText('名稱').closest('form')!);
    expect(onSubmit).not.toHaveBeenCalled();
    update({ dirty: true, submit: { label: '建立', onSubmit, busy: true } });
    fireEvent.click(screen.getByRole('button', { name: '捨棄變更' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('⌘S 與 ⌘Enter 等同按 ✓；停用、送出中或在下一步時不送出', () => {
    const onSubmit = vi.fn();
    const submit = { label: '儲存', onSubmit, shortcut: true };
    const { update } = mount({ submit });
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(2);
    update({ submit: { ...submit, disabled: true } });
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    update({ submit: { ...submit, busy: true } });
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    update({ submit, step: { title: '下一步', onBack: vi.fn(), content: null } });
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it('改過時關閉分頁會被瀏覽器攔下，沒改過不攔', () => {
    const { update } = mount({ dirty: true });
    const leave = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(leave()).toBe(true);
    update({ dirty: false });
    expect(leave()).toBe(false);
  });
});

describe('FormSheet 自動儲存', () => {
  it('另有要詢問的內容時：先把能存的存完再問，捨棄只丟掉那一項', async () => {
    let finish!: (ok: boolean) => void;
    const flush = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
    const { onClose } = mount({ submit: undefined, dirty: true, autosave: { pending: true, flush } });
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(flush).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: '捨棄變更' })).toBeNull();
    await act(async () => finish(true));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '捨棄變更' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('只有 ✓，讀作「完成」；沒有 ✕', () => {
    const { onClose } = mount({ submit: undefined, autosave: { pending: false, flush: vi.fn() } });
    expect(screen.queryByRole('button', { name: '取消' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('還有變更沒存：先存完再關閉', async () => {
    let finish!: (ok: boolean) => void;
    const flush = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
    const { onClose } = mount({ submit: undefined, autosave: { pending: true, flush } });
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(flush).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '完成' })).toHaveAttribute('aria-busy', 'true');
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => finish(true));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('存失敗就留在原地並問是否捨棄，不會困住使用者', async () => {
    const { onClose } = mount({ submit: undefined, autosave: { pending: true, flush: async () => false } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '完成' })); });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '捨棄變更' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('FormSheet 下一步', () => {
  function Stepped({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <FormSheet title="新增東西" testId="sheet" onClose={onClose} submit={{ label: '建立', onSubmit: vi.fn() }}
        step={open ? { title: '目的地', onBack: () => setOpen(false), content: <input aria-label="搜尋" /> } : null}>
        <input aria-label="名稱" />
        <button type="button" onClick={() => setOpen(true)}>選目的地</button>
      </FormSheet>
    );
  }

  it('在同一個視窗推入：左上是 ‹、沒有 ✕ 與 ✓；退回後內容還在，焦點回到原來的列', async () => {
    const onClose = vi.fn();
    render(<Stepped onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('名稱'), { target: { value: '東京' } });
    screen.getByText('選目的地').focus();
    fireEvent.click(screen.getByText('選目的地'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: '目的地' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '取消' })).toBeNull();
    expect(screen.queryByRole('button', { name: '建立' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    expect(screen.getByLabelText('名稱')).toHaveValue('東京');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText('選目的地')));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('連續推入兩步再逐步退回：每一步的焦點都回到原來的按鈕', () => {
    function Nested() {
      const [page, setPage] = useState<'main' | 'places' | 'change'>('main');
      const steps = {
        main: null,
        places: { title: '管理地點', testId: 'places', onBack: () => setPage('main'), content: <button type="button" data-testid="change-row" onClick={() => setPage('change')}>換成別的地點</button> },
        change: { title: '換景點', testId: 'change', onBack: () => setPage('places'), content: null },
      };
      return (
        <FormSheet title="編輯停留點" testId="sheet" onClose={vi.fn()} step={steps[page]}>
          <button type="button" onClick={() => setPage('places')}>管理地點</button>
        </FormSheet>
      );
    }
    render(<Nested />);
    fireEvent.click(screen.getByRole('button', { name: '管理地點' }));
    expect(screen.getByTestId('places')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: '換成別的地點' }));
    expect(screen.getByTestId('change')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    expect(screen.getByRole('button', { name: '換成別的地點' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    expect(screen.getByRole('button', { name: '管理地點' })).toHaveFocus();
  });

  it('下一步問要不要捨棄時，確認鈕與重試都不動作', () => {
    const onPress = vi.fn();
    const onRetry = vi.fn();
    mount({ step: { title: '目的地', testId: 'step', dirty: true, onBack: vi.fn(), confirm: { label: '儲存', onPress }, error: '沒有存到', onRetry, content: null } });
    const press = () => {
      fireEvent.click(screen.getByRole('button', { name: '儲存' }));
      fireEvent.click(screen.getByRole('button', { name: '重試' }));
    };
    fireEvent.click(screen.getByTestId('step-back'));
    expect(screen.getByTestId('sheet-discard')).toBeInTheDocument();
    press();
    expect(onPress).not.toHaveBeenCalled();
    expect(onRetry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('sheet-discard-scrim'));
    press();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('Esc 先退回上一步，不關閉整個視窗', () => {
    const onClose = vi.fn();
    render(<Stepped onClose={onClose} />);
    fireEvent.click(screen.getByText('選目的地'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: '新增東西' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('FormSheet 往下滑', () => {
  const swipe = (target: Element, dy: number) => {
    fireEvent.touchStart(target, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchMove(target, { touches: [{ clientX: 100, clientY: 100 + dy / 2 }] });
    fireEvent.touchMove(target, { touches: [{ clientX: 100, clientY: 100 + dy }] });
    fireEvent.touchEnd(target, { changedTouches: [{ clientX: 100, clientY: 100 + dy }] });
  };

  it('滑超過 90px 關閉，不到就彈回', () => {
    const { onClose } = mount();
    swipe(screen.getByText('新增東西'), 60);
    expect(onClose).not.toHaveBeenCalled();
    swipe(screen.getByText('新增東西'), 140);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('改過時往下滑也要先問', () => {
    const { onClose } = mount({ dirty: true });
    swipe(screen.getByText('新增東西'), 140);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '捨棄變更' })).toBeInTheDocument();
  });

  it('內容捲到一半時往下滑是捲動，不是關閉', () => {
    const { onClose } = mount();
    const body = screen.getByTestId('sheet-body');
    Object.defineProperty(body, 'scrollTop', { value: 80, configurable: true });
    swipe(screen.getByLabelText('名稱'), 140);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('FormSheet 瀏覽器上一頁', () => {
  function route(props: Partial<FormSheetProps>, page = '/form') {
    const onClose = vi.fn();
    const sheet = (
      <FormSheet title="新增東西" testId="sheet" onClose={onClose} submit={{ label: '建立', onSubmit: vi.fn() }} {...props}>
        <input aria-label="名稱" />
      </FormSheet>
    );
    const router = createMemoryRouter(
      [{ path: '/list', element: <p>清單</p> }, { path: page, element: sheet }],
      { initialEntries: ['/list', page], initialIndex: 1 },
    );
    render(<RouterProvider router={router} />);
    return { router, onClose };
  }

  it('有自己網址的視窗：沒改過就回到上一頁', async () => {
    const { router } = route({ routed: true });
    await act(async () => { await router.navigate(-1); });
    expect(router.state.location.pathname).toBe('/list');
  });

  it('有自己網址的視窗：改過會先問，捨棄才離開', async () => {
    const { router } = route({ routed: true, dirty: true });
    await act(async () => { await router.navigate(-1); });
    expect(router.state.location.pathname).toBe('/form');
    fireEvent.click(screen.getByTestId('sheet-discard-scrim'));
    expect(router.state.location.pathname).toBe('/form');
    await act(async () => { await router.navigate(-1); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '捨棄變更' })); });
    expect(router.state.location.pathname).toBe('/list');
  });

  it('送出中不能用上一頁離開', async () => {
    const { router } = route({ routed: true, submit: { label: '建立', onSubmit: vi.fn(), busy: true } });
    await act(async () => { await router.navigate(-1); });
    expect(router.state.location.pathname).toBe('/form');
    expect(screen.queryByRole('button', { name: '捨棄變更' })).toBeNull();
  });

  it('自動儲存：還沒存完先存再離開', async () => {
    const flush = vi.fn(async () => true);
    const { router } = route({ routed: true, submit: undefined, autosave: { pending: true, flush } });
    await act(async () => { await router.navigate(-1); });
    expect(flush).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(router.state.location.pathname).toBe('/list'));
  });

  it('疊在頁面上的視窗：上一頁只關閉視窗，網址不變', async () => {
    const { router, onClose } = route({});
    await act(async () => { await router.navigate(-1); });
    expect(router.state.location.pathname).toBe('/form');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('在下一步時按上一頁：退回上一步', async () => {
    const onBack = vi.fn();
    const { router, onClose } = route({ routed: true, step: { title: '目的地', onBack, content: null } });
    await act(async () => { await router.navigate(-1); });
    expect(router.state.location.pathname).toBe('/form');
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});
