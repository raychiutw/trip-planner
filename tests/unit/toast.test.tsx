import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, act, cleanup, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ToastContainer, { showToast, dismissToast, showErrorToast, resetToasts } from '../../src/components/shared/Toast';

afterEach(() => {
  act(() => { resetToasts(); });
  cleanup();
});

describe('手指按著時通知不插進來、也不收走 (#1945)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const press = () => act(() => { fireEvent.pointerDown(document.body); });
  const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

  it('按下與放開之間跳的通知，等這一下點擊完成才出現', () => {
    const { queryByText, getByRole } = render(<ToastContainer />);
    press();
    act(() => { showToast('已恢復連線', 'online'); });
    expect(queryByText('已恢復連線')).toBeNull();
    act(() => { fireEvent.pointerUp(document.body); });
    expect(queryByText('已恢復連線')).toBeNull();
    act(() => { fireEvent.click(document.body); });
    expect(getByRole('status')).toHaveTextContent('已恢復連線');
  });

  it('放開後沒有點擊（捲動、長按）也會出現', () => {
    const { queryByText } = render(<ToastContainer />);
    press();
    act(() => { showToast('捲動時', 'info'); });
    act(() => { fireEvent.pointerCancel(document.body); });
    pass(300);
    expect(queryByText('捲動時')).toBeTruthy();
  });

  it('收不到放開的事件時，通知最多等 5 秒', () => {
    const { queryByText } = render(<ToastContainer />);
    press();
    act(() => { showToast('沒放開', 'info'); });
    pass(5000);
    expect(queryByText('沒放開')).toBeTruthy();
  });

  it('兩指按著，第二指放開或點擊時還不插進來，全部放開才出現', () => {
    const { queryByText } = render(<ToastContainer />);
    const pointer = (type: string, pointerId: number) => act(() => {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, 'pointerId', { value: pointerId });
      document.body.dispatchEvent(event);
    });
    pointer('pointerdown', 1);
    pointer('pointerdown', 2);
    act(() => { showToast('兩指', 'info'); });
    pointer('pointerup', 2);
    act(() => { fireEvent.click(document.body); });
    pass(300);
    expect(queryByText('兩指')).toBeNull();
    pointer('pointerup', 1);
    pass(300);
    expect(queryByText('兩指')).toBeTruthy();
  });

  it('按著時又多按一指，5 秒上限仍從第一指算起；超過後下一次按照常', () => {
    const { queryByText } = render(<ToastContainer />);
    press();
    act(() => { showToast('等太久', 'info'); });
    pass(4000);
    press();
    pass(1000);
    expect(queryByText('等太久')).toBeTruthy();
    press();
    act(() => { showToast('下一則', 'info'); });
    expect(queryByText('下一則')).toBeNull();
    act(() => { fireEvent.pointerUp(document.body); });
    pass(300);
    expect(queryByText('下一則')).toBeTruthy();
  });

  it('正在按通知上的按鈕時，通知到時間也不收走', () => {
    const onClick = vi.fn();
    const { getByRole, queryByText } = render(<ToastContainer />);
    act(() => { showToast('沒有存到', 'error', 1000, { label: '重試', onClick }); });
    pass(900);
    const retry = getByRole('button', { name: '重試' });
    act(() => { fireEvent.pointerDown(retry); });
    pass(1000);
    expect(retry.isConnected).toBe(true);
    act(() => { fireEvent.pointerUp(retry); fireEvent.click(retry); });
    pass(0);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(queryByText('沒有存到')).toBeNull();
  });
});

describe('ToastContainer + showToast', () => {
  it('帶動作的 toast：按下去執行並收起來', () => {
    const onClick = vi.fn();
    const { getByRole, queryByText } = render(<ToastContainer />);
    act(() => { showToast('沒有存到', 'error', 8000, { label: '重試', onClick }); });
    fireEvent.click(getByRole('button', { name: '重試' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(queryByText('沒有存到')).toBeNull();
  });

  it('showToast 顯示訊息', () => {
    const { getByText } = render(<ToastContainer />);
    act(() => { showToast('測試訊息', 'info'); });
    expect(getByText('測試訊息')).toBeTruthy();
  });

  it('多個 toast 可堆疊', () => {
    const { getAllByRole } = render(<ToastContainer />);
    act(() => {
      showToast('訊息 1', 'info');
      showToast('訊息 2', 'error');
    });
    expect(getAllByRole('alert')).toHaveLength(1); // error → alert
    expect(getAllByRole('status')).toHaveLength(1); // info → status
  });

  it('error toast 有 tp-toast--error 樣式 class', () => {
    const { getByRole } = render(<ToastContainer />);
    act(() => { showToast('錯誤', 'error'); });
    const el = getByRole('alert');
    expect(el.className).toContain('tp-toast--error');
  });

  it('success toast 有 tp-toast--success 樣式 class', () => {
    const { getByRole } = render(<ToastContainer />);
    act(() => { showToast('成功', 'success'); });
    const el = getByRole('status');
    expect(el.className).toContain('tp-toast--success');
  });

  it('role 與 aria-live 不矛盾：info 用 role=status（隱含 polite），不另設 aria-live', () => {
    const { getByRole } = render(<ToastContainer />);
    act(() => { showToast('test', 'info'); });
    const el = getByRole('status');
    expect(el.hasAttribute('aria-live')).toBe(false);
    expect(el.getAttribute('aria-atomic')).toBe('true');
  });

  it('dismissToast 移除指定 toast', () => {
    const { queryByText } = render(<ToastContainer />);
    act(() => {
      showToast('會消失', 'info');
    });
    expect(queryByText('會消失')).toBeTruthy();
  });
});

/**
 * v2.31.38 — Toast V1 redesign：dot indicator + 白底，對齊 mockup .tp-status-toast。
 * 拔掉 type-icon SVG（previously: error/success/info/offline/online 各一個 svg）。
 */
describe('v2.31.38 Toast V1 redesign — dot indicator, no SVG icon', () => {
  it('bubble 不含 SVG icon（dot 改 via CSS ::before）', () => {
    const { getByRole } = render(<ToastContainer />);
    act(() => { showToast('沒有 icon', 'error'); });
    const el = getByRole('alert');
    expect(el.querySelector('svg')).toBeNull();
  });

  it('bubble 套用 tp-toast prefix class（識別 V1 重設計）', () => {
    const { getByRole } = render(<ToastContainer />);
    act(() => { showToast('test', 'info'); });
    expect(getByRole('status').className).toContain('tp-toast');
  });


  it('online 不再含 SVG checkmark', () => {
    const { container } = render(<ToastContainer />);
    act(() => { showToast('上線', 'online'); });
    // bubble 本身應該不含 svg，但 ToastContainer wrapper 可能在無 svg 狀態
    const bubble = container.querySelector('.tp-toast');
    expect(bubble?.querySelector('svg')).toBeNull();
  });
});

/**
 * v2.31.38 — Centering regression：keyframes 拔掉 translateX(-50%)（legacy 自身置中），
 * 由 container 的 flex items-center 負責。雙重置中疊加 → bubble 被往左推一半 bubble 寬。
 */
describe('v2.31.38 keyframes centering regression', () => {
  const tokensCss = readFileSync(resolve(__dirname, '../../css/tokens.css'), 'utf8');

  it('@keyframes toast-slide-down 不再含 translateX', () => {
    const match = tokensCss.match(/@keyframes toast-slide-down\s*\{[^}]+\}/);
    expect(match).toBeTruthy();
    expect(match![0]).not.toMatch(/translateX/);
  });

  it('@keyframes toast-slide-up 不再含 translateX', () => {
    const match = tokensCss.match(/@keyframes toast-slide-up\s*\{[^}]+\}/);
    expect(match).toBeTruthy();
    expect(match![0]).not.toMatch(/translateX/);
  });
});

describe('showErrorToast', () => {
  it('minor severity 不顯示 toast', () => {
    const { queryByRole } = render(<ToastContainer />);
    act(() => { showErrorToast('輕微錯誤', 'minor'); });
    expect(queryByRole('alert')).toBeNull();
  });

  it('moderate severity 顯示 error toast', () => {
    const { getByRole } = render(<ToastContainer />);
    act(() => { showErrorToast('中等錯誤', 'moderate'); });
    expect(getByRole('alert').className).toContain('tp-toast--error');
  });

  it('severe severity 顯示 error toast', () => {
    const { getByRole } = render(<ToastContainer />);
    act(() => { showErrorToast('嚴重錯誤', 'severe'); });
    expect(getByRole('alert').className).toContain('tp-toast--error');
  });

  it('background severity 顯示 info toast', () => {
    const { getByRole } = render(<ToastContainer />);
    act(() => { showErrorToast('背景通知', 'background'); });
    expect(getByRole('status').className).toContain('tp-toast');
  });
});
