/**
 * DesktopSidebarConnected unit test — V2-P1
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DesktopSidebarConnected from '../../src/components/shell/DesktopSidebarConnected';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const SAMPLE_USER = {
  id: 'uid-1',
  email: 'me@example.com',
  emailVerified: true,
  displayName: 'My Name',
  avatarUrl: null,
  createdAt: '2026-04-25',
};

beforeEach(() => {
  vi.restoreAllMocks();
  __clearMyTripsCache();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderConnected() {
  return render(
    <MemoryRouter>
      <DesktopSidebarConnected />
    </MemoryRouter>,
  );
}

describe('DesktopSidebarConnected', () => {
  it('載入中：側欄先出現，清單是載入狀態，不顯示未登入', () => {
    vi.spyOn(global, 'fetch').mockImplementation(() => new Promise(() => {}));
    const { container, getByRole } = renderConnected();
    expect(container.querySelector('[data-testid="desktop-sidebar"]')).toBeTruthy();
    expect(getByRole('status', { name: '載入行程中' })).toBeTruthy();
    expect(container.textContent).not.toContain('未登入');
  });

  it('登入後列出行程；帳號只在標題列，側欄不放姓名與信箱（#1926）', async () => {
    vi.spyOn(global, 'fetch').mockImplementation(async (url) => new Response(JSON.stringify(
      String(url).includes('/api/my-trips') ? [{ tripId: 'okinawa', name: '沖繩', title: '沖繩', role: 'owner' }] : SAMPLE_USER,
    ), { status: 200 }));
    const { container, findByTestId } = renderConnected();
    expect((await findByTestId('sidebar-trip-okinawa')).textContent).toBe('沖繩');
    expect(container.textContent).not.toContain('My Name');
    expect(container.textContent).not.toContain('me@example.com');
    expect(container.querySelector('[data-testid="sidebar-new-trip-btn"]')).toBeNull();
  });

  it.each([
    ['owner', ['分享', '共編', '健檢', '編輯行程', '行程筆記', '刪除行程']],
    ['member', ['分享', '共編', '健檢', '編輯行程', '行程筆記']],
    ['viewer', ['共編', '健檢', '行程筆記']],
  ])('行程列右鍵選單和行程卡長按相同：%s', async (role, labels) => {
    vi.spyOn(global, 'fetch').mockImplementation(async (url) => new Response(JSON.stringify(
      String(url).includes('/api/my-trips') ? [{ tripId: 'okinawa', name: '沖繩', title: '沖繩', role, ownerUserId: role === 'owner' ? 'uid-1' : 'other' }] : SAMPLE_USER,
    ), { status: 200 }));
    const { findByTestId, getByTestId } = renderConnected();
    fireEvent.contextMenu(await findByTestId('sidebar-trip-okinawa'));
    const items = [...getByTestId('trip-card-menu-okinawa').querySelectorAll('[role="menuitem"]')];
    expect(items.map((el) => el.textContent)).toEqual(labels);
  });
});
