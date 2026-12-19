/**
 * DesktopSidebar (rev2 owner 2026-07-19, §10.1) — 左欄 macOS sidebar：
 * primary nav（行程/地圖/收藏）+「我的行程」清單 + 最下面 Bot + 帳號 chip 左下。
 * primary nav 從底部浮動玻璃膠囊搬回 sidebar 頂部（桌機膠囊隱藏）。
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DesktopSidebar from '../../src/components/shell/DesktopSidebar';
import type { MyTrip } from '../../src/hooks/useMyTrips';

const TRIPS: MyTrip[] = [
  { tripId: 'kyoto-5', name: '京都五日行' },
  { tripId: 'okinawa-7', name: '沖繩七日遊' },
];

function renderSidebar(opts: {
  path?: string;
  user?: { name: string; email: string } | null | undefined;
  trips?: MyTrip[];
  activeTripId?: string | null;
} = {}) {
  const user = Object.prototype.hasOwnProperty.call(opts, 'user')
    ? opts.user
    : { name: 'Ray', email: 'ray@example.com' };
  return render(
    <MemoryRouter initialEntries={[opts.path ?? '/trips']}>
      <DesktopSidebar user={user} trips={opts.trips} activeTripId={opts.activeTripId} />
    </MemoryRouter>,
  );
}

describe('DesktopSidebar rev2 — 我的行程清單', () => {
  it('brand 顯示 Tripline.', () => {
    const { container } = renderSidebar({ trips: [] });
    expect(container.querySelector('.tp-sidebar-brand')?.textContent).toContain('Tripline');
  });

  it('section label「我的行程」', () => {
    const { getByText } = renderSidebar({ trips: [] });
    expect(getByText('我的行程')).not.toBeNull();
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

  it('primary nav 在 sidebar 頂部：行程/地圖/分帳/收藏，不含聊天與 Bot', () => {
    const { container } = renderSidebar({ trips: TRIPS });
    const nav = container.querySelector('[aria-label="主要導覽"]')!;
    expect(Array.from(nav.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual(['/trips', '/map', '/expense', '/favorites']);
    expect(container.querySelector('[data-testid="sidebar-nav-chat"]')).toBeNull();
  });

  it('Bot 在側欄最下面：位於我的行程清單之後、帳號卡之前', () => {
    const { getByTestId } = renderSidebar({ trips: TRIPS });
    const bot = getByTestId('sidebar-nav-bot') as HTMLAnchorElement;
    expect(bot.getAttribute('href')).toBe('/bot');
    expect(bot.textContent).toContain('Bot');
    const trips = getByTestId('sidebar-trips');
    const card = getByTestId('sidebar-account-card');
    expect(trips.compareDocumentPosition(bot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bot.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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

describe('DesktopSidebar rev2 — 帳號 chip（左下）', () => {
  it('user=undefined → auth loading skeleton', () => {
    const { getByTestId } = renderSidebar({ user: undefined, trips: [] });
    expect(getByTestId('sidebar-user-loading')).not.toBeNull();
  });

  it('user 已登入 → account card 顯示 name + 連 /account', () => {
    const { getByTestId } = renderSidebar({ user: { name: 'Ray', email: 'ray@example.com' }, trips: [] });
    const card = getByTestId('sidebar-account-card') as HTMLAnchorElement;
    expect(card.getAttribute('href')).toBe('/account');
    expect(card.textContent).toContain('Ray');
  });

  it('user=null → 未登入 chip', () => {
    const { getByTestId } = renderSidebar({ user: null, trips: [] });
    expect(getByTestId('sidebar-user-chip').textContent).toContain('未登入');
  });

  it('name > 10 CJK chars → slice(0,10)+…（CJK-safe）', () => {
    const { getByTestId } = renderSidebar({ user: { name: '一二三四五六七八九十十一', email: 'x@y.z' }, trips: [] });
    const card = getByTestId('sidebar-account-card');
    expect(card.textContent).toContain('一二三四五六七八九十…');
  });
});
