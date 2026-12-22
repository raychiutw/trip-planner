// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP = 'okinawa-trip-2026-Ray';
const OTHER = 'busan-trip-2026-Demo';
const TITLE = '2026 沖繩自駕五日遊';
const OTHER_TITLE = '2026 釜山三日遊';

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '只在 chromium 專案跑');
});

for (const [vpName, vp] of [['手機', { width: 390, height: 844 }], ['桌機', { width: 1280, height: 800 }]]) {
  test(`不用捲動就能從 hero 的行程名稱切換行程：${vpName}`, async ({ page }) => {
    await page.setViewportSize(vp);
    await setupApiMocks(page);
    await page.goto(`/trips?selected=${TRIP}`);
    const h1 = page.getByTestId('trip-hero').getByRole('heading', { level: 1, name: TITLE });
    const trigger = h1.getByRole('button', { name: TITLE });
    await expect(trigger).toBeInViewport();
    await expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    const box = await trigger.boundingBox();
    expect(box && box.height).toBeGreaterThanOrEqual(44);
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitemradio', { name: new RegExp(TITLE) })).toHaveAttribute('aria-checked', 'true');
    await menu.getByRole('menuitemradio', { name: new RegExp(OTHER_TITLE) }).click();
    await expect(page).toHaveURL(new RegExp(`selected=${OTHER}`));
    await expect(page.getByTestId('trip-hero').getByRole('heading', { level: 1, name: OTHER_TITLE })).toBeVisible();
  });
}

test('時間軸上方不再重複每日色卡的停留點數', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupApiMocks(page);
  await page.goto(`/trips?selected=${TRIP}`);
  await expect(page.getByTestId('day-card').first()).toContainText('個停留點');
  await expect(page.locator('.tp-rail').first()).toBeVisible();
  await expect(page.locator('.tp-rail').filter({ hasText: /個停留點/ })).toHaveCount(0);
});

test('hero 的長行程名稱換行完整顯示，切換箭頭留在 hero 內', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupApiMocks(page);
  await page.goto(`/trips?selected=${TRIP}`);
  const text = page.getByTestId('trip-hero-trip-title').locator('.tp-titlebar-trip-title-text');
  await expect(text).toBeVisible();
  const LONG = '2027圓夢之旅～滑雪藏王樹冰（超長行程名稱測試用，一定會超出標題框）';
  await text.evaluate((el, t) => { el.textContent = t; }, LONG);
  await expect(text).toHaveText(LONG);
  const m = await page.getByTestId('trip-hero').evaluate((hero) => {
    const t = /** @type {HTMLElement} */ (hero.querySelector('.tp-titlebar-trip-title-text'));
    const c = /** @type {Element} */ (hero.querySelector('.tp-titlebar-trip-title-chevron')).getBoundingClientRect();
    const h = hero.getBoundingClientRect();
    return { truncated: t.scrollWidth > t.clientWidth, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)), chevronInside: c.left >= h.left && c.right <= h.right + 0.5 };
  });
  expect(m.truncated).toBe(false);
  expect(m.lines).toBeGreaterThan(1);
  expect(m.chevronInside).toBe(true);
});
