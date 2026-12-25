// @ts-check
/**
 * #1926：iPad 與桌機同一個版面，只看可用寬度。
 * 1024 以上是側欄、主區、右欄；720 到 1023 收起側欄，留主區與右欄；720 以下是手機版面。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_TRIPS_LIST } = require('./api-mocks');
const { layoutWidth } = require('./_helpers/layout-width');
const { nothingHappensFor, settled } = require('./_helpers/page-ready');

const tripId = MOCK_TRIPS_LIST[0].tripId;
const otherId = MOCK_TRIPS_LIST[1].tripId;

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '寬度由本檔自行設定');
  await setupApiMocks(page);
  await page.route(/maps\.googleapis\.com/, (r) => r.abort());
});

/** @param {import('@playwright/test').Locator} loc */
const box = async (loc) => {
  const b = await loc.boundingBox();
  if (!b) throw new Error('量不到位置');
  return b;
};
/** @param {import('@playwright/test').Page} page */
const parts = (page) => ({
  sidebar: page.getByTestId('app-shell-sidebar'),
  main: page.getByTestId('app-shell-main'),
  sheet: page.getByTestId('app-shell-sheet'),
  open: page.getByTestId('sidebar-toggle-float'),
});
/** @param {import('@playwright/test').Page} page */
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [720, 834, 1023]) {
  test(`${width}：側欄收起、主區滿版，沒有頂部整排導覽與底部分頁`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/trips?selected=${tripId}`);
    const { sidebar, main, sheet, open } = parts(page);
    await expect(page.getByTestId('trip-hero-trip-title')).toBeVisible();
    await expect(sidebar).toBeHidden();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('navigation', { name: '主要導覽' })).toHaveCount(0);
    await expect(page.getByTestId('app-shell-bottom-nav')).toBeHidden();
    const m = await box(main);
    expect([m.x, m.y, m.width]).toEqual([0, 0, await layoutWidth(page)]);
    const back = await box(page.getByTestId('titlebar').getByRole('button', { name: '返回行程列表' }));
    const toggle = await box(open);
    expect([toggle.width, toggle.height]).toEqual([44, 44]);
    expect(back.x).toBeGreaterThanOrEqual(toggle.x + toggle.width);
    expect(Math.abs(toggle.y + 22 - (back.y + back.height / 2))).toBeLessThanOrEqual(1);
    await expect(page.getByTestId('titlebar-account')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });
}

test('834：側欄叫出來浮在主區上，焦點留在側欄，Esc 或點旁邊收起並回到按鈕', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1194 });
  await page.goto(`/trips?selected=${tripId}`);
  await expect(page.getByTestId('trip-hero-trip-title')).toBeVisible();
  const { sidebar, main, open } = parts(page);

  await page.keyboard.press('Tab');
  await expect(open).toBeFocused();
  await expect(open).toHaveAccessibleName('顯示側欄');
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', { name: '側欄' });
  await expect(dialog).toBeVisible();
  await expect.poll(async () => (await box(page.getByTestId('desktop-sidebar'))).x).toBe(12);
  expect((await box(main)).width).toBe(await layoutWidth(page));
  await expect(main).toHaveAttribute('inert', '');
  await expect(dialog.getByRole('link', { name: '行程', exact: true })).toHaveAttribute('aria-current', 'page');
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    expect(await sidebar.evaluate((el) => el.contains(document.activeElement)), `第 ${i + 1} 次 Tab 離開了側欄`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(sidebar).toBeHidden();
  await expect(open).toBeFocused();

  await open.click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(700, 600);
  await expect(sidebar).toBeHidden();
  await expect(open).toBeFocused();
});

test('834：從側欄切換行程與主分頁都到得了，到了就收起', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1194 });
  await page.goto(`/trips?selected=${tripId}`);
  const { sidebar, open } = parts(page);
  await open.click();
  await page.getByTestId(`sidebar-trip-${otherId}`).click();
  await expect(page).toHaveURL(new RegExp(`selected=${otherId}`));
  await expect(sidebar).toBeHidden();
  for (const [key, url] of [['map', /\/map$/], ['expense', /\/expense$/], ['favorites', /\/favorites$/], ['explore', /\/explore$/], ['bot', /\/bot$/], ['trips', /\/trips/]]) {
    await open.click();
    await page.getByTestId(`sidebar-nav-${key}`).click();
    await expect(page).toHaveURL(url);
    await expect(sidebar).toBeHidden();
  }
});

for (const width of [720, 834, 1023]) {
  test(`${width}：編輯停留點開在右欄，主區仍看得到時間軸`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/trip/${tripId}/stop/101/edit`);
    const { main, sheet } = parts(page);
    await expect(sheet.getByTestId('edit-entry-page')).toBeVisible();
    await expect(main.getByTestId('trip-hero-trip-title')).toBeVisible();
    const m = await box(main);
    const s = await box(sheet);
    expect(m.x).toBe(0);
    await expect(sheet.locator('[tabindex="-1"]').first()).toHaveCSS('outline-style', 'none');
    expect(Math.abs(m.width - s.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(s.x + s.width - await layoutWidth(page))).toBeLessThanOrEqual(1);
    expect(s.width).toBeGreaterThanOrEqual(359.5);
    expect(s.width).toBeLessThanOrEqual(420.5);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await sheet.getByTestId('edit-entry-submit').click();
    await expect(sheet).toBeHidden();
    expect((await box(main)).width).toBe(await layoutWidth(page));
  });
}

for (const width of [1024, 1194, 1440]) {
  test(`${width}：側欄、主區、右欄並排，側欄圓角浮起`, async ({ page }) => {
    await page.setViewportSize({ width, height: 834 });
    await page.goto(`/trips?selected=${tripId}`);
    const { sidebar, main, sheet, open } = parts(page);
    await expect(page.getByTestId('trip-hero-trip-title')).toBeVisible();
    await expect(open).toHaveCount(0);
    const card = await box(page.getByTestId('desktop-sidebar'));
    const m = await box(main);
    const s = await box(sheet);
    expect([card.x, card.y, card.height]).toEqual([12, 12, 810]);
    expect(card.x + card.width).toBeLessThanOrEqual(m.x);
    expect(m.x).toBe(230);
    expect(Math.abs(m.x + m.width - s.x)).toBeLessThanOrEqual(1);
    expect(s.width).toBeGreaterThanOrEqual(359.5);
    expect(s.width).toBeLessThanOrEqual(420.5);
    expect(Math.abs(s.x + s.width - await layoutWidth(page))).toBeLessThanOrEqual(1);
    const look = await page.getByTestId('desktop-sidebar').evaluate((el) => {
      const c = getComputedStyle(el);
      return { radius: c.borderRadius, border: c.borderRightWidth, shadow: c.boxShadow !== 'none' };
    });
    expect(look).toEqual({ radius: '24px', border: '0px', shadow: true });
    expect(await sidebar.getAttribute('role')).toBeNull();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });
}

test('目前行程和主導覽用同一個選中底色，沒有左側短條', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 });
  await page.goto(`/trips?selected=${tripId}`);
  const style = (/** @type {string} */ id) => page.getByTestId(id).evaluate((el) => {
    const c = getComputedStyle(el);
    return { bg: c.backgroundColor, color: c.color, weight: c.fontWeight, radius: c.borderRadius, height: el.getBoundingClientRect().height, bar: getComputedStyle(el, '::before').content };
  });
  await expect(page.getByTestId(`sidebar-trip-${tripId}`)).toHaveAttribute('aria-current', 'page');
  const trip = await style(`sidebar-trip-${tripId}`);
  expect(trip).toEqual(await style('sidebar-nav-trips'));
  expect(trip.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect([trip.weight, trip.height, trip.bar]).toEqual(['600', 44, 'none']);
});

test('旋轉與縮放：輸入到一半的內容、目前那天與捲動位置都還在', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 700 });
  await page.goto(`/trips?selected=${tripId}#day2`);
  await expect(page.getByTestId('dn-day-2')).toHaveAttribute('aria-current', 'true');
  await settled(page);
  const { main, sheet } = parts(page);
  await page.goto(`/trip/${tripId}/stop/101/edit`);
  await sheet.getByTestId('edit-entry-description-input').fill('改到一半的說明');
  await expect(main.getByTestId('trip-hero-trip-title')).toBeVisible();
  await settled(page);
  await main.evaluate((el) => { el.scrollTop = 420; });
  await settled(page);
  const top = await main.evaluate((el) => el.scrollTop);
  expect(top).toBeGreaterThan(200);
  const day = await main.locator('.tp-map-day-tab[aria-current]').getAttribute('data-testid');
  for (const [w, h] of [[1194, 834], [834, 700], [1440, 700], [834, 700]]) {
    await page.setViewportSize({ width: w, height: h });
    await expect(sheet.getByTestId('edit-entry-description-input')).toHaveValue('改到一半的說明');
  }
  await settled(page);
  expect(await main.locator('.tp-map-day-tab[aria-current]').getAttribute('data-testid')).toBe(day);
  expect(Math.abs((await main.evaluate((el) => el.scrollTop)) - top)).toBeLessThanOrEqual(60);
  await page.setViewportSize({ width: 700, height: 834 });
  await expect(page.getByTestId('edit-entry-description-input')).toHaveValue('改到一半的說明');
  await page.setViewportSize({ width: 834, height: 700 });
  await expect(sheet.getByTestId('edit-entry-description-input')).toHaveValue('改到一半的說明');
});

test('旋轉與縮放：編輯行程的視窗開著時，輸入到一半的名稱還在', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1000 });
  await page.goto(`/trip/${tripId}/edit`);
  const input = page.getByTestId('edit-trip-title-input');
  await input.fill('改到一半的名稱');
  for (const [w, h] of [[1194, 834], [700, 834], [834, 1194]]) {
    await page.setViewportSize({ width: w, height: h });
    await expect(input).toHaveValue('改到一半的名稱');
  }
});

test('跨過 720 時時間軸不重新載入，捲動位置還在', async ({ page }) => {
  let dayRequests = 0;
  page.on('request', (r) => { if (new RegExp(`/api/trips/${tripId}/days`).test(r.url())) dayRequests += 1; });
  await page.setViewportSize({ width: 700, height: 700 });
  await page.goto(`/trips?selected=${tripId}`);
  await expect(page.getByTestId('trip-hero-trip-title')).toBeVisible();
  await settled(page);
  const { main } = parts(page);
  await main.evaluate((el) => { el.scrollTop = 420; });
  await settled(page);
  const before = dayRequests;
  await page.setViewportSize({ width: 834, height: 700 });
  await nothingHappensFor(page, 500);
  await expect(page.getByTestId('trip-hero-trip-title')).toBeAttached();
  expect(Math.abs((await main.evaluate((el) => el.scrollTop)) - 420)).toBeLessThanOrEqual(80);
  expect(dayRequests).toBe(before);
});

test('719：手機版面，沒有側欄也沒有側欄鈕', async ({ page }) => {
  await page.setViewportSize({ width: 719, height: 800 });
  await page.goto('/trips');
  await expect(page.getByTestId('global-bottom-nav-trips')).toBeVisible();
  await expect(page.getByTestId('desktop-sidebar')).toBeHidden();
  await expect(parts(page).open).toBeHidden();
});
