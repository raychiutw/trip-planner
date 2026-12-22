import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DaySection from '../../src/components/trip/DaySection';
import type { Day, DaySummary } from '../../src/types/trip';

vi.mock('../../src/contexts/TripIdContext', () => ({
  useTripId: () => 'trip-1',
}));
vi.mock('../../src/hooks/useTripSegments', () => ({
  useTripSegments: () => ({ segmentMap: new Map() }),
}));
vi.mock('../../src/components/trip/Timeline', () => ({
  default: () => <div data-testid="timeline">行程時間軸</div>,
}));

const timeline = [
  { id: 11, time: '09:00-10:00', title: '首里城', travel: { distanceM: 6600 } },
  { id: 12, time: '18:00-19:00', title: '國際通' },
] as unknown as Day['timeline'];

function day(overrides: Partial<Day> = {}): Day {
  return { id: 1, dayNum: 1, hotel: null, timeline, ...overrides };
}
function summary(overrides: Partial<DaySummary> = {}): DaySummary {
  return { id: 1, dayNum: 1, date: '2026-07-01', dayOfWeek: '三', label: '那霸市區', ...overrides };
}

describe('每日色卡（#1882）', () => {
  it('是該天的錨點，在時間軸之前', () => {
    render(<DaySection dayNum={1} day={day()} daySummary={summary()} />);
    const card = screen.getByTestId('day-card');
    expect(card.id).toBe('day1');
    expect(card.nextElementSibling?.firstElementChild).toBe(screen.getByTestId('timeline'));
  });

  it('實心 Day 序號方塊、日期、當天標題、停留點／距離／時長', () => {
    render(<DaySection dayNum={1} day={day()} daySummary={summary()} />);
    const card = screen.getByTestId('day-card');
    const badge = card.querySelector('.tp-day-card-badge');
    expect(badge?.textContent).toBe('Day1');
    expect(badge?.getAttribute('aria-hidden')).toBe('true');
    expect(within(card).getByText('7/1（三）')).toHaveClass('tp-day-card-date');
    expect(within(card).getByRole('heading', { level: 2 })).toHaveAccessibleName('Day 1：那霸市區');
    expect(within(card).getByText('2 個停留點 · 7 km · 10 小時')).toHaveClass('tp-day-card-meta');
  });

  it('沒有當天標題時，日期當標題、不重複顯示', () => {
    render(<DaySection dayNum={2} day={day({ dayNum: 2 })} daySummary={summary({ dayNum: 2, label: null })} />);
    const card = screen.getByTestId('day-card');
    expect(within(card).getByRole('heading', { level: 2 })).toHaveAccessibleName('Day 2：7/1（三）');
    expect(card.querySelector('.tp-day-card-date')).toBeNull();
  });

  it('沒有日期也沒有標題時，標題是 Day N', () => {
    render(<DaySection dayNum={3} day={day({ dayNum: 3, timeline: [] })} daySummary={{ id: 3, dayNum: 3 }} />);
    const card = screen.getByTestId('day-card');
    expect(within(card).getByRole('heading', { level: 2 })).toHaveAccessibleName('Day 3');
    expect(card.querySelector('.tp-day-card-meta')).toBeNull();
  });

  it('只有一站時仍顯示停留點數', () => {
    render(<DaySection dayNum={1} day={day({ timeline: timeline.slice(0, 1) })} daySummary={summary()} />);
    expect(within(screen.getByTestId('day-card')).getByText('1 個停留點 · 1 小時')).toBeInTheDocument();
  });

  it('取代舊的 Day 頂部 hero', () => {
    render(<DaySection dayNum={1} day={day()} daySummary={summary()} />);
    expect(document.querySelector('.tp-hero')).toBeNull();
  });
});
