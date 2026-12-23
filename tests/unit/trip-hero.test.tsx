import { describe, it, expect } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import TripHero from '../../src/components/trip/TripHero';
import TripTitleSwitcher from '../../src/components/shell/TripTitleSwitcher';

const BASE = {
  title: '2026 沖繩自駕五日遊',
  destinations: ['沖繩'],
  countries: 'JP',
  startDate: '2026-07-01',
  endDate: '2026-07-05',
  memberCount: 4,
  stopCount: 18,
  spent: '¥42,300',
  timeZone: 'Asia/Tokyo',
};

function stats() {
  return within(screen.getByRole('list', { name: '行程摘要' })).getAllByRole('listitem');
}

describe('TripHero', () => {
  it('行程名稱是 h1，eyebrow 是目的地與國家，副標是日期與旅伴', () => {
    render(<TripHero {...BASE} now={new Date('2026-06-19T12:00:00+09:00')} />);
    expect(screen.getByRole('heading', { level: 1, name: '2026 沖繩自駕五日遊' })).toBeTruthy();
    expect(screen.getByText('沖繩 · 日本')).toBeTruthy();
    expect(screen.getByText('7/1（三）– 7/5（日）· 4 位旅伴')).toBeTruthy();
  });

  it('三格：停留點、已記帳、出發倒數，倒數那格實心', () => {
    render(<TripHero {...BASE} now={new Date('2026-06-19T12:00:00+09:00')} />);
    const items = stats();
    expect(items.map((li) => li.textContent)).toEqual(['停留點18', '已記帳¥42,300', '出發倒數12 天']);
    expect(items.map((li) => li.hasAttribute('data-solid'))).toEqual([false, false, true]);
  });

  it('行程中與結束後，倒數格改成狀態', () => {
    const { rerender } = render(<TripHero {...BASE} now={new Date('2026-07-03T09:00:00+09:00')} />);
    expect(stats()[2]!.textContent).toBe('行程中第 3 天');
    rerender(<TripHero {...BASE} now={new Date('2026-07-09T09:00:00+09:00')} />);
    expect(stats()[2]!.textContent).toBe('行程已結束');
  });

  it('還沒有日期、旅伴或帳：不顯示假資料', () => {
    render(<TripHero {...BASE} startDate={null} endDate={null} memberCount={undefined} spent={null} destinations={[]} countries={null} now={new Date()} />);
    expect(stats().map((li) => li.textContent)).toEqual(['停留點18', '已記帳—']);
    expect(screen.queryByText(/位旅伴/)).toBeNull();
    expect(screen.queryByText('出發倒數')).toBeNull();
  });

  it('國家欄位是 JSON 陣列字串時也讀得懂', () => {
    render(<TripHero {...BASE} destinations={[]} countries={'["JP","KR"]'} now={new Date('2026-06-19T12:00:00+09:00')} />);
    expect(screen.getByText('日本 · 韓國')).toBeTruthy();
  });

  it('標題放行程切換器時，h1 內是切換行程鈕：開啟行程選單、選了就切換', () => {
    const onPick = vi.fn();
    const trips = [
      { tripId: 'okinawa', title: '2026 沖繩自駕五日遊' },
      { tripId: 'busan', title: '釜山三日' },
    ];
    render(<TripHero {...BASE} now={new Date('2026-06-19T12:00:00+09:00')} title={<TripTitleSwitcher label={BASE.title} trips={trips} activeTripId="okinawa" onPick={onPick} testIdPrefix="trip-hero" />} />);
    const h1 = screen.getByRole('heading', { level: 1, name: '2026 沖繩自駕五日遊' });
    const trigger = within(h1).getByRole('button', { name: '2026 沖繩自駕五日遊' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('data-testid', 'trip-hero-trip-title');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('menuitemradio', { name: /釜山三日/ }));
    expect(onPick).toHaveBeenCalledWith('busan');
  });

  it('只有一個行程時標題是純文字、沒有切換鈕', () => {
    render(<TripHero {...BASE} now={new Date()} title={<TripTitleSwitcher label={BASE.title} trips={[{ tripId: 'okinawa', title: BASE.title }]} activeTripId="okinawa" onPick={vi.fn()} testIdPrefix="trip-hero" />} />);
    expect(screen.getByRole('heading', { level: 1, name: BASE.title })).toBeTruthy();
    expect(within(screen.getByRole('heading', { level: 1 })).queryByRole('button')).toBeNull();
  });
});
