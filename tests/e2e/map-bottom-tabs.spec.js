// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
  await page.route('**/api/route**', (route) => {
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ polyline: [], duration: null, distance: 0, approx: true }),
    });
  });
});

test.describe('MapPage bottom day tabs', () => {
  test('map viewport leaves a visible attribution area above cards and mobile navigation', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/trip/okinawa-trip-2026-Ray/map?day=all');
    await expect(page.locator('.tp-map-entry-card').first()).toBeVisible();
    await expect(page.locator('.tp-map-container')).toBeVisible();

    const measure = () => page.evaluate(() => {
      const map = document.querySelector('.tp-map-container').getBoundingClientRect();
      const cardRects = [...document.querySelectorAll('.map-page-cards > *')].map((el) => el.getBoundingClientRect());
      const cards = { top: Math.min(...cardRects.map((r) => r.top)), bottom: Math.max(...cardRects.map((r) => r.bottom)) };
      const navElement = document.querySelector('.tp-global-bottom-nav');
      const nav = navElement?.getClientRects().length ? navElement.getBoundingClientRect() : null;
      const fabs = document.querySelector('.tp-map-fabs')?.getBoundingClientRect();
      // Approximate the native Google footer's bottom 25px; its exact markup is API-owned.
      const attributionTop = map.bottom - 25;
      return { mapBottom: map.bottom, cardsTop: cards.top, cardsBottom: cards.bottom, navTop: nav?.top, fabsBottom: fabs?.bottom, attributionTop };
    });

    // 手機：景點卡疊在地圖上、抬高露出標示（#1895）；桌機：地圖停在景點卡上方。
    const expectAttributionClear = (p, width) => {
      if (width <= 760) expect(p.cardsBottom).toBeLessThanOrEqual(p.attributionTop);
      else expect(p.mapBottom).toBeLessThanOrEqual(p.cardsTop - 8);
    };

    for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(viewport);
      const positions = await measure();
      expectAttributionClear(positions, viewport.width);
      if (positions.navTop !== undefined) expect(positions.mapBottom).toBeLessThan(positions.navTop);
      if (positions.fabsBottom !== undefined) expect(positions.fabsBottom).toBeLessThan(positions.attributionTop);
    }

    // A taller Google POI accessory must not cover the footer either.
    await page.setViewportSize({ width: 320, height: 568 });
    await page.locator('.tp-map-entry-card').first().evaluate((card) => { card.style.height = '180px'; });
    const withTallCard = await measure();
    expectAttributionClear(withTallCard, 320);
  });

  test('switching a bottom day tab updates URL and resets cards to day-local index', async ({ page }) => {
    await page.goto('/trip/okinawa-trip-2026-Ray/map?day=all');

    // PR #459 #6: nav 改 role=navigation (drop tablist)，button 用 plain
     // type=button + aria-current 取代 role=tab + aria-selected。
    const tabs = page.getByRole('navigation', { name: '行程日期' });
    await expect(tabs).toBeVisible();
    await expect(tabs.getByRole('button', { name: /全部/ })).toHaveAttribute('aria-current', 'true');

    await tabs.getByRole('button', { name: /Day 2\b/ }).click();

    await expect(page).toHaveURL(/\/trip\/okinawa-trip-2026-Ray\/map\?day=2$/);
    await expect(tabs.getByRole('button', { name: /Day 2\b/ })).toHaveAttribute('aria-current', 'true');

    const firstCard = page.locator('.tp-map-entry-card').first();
    await expect(firstCard).toBeVisible();
    await expect(firstCard.locator('.tp-map-entry-card-num')).toHaveText('1');

    await firstCard.click();
    // #1168：選中狀態從 aria-pressed 改成 aria-current。本元件掛 role="listitem"（父容器是
    // role="list"），listitem 覆蓋了 <button> 的隱含 role，而 aria-pressed 只允許用在
    // button → axe 判 aria-allowed-attr critical。aria-current 是全域屬性、任何 role 合法。
    await expect(firstCard).toHaveAttribute('aria-current', 'true');
  });
});
