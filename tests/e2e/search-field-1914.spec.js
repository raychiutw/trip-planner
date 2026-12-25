// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { SCENES, openScene } = require('./hig-scene-fixtures');
const { layoutWidth } = require('./_helpers/layout-width');
const { nothingHappensFor } = require('./_helpers/page-ready');

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '只在 chromium 專案跑');
  await setupApiMocks(page);
});

const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
const ALL = [
  ['trips-list', MOBILE, 'trips-list-search-input'],
  ['trips-list', DESKTOP, 'sidebar-trips-filter'],
  ['favorites-list', MOBILE, 'favorites-search-input'],
  ['explore', MOBILE, 'explore-search-input'],
  ['trip-switcher-search', MOBILE, 'map-trip-search'],
  ['trip-add-stop', MOBILE, 'add-stop-search-input'],
  ['trip-stop-change-poi', MOBILE, 'change-poi-search-input'],
];

for (const [scene, vp, id] of ALL) {
  test(`${scene} ${vp.width}：44 高灰底膠囊，清除鈕與 ✕ 的出現時機`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openScene(page, SCENES.find((s) => s.name === scene));
    const input = page.getByTestId(id);
    const field = page.getByRole('search').filter({ has: input });
    const pill = input.locator('xpath=..');
    const clear = field.getByRole('button', { name: '清除文字' });
    const end = field.getByRole('button', { name: '結束搜尋' });
    await input.fill('');
    await input.blur();
    await expect(clear).toHaveCount(0);
    await expect(end).toHaveCount(0);
    const look = await pill.evaluate((el) => {
      const probe = document.createElement('i');
      probe.style.background = 'var(--color-tertiary)';
      document.body.append(probe);
      const gray = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const s = getComputedStyle(el);
      return { height: el.getBoundingClientRect().height, gray: s.backgroundColor === gray, border: s.borderTopWidth, pill: parseFloat(s.borderTopLeftRadius) >= 22, input: getComputedStyle(el.querySelector('input')).backgroundColor };
    });
    expect(look).toEqual({ height: 44, gray: true, border: '0px', pill: true, input: 'rgba(0, 0, 0, 0)' });
    await input.click();
    await expect(clear).toHaveCount(0);
    const [p, x] = [await pill.boundingBox(), await end.boundingBox()];
    expect([Math.round(x.width), Math.round(x.height)]).toEqual([44, 44]);
    expect(x.x).toBeGreaterThanOrEqual(p.x + p.width);
    expect(x.x + x.width).toBeLessThanOrEqual(await layoutWidth(page));
    await input.fill('a');
    const c = await clear.boundingBox();
    expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(44);
    await clear.click();
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await input.fill('a');
    await end.click();
    await expect(input).toHaveValue('');
    await expect(input).not.toBeFocused();
    await expect(end).toHaveCount(0);
  });
}

test('手機行程清單：搜尋欄常駐在分類上方，邊打邊篩', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/trips');
  const input = page.getByTestId('trips-list-search-input');
  await expect(input).toBeVisible();
  const y = async (l) => (await l.boundingBox()).y;
  expect(await y(input)).toBeLessThan(await y(page.getByTestId('trips-list-tab-all')));
  await input.fill('釜山');
  await expect(page.getByTestId('trips-list-card-okinawa-trip-2026-Ray')).toHaveCount(0);
  await expect(page.getByTestId('trips-list-card-busan-trip-2026-Demo')).toBeVisible();
});

test('旋轉或縮放跨過 720：文字從清單上方帶到側欄', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/trips');
  await page.getByTestId('trips-list-search-input').fill('釜山');
  await page.setViewportSize(DESKTOP);
  await expect(page.getByTestId('sidebar-trips-filter')).toHaveValue('釜山');
  await expect(page.getByTestId('trips-list-search-input')).toHaveCount(0);
});

test('桌機：側欄搜尋一起篩清單，清單上方寫出條件，按了就清除', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('/trips');
  await page.getByTestId('sidebar-trips-filter').fill('釜山');
  await expect(page.getByTestId('trips-list-card-okinawa-trip-2026-Ray')).toHaveCount(0);
  await page.getByRole('button', { name: /搜尋「釜山」.*清除/ }).click();
  await expect(page.getByTestId('sidebar-trips-filter')).toHaveValue('');
  await expect(page.getByTestId('trips-list-card-okinawa-trip-2026-Ray')).toBeVisible();
});

test('探索：Enter 才送出，沒有搜尋按鈕', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/api/poi-search')) asked.push(new URL(r.url()).searchParams.get('q')); });
  await page.goto('/explore');
  await expect(page.getByTestId('explore-results')).toBeVisible();
  const input = page.getByTestId('explore-search-input');
  await input.fill('水族館');
  await nothingHappensFor(page, 500);
  expect(asked).not.toContain('水族館');
  await expect(page.getByRole('button', { name: '搜尋', exact: true })).toHaveCount(0);
  await input.press('Enter');
  await expect.poll(() => asked).toContain('水族館');
});
