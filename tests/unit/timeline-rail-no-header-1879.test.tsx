import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TimelineRail from '../../src/components/trip/TimelineRail';
import type { TimelineEntryData } from '../../src/components/trip/TimelineEvent';
import { TripIdContext } from '../../src/contexts/TripIdContext';

vi.mock('../../src/hooks/useTripSegments', () => ({
  useTripSegments: () => ({ segments: [], segmentMap: new Map(), loading: false }),
}));

const EVENTS: TimelineEntryData[] = [
  { id: 1, time: '09:00-10:00', title: '首里城', stopPois: [{ poiId: 1, sortOrder: 1, name: '首里城' }] },
  { id: 2, time: '11:00-12:00', title: '國際通', stopPois: [{ poiId: 2, sortOrder: 1, name: '國際通' }] },
];

describe('TimelineRail 上方不重複每日色卡的停留點數（#1879）', () => {
  it('時間軸上方沒有「N 個停留點」那行', () => {
    render(
      <MemoryRouter>
        <TripIdContext.Provider value="okinawa-2026">
          <TimelineRail events={EVENTS} />
        </TripIdContext.Provider>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('timeline-rail-row-1')).toBeInTheDocument();
    expect(screen.queryByText(/個停留點/)).toBeNull();
  });
});
