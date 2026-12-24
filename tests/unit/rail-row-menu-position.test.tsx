/** 選單整份留在畫面內：下方不夠就往上翻，靠邊的觸發鈕不會讓選單超出去。 */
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
