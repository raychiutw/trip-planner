/**
 * day-section-no-inline-style.test.tsx — F002 TDD red test
 *
 * 驗證：DaySection render 後的 DOM 中每日色卡區域
 * 不含 style="..." attribute（靜態 layout style 應移至 CSS class）。
 *
 * 允許例外：有 dynamic value 的 inline style（若存在）
 */

import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DndContext } from '@dnd-kit/core';
import DaySection from '../../src/components/trip/DaySection';
import type { Day, DaySummary } from '../../src/types/trip';

const mockDay: Day = {
  id: 1,
  label: '那霸市區',
  date: '2026-07-27',
  hotel: null,
  timeline: [],
};

const mockDaySummary: DaySummary = {
  date: '2026-07-27',
  dayOfWeek: '日',
  label: '那霸市區',
};

function renderDay() {
  return render(
    <MemoryRouter initialEntries={['/trip/test-trip']}>
      <DndContext><DaySection
        dayNum={1}
        day={mockDay}
        daySummary={mockDaySummary}
        isActive={false}
      /></DndContext>
    </MemoryRouter>,
  );
}

describe('DaySection — 每日色卡無靜態 inline style (F002)', () => {
  it('色卡與其子元素都不含 style attribute（靜態 layout 已移至 CSS class）', () => {
    const { container } = renderDay();
    const card = container.querySelector('.tp-day-card');
    expect(card).not.toBeNull();
    expect(card?.getAttribute('style')).toBeNull();
    expect(card?.querySelectorAll('[style]').length).toBe(0);
  });
});
