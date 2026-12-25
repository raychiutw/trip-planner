// @ts-check
/** 收藏的排序、清單、篩選與多選（#1921）：量實際畫面與導覽。 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { SCENES, setupSceneExtras } = require('./hig-scene-fixtures');

const PHONE = { width: 390, height: 844 };
const PAD = { width: 834, height: 1194 };
const DESKTOP = { width: 1440, height: 900 };

async function open(page, vp, scene = 'favorites-list') {
  await page.setViewportSize(vp);
  await setupApiMocks(page);
  await setupSceneExtras(page);
  await SCENES.find((s) => s.name === scene).stub(page);
  await page.goto('/favorites');
  await expect(page.locator('[data-testid^="favorites-card-"]').first()).toBeVisible();
}
const names = (page) => page.locator('.favorites-card .poi-name').allTextContents();

for (const [label, vp] of /** @type {const} */ ([['手機', PHONE], ['320', { width: 320, height: 640 }], ['iPad', PAD], ['桌機', DESKTOP]])) {
  test(`一列一筆，「…」對齊右側且不壓到文字：${label}`, async ({ page }) => {
    await open(page, vp);
    const rows = await page.locator('.favorites-card').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      const more = /** @type {Element} */ (el.querySelector('.favorites-row-more')).getBoundingClientRect();
      const text = /** @type {Element} */ (el.querySelector('.favorites-row-main')).getBoundingClientRect();
      return { left: r.left, top: r.top, bottom: r.bottom, right: r.right, more: [more.width, more.height], gap: more.left - text.right, inside: r.right - more.right };
    }));
    expect(rows).toHaveLength(5);
    rows.forEach((r, i) => {
      expect(r.left).toBe(rows[0].left);
      if (i > 0) expect(r.top).toBeGreaterThanOrEqual(rows[i - 1].bottom - 1);
      expect(r.more).toEqual([44, 44]);
      expect(r.gap).toBeGreaterThanOrEqual(0);
      expect(r.inside).toBeGreaterThanOrEqual(0);
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test('跨過 720：標籤與篩選視窗互換，條件與排序都留著', async ({ page }) => {
  await open(page, DESKTOP);
  await page.getByTestId('favorites-more-trigger').click();
  await page.getByRole('menuitemradio', { name: '最早加入' }).click();
  await page.getByRole('group', { name: '景點類型篩選' }).getByRole('button', { name: '景點' }).click();
  await expect(page.getByTestId('favorites-filter-titlebar')).toHaveCount(0);
  await page.setViewportSize(PHONE);
  await expect(page.getByRole('group', { name: '景點類型篩選' })).toHaveCount(0);
  await expect(page.getByTestId('favorites-filter-titlebar')).toHaveAccessibleName('篩選，已套用景點');
  expect(await names(page)).toEqual(['首里城', '淺草寺']);
});

test('篩選視窗：改過才問要不要捨棄', async ({ page }) => {
  await open(page, PHONE);
  const filter = page.getByTestId('favorites-filter-titlebar');
  const sheet = page.getByRole('dialog', { name: '篩選收藏' });
  await filter.click();
  await sheet.getByRole('button', { name: '取消' }).click();
  await expect(sheet).toHaveCount(0);
  await filter.click();
  await sheet.getByRole('button', { name: '餐廳' }).click();
  await sheet.getByRole('button', { name: '取消' }).click();
  await page.getByRole('button', { name: '捨棄變更' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('.favorites-card')).toHaveCount(5);
  await expect(page).toHaveURL(/\/favorites$/);
});

for (const [label, vp] of /** @type {const} */ ([['手機', PHONE], ['桌機', DESKTOP]])) {
  test(`多選：移除列固定在底部，整列都能勾，完成後焦點回到「…」：${label}`, async ({ page }) => {
    await open(page, vp);
    await page.getByTestId('favorites-more-trigger').click();
    await page.getByTestId('favorites-select-trigger').click();
    await expect(page.getByTestId('favorites-select-all')).toBeFocused();
    const bar = await page.getByTestId('favorites-toolbar').boundingBox();
    expect(vp.height - (bar.y + bar.height)).toBeGreaterThanOrEqual(12);
    expect(vp.height - (bar.y + bar.height)).toBeLessThanOrEqual(24);
    await expect(page.locator('.app-shell-bottom-nav')).toHaveCount(0);
    const row = await page.getByTestId('favorites-card-8003').boundingBox();
    await page.mouse.click(row.x + row.width - 10, row.y + row.height / 2);
    await expect(page.getByTestId('favorites-check-8003')).toBeChecked();
    await page.getByTestId('favorites-select-done').click();
    await expect(page.getByTestId('favorites-more-trigger')).toBeFocused();
    await expect(page.locator('.favorites-card')).toHaveCount(5);
  });
}

test('超過 200 筆：換頁回到清單頂端，最後一頁到得了', async ({ page }) => {
  await open(page, PHONE, 'favorites-pages');
  await expect(page.locator('.favorites-card')).toHaveCount(24);
  const shell = page.locator('.favorites-shell');
  await page.getByRole('button', { name: '下一頁' }).click();
  await expect(page.getByTestId('favorites-page-summary')).toContainText('25-48 / 241');
  expect(await shell.evaluate((el) => el.scrollTop)).toBe(0);
  for (let i = 0; i < 9; i++) await page.getByRole('button', { name: '下一頁' }).click();
  await expect(page.locator('.favorites-card')).toHaveCount(1);
  await expect(page.getByRole('button', { name: '下一頁' })).toBeDisabled();
});

test('探索的「‹ 收藏」：從側欄進去沒有，從收藏進去才有', async ({ page }) => {
  await open(page, DESKTOP);
  const back = page.getByRole('button', { name: '返回收藏' });
  await page.getByTestId('sidebar-nav-explore').click();
  await expect(page.getByRole('heading', { level: 1, name: '探索' })).toBeVisible();
  await expect(back).toHaveCount(0);
  await page.getByTestId('sidebar-nav-favorites').click();
  await expect(page).toHaveURL(/\/favorites$/);
  await page.getByTestId('favorites-explore-titlebar').click();
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/favorites$/);
});
