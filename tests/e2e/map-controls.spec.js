// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { SCENES, setupSceneExtras } = require('./hig-scene-fixtures');

const scene = SCENES.find((s) => s.name === 'trip-map-merged');

const rect = (/** @type {import('@playwright/test').Locator} */ l) => l.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
});

for (const [vpName, vp] of /** @type {const} */ ([['手機', { width: 390, height: 844 }], ['iPad', { width: 834, height: 1194 }], ['桌機', { width: 1440, height: 900 }]])) {
  test(`地圖樣式與定位是右上一顆直式膠囊，在日期列下方、景點卡上方：${vpName}`, async ({ page }) => {
    await page.setViewportSize(vp);
    await setupApiMocks(page);
    await setupSceneExtras(page);
    await scene.stub(page);
    await page.goto(scene.path);
    const pill = page.getByTestId('map-fabs');
    const style = pill.getByRole('button', { name: '地圖樣式，目前為路線圖' });
    const locate = pill.getByRole('button', { name: '定位目前位置' });
    const box = await rect(pill);
    const days = await rect(page.getByRole('navigation', { name: '行程日期' }));
    const account = await rect(page.getByTestId('titlebar-account'));
    const card = await rect(page.locator('.tp-map-entry-card').first());
    const map = await rect(page.locator('.tp-map-container'));
    expect(box.top - days.bottom).toBeGreaterThanOrEqual(8);
    expect(box.top - days.bottom).toBeLessThanOrEqual(20);
    expect(box.bottom).toBeLessThan(card.top);
    expect(Math.abs(box.right - account.right), '和帳號鈕對齊右緣').toBeLessThanOrEqual(1);
    expect(box.right).toBeLessThanOrEqual(map.right);
    const [top, bottom] = [await rect(style), await rect(locate)];
    for (const b of [top, bottom]) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
    expect(bottom.top).toBeGreaterThanOrEqual(top.bottom);
    expect(await pill.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThanOrEqual(box.width / 2 - 1);
    await style.click();
    const menu = page.getByRole('menu', { name: '地圖樣式' });
    await expect(menu.getByRole('menuitemradio', { checked: true })).toHaveText('路線圖');
    await menu.getByRole('menuitemradio', { name: '衛星' }).click();
    await expect(menu).toBeHidden();
    await expect(pill.getByRole('button', { name: '地圖樣式，目前為衛星' })).toBeFocused();
  });
}
