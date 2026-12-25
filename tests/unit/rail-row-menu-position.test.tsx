import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RailRowMenu } from '../../src/components/trip/RailRowMenu';

const MENU = { width: 256, height: 400 };

function openAt(trigger: { top: number; right: number }) {
  render(<RailRowMenu menuId="m" label="行程" testid="t" items={[{ kind: 'item', label: '分享', onSelect: () => {} }]} />);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(MENU.width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(MENU.height);
  vi.spyOn(screen.getByTestId('t'), 'getBoundingClientRect').mockReturnValue({
    top: trigger.top, bottom: trigger.top + 44, right: trigger.right, left: trigger.right - 44, width: 44, height: 44, x: 0, y: 0, toJSON: () => ({}),
  });
  const menu = document.getElementById('m')!;
  fireEvent(menu, Object.assign(new Event('toggle'), { newState: 'open', oldState: 'closed' }));
  return { top: parseFloat(menu.style.top), left: parseFloat(menu.style.left) };
}

describe('選單位置', () => {
  afterEach(() => vi.restoreAllMocks());

  it('下方放得下：貼在觸發鈕下面，右緣對齊', () => {
    expect(openAt({ top: 100, right: 900 })).toEqual({ top: 150, left: 644 });
  });

  it('下方放不下：往上翻', () => {
    expect(openAt({ top: 700, right: 900 })).toEqual({ top: 294, left: 644 });
  });

  it('觸發鈕靠左：選單不超出左緣', () => {
    expect(openAt({ top: 100, right: 60 })).toEqual({ top: 150, left: 8 });
  });
});

describe('開啟時的焦點', () => {
  const items = ['分享', '下移一格'].map((label) => ({ kind: 'item' as const, label, onSelect: () => {} }));
  const open = (before?: () => void) => {
    render(<RailRowMenu menuId="m" label="行程" testid="t" items={items} />);
    fireEvent.click(screen.getByTestId('t'));
    const menu = document.getElementById('m')!;
    menu.removeAttribute('popover');
    before?.();
    fireEvent(menu, Object.assign(new Event('toggle'), { newState: 'open', oldState: 'closed' }));
  };
  const item = (name: string) => screen.getByRole('menuitem', { name, hidden: true });

  it('移到第一項', () => {
    open();
    expect(item('分享')).toHaveFocus();
  });

  it('使用者已經移到別項，就不拉回第一項', () => {
    open(() => item('下移一格').focus());
    expect(item('下移一格')).toHaveFocus();
  });
});

describe('長按開啟的選單', () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  function Row() {
    const row = useRef<HTMLDivElement>(null);
    return (
      <div ref={row} data-testid="row">
        <RailRowMenu menuId="held" label="行程" items={[{ kind: 'item', label: '分享', onSelect: () => {} }]} contextTargetRef={row} hideTrigger />
      </div>
    );
  }

  it('開著時整列被移除，之後按 Esc 不會被攔下', () => {
    vi.useFakeTimers();
    HTMLElement.prototype.showPopover ??= () => {};
    HTMLElement.prototype.hidePopover ??= () => {};
    const { unmount } = render(<Row />);
    fireEvent(screen.getByTestId('row'), Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 10, clientY: 10 }));
    vi.advanceTimersByTime(500);
    const whileOpen = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    document.body.dispatchEvent(whileOpen);
    expect(whileOpen.defaultPrevented).toBe(true);
    unmount();
    const after = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    document.body.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});
