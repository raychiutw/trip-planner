/**
 * DesktopSidebar（#1926）：六個主導覽項目、行程搜尋與行程清單，外形與項目照 #1911 原型。
 */
import { describe, it, expect } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import DesktopSidebar from '../../src/components/shell/DesktopSidebar';
import { rememberBranchLocation } from '../../src/lib/branchMemory';
import type { MyTrip } from '../../src/hooks/useMyTrips';

const TRIPS: MyTrip[] = [
  { tripId: 'kyoto-5', name: '京都五日行' },
  { tripId: 'okinawa-7', name: '沖繩七日遊' },
];

function LocationProbe() {
  return <output data-testid="loc">{useLocation().pathname}</output>;
}

function renderSidebar(opts: {
  path?: string;
  trips?: MyTrip[];
  activeTripId?: string | null;
} = {}) {
  return render(
    <MemoryRouter initialEntries={[opts.path ?? '/trips']}>
      <DesktopSidebar trips={opts.trips} activeTripId={opts.activeTripId} />
      <LocationProbe />
    </MemoryRouter>,
  );
}

describe('DesktopSidebar — 項目與行程清單', () => {
  it('照原型：沒有品牌列與帳號列，搜尋行程在側欄最頂', () => {
    const { container, getByRole, queryByTestId } = renderSidebar({ trips: TRIPS });
    expect(container.textContent).not.toContain('Tripline');
    expect(queryByTestId('sidebar-account-card')).toBeNull();
    const nav = getByRole('navigation', { name: '主要導覽' });
    const search = getByRole('searchbox', { name: '搜尋行程' });
    expect(search.getAttribute('placeholder')).toBe('搜尋行程');
    expect(search.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('清除鈕清空搜尋文字，焦點回到搜尋欄', () => {
    const { getByRole, queryByRole, getByTestId, queryByTestId } = renderSidebar({ trips: TRIPS });
    const search = getByRole('searchbox') as HTMLInputElement;
    expect(queryByRole('button', { name: '清除文字' })).toBeNull();
    fireEvent.change(search, { target: { value: '沖繩' } });
    expect(queryByTestId('sidebar-trip-kyoto-5')).toBeNull();
    fireEvent.click(getByRole('button', { name: '清除文字' }));
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(getByTestId('sidebar-trip-kyoto-5')).toBeTruthy();
  });

  it('搜尋國家名稱也找得到，和切換行程視窗同一套規則', () => {
    const { getByRole, getByTestId, queryByTestId } = renderSidebar({ trips: [
      { tripId: 'kyoto-5', name: '京都五日行', countries: 'JP' },
      { tripId: 'seoul', name: '首爾', countries: 'KR' },
    ] });
    fireEvent.change(getByRole('searchbox'), { target: { value: '日本' } });
    expect(getByTestId('sidebar-trip-kyoto-5')).toBeTruthy();
    expect(queryByTestId('sidebar-trip-seoul')).toBeNull();
    fireEvent.change(getByRole('searchbox'), { target: { value: '' } });
  });

  it('目前行程在「過去」裡時，預設就展開看得到', () => {
    const past = { tripId: 'old', name: '舊行程', startDate: '2020-01-01', endDate: '2020-01-02' } as MyTrip;
    const { getByTestId } = renderSidebar({ trips: [...TRIPS, past], activeTripId: 'old' });
    expect(getByTestId('sidebar-trip-old').getAttribute('aria-current')).toBe('page');
  });

  it('trips=undefined → loading skeleton（不先渲染空態）', () => {
    const { container } = renderSidebar({ trips: undefined });
    expect(container.querySelector('.tp-sidebar-trips-loading')).not.toBeNull();
    expect(container.querySelector('.tp-sidebar-trips-empty')).toBeNull();
  });

  it('trips=[] → 空態「尚無行程」', () => {
    const { getByText, container } = renderSidebar({ trips: [] });
    expect(getByText('尚無行程')).not.toBeNull();
    expect(container.querySelector('.tp-sidebar-trips-loading')).toBeNull();
  });

  it('trips 清單 render 每個行程 name + /trips?selected= 連結', () => {
    const { getByTestId } = renderSidebar({ trips: TRIPS });
    const a = getByTestId('sidebar-trip-kyoto-5') as HTMLAnchorElement;
    expect(a.textContent).toContain('京都五日行');
    expect(a.getAttribute('href')).toBe('/trips?selected=kyoto-5');
  });

  it('activeTripId 對應行程套 .is-active + aria-current', () => {
    const { getByTestId } = renderSidebar({ trips: TRIPS, activeTripId: 'okinawa-7' });
    const active = getByTestId('sidebar-trip-okinawa-7');
    const inactive = getByTestId('sidebar-trip-kyoto-5');
    expect(active.classList.contains('is-active')).toBe(true);
    expect(active.getAttribute('aria-current')).toBe('page');
    expect(inactive.classList.contains('is-active')).toBe(false);
  });

  it('主導覽：行程／地圖／分帳／收藏／探索／Bot', () => {
    const { container } = renderSidebar({ trips: TRIPS });
    const nav = container.querySelector('[aria-label="主要導覽"]')!;
    expect(Array.from(nav.querySelectorAll('a')).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['行程', '/trips'], ['地圖', '/map'], ['分帳', '/expense'], ['收藏', '/favorites'], ['探索', '/explore'], ['Bot', '/bot'],
    ]);
  });

  it('在 /explore 只有「探索」選中，「收藏」不選中', () => {
    const { container } = renderSidebar({ path: '/explore', trips: TRIPS });
    expect(Array.from(container.querySelectorAll('[aria-label="主要導覽"] [aria-current="page"]')).map((a) => a.textContent)).toEqual(['探索']);
  });

  it('從探索點「收藏」會到收藏，不會回到記住的探索', () => {
    rememberBranchLocation('favorites', '/explore?q=x');
    const { getByTestId } = renderSidebar({ path: '/explore', trips: TRIPS });
    fireEvent.click(getByTestId('sidebar-nav-favorites'));
    expect(getByTestId('loc').textContent).toBe('/favorites');
  });

  it('active nav：在 /bot「Bot」is-active，其餘不 active', () => {
    const { getByTestId } = renderSidebar({ path: '/bot', trips: TRIPS });
    expect(getByTestId('sidebar-nav-bot').className).toContain('is-active');
    expect(getByTestId('sidebar-nav-bot').getAttribute('aria-current')).toBe('page');
    expect(getByTestId('sidebar-nav-trips').className).not.toContain('is-active');
  });

  it('active nav：在 /trip/okinawa/map「地圖」active、「行程」不 active（避免兩個同亮）', () => {
    const { getByTestId } = renderSidebar({ path: '/trip/okinawa/map', trips: TRIPS });
    expect(getByTestId('sidebar-nav-map').className).toContain('is-active');
    expect(getByTestId('sidebar-nav-trips').className).not.toContain('is-active');
  });
});
