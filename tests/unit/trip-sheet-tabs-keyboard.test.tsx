/**
 * TripSheetTabs — keyboard navigation 測試（B-P6 task 5.3）
 *
 * W3C ARIA tabs pattern keyboard 規範：
 * - ArrowRight：focus 下一個 tab，活化它（循環到頭尾）
 * - ArrowLeft：focus 前一個 tab，活化它
 * - Home：跳第一個 tab
 * - End：跳最後一個 tab
 * - 切換後 focus 必須移到新 active tab button
 *
 * Reference: https://www.w3.org/WAI/ARIA/apg/patterns/tabs/examples/tabs-automatic/
 *
 * V2 cutover (migration 0046): 'ideas' tab retired。
 * v2.31.85：'itinerary' tab 拿掉；#1791：'chat' tab 拿掉，SHEET_TABS 只剩 map。
 */
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import TripSheetTabs from '../../src/components/trip/TripSheetTabs';
import { sheetTabId, type SheetTab } from '../../src/lib/trip-url';

function setup(currentTab: SheetTab = 'map') {
  const onChange = vi.fn();
  const utils = render(<TripSheetTabs currentTab={currentTab} onChange={onChange} />);
  return { ...utils, onChange };
}

function getTablist(container: HTMLElement) {
  const el = container.querySelector('[role="tablist"]') as HTMLElement;
  if (!el) throw new Error('tablist not found');
  return el;
}

describe('TripSheetTabs — keyboard navigation（聊天分頁退場後只剩地圖）', () => {
  it.each(['ArrowRight', 'ArrowLeft', 'Home', 'End'])('%s 停在唯一的地圖分頁', (key) => {
    const { container, onChange } = setup('map');
    fireEvent.keyDown(getTablist(container), { key });
    expect(onChange).toHaveBeenCalledWith('map');
  });

  it('其他 key（如 Enter / Space）不觸發 onChange（讓 click handler 處理）', () => {
    const { container, onChange } = setup('map');
    fireEvent.keyDown(getTablist(container), { key: 'Enter' });
    fireEvent.keyDown(getTablist(container), { key: ' ' });
    fireEvent.keyDown(getTablist(container), { key: 'a' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ArrowRight preventDefault — 避免頁面 horizontal scroll', () => {
    const { container } = setup('map');
    const notDefault = fireEvent.keyDown(getTablist(container), { key: 'ArrowRight' });
    expect(notDefault).toBe(false);
  });

});
