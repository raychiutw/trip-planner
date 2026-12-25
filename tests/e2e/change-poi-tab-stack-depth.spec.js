// @ts-check
/**
 * #1162 · 換景點切換來源分頁後，返回仍要回到「管理地點」，不能整個關掉。
 *
 * 為什麼需要 e2e：depth 要來自管理地點的真 push，返回走的是真 history
 * （切分頁曾把 location.state 清成 null）。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP_ID = 'okinawa-trip-2026-Ray';
const ENTRY_ID = 101;

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
  // 面板頁不需要地圖，但 trip shell 會掛 sticky map；擋掉 Google 才與 CI 同條件
  // （本機 .env.local 有 key，localhost 非授權 referer 會讓地圖崩掉整個 shell）。
  await page.route(/maps\.googleapis\.com/, (r) => r.abort());
  await page.route('**/api/route**', (r) => r.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ polyline: [], duration: null, distance: 0, approx: true }),
  }));
});

for (const [name, width] of [['手機', 390], ['桌機', 1440]]) {
  test(`${name}：切換來源分頁後，取消仍退回管理地點`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', '寬度由本檔自行設定');
    await page.setViewportSize({ width: Number(width), height: 900 });
    await page.goto(`/trip/${TRIP_ID}/stop/${ENTRY_ID}/edit`);
    await page.getByTestId('edit-entry-manage-places').click();
    await page.getByTestId('edit-entry-change-poi').click();
    await expect(page.getByTestId('change-poi-step')).toBeVisible();
    await page.getByTestId('change-poi-tab-favorites').click();
    await expect(page.getByTestId('change-poi-favorite-search-input')).toBeVisible();
    await page.getByTestId('change-poi-tab-custom').click();
    await expect(page.getByTestId('add-stop-custom-name')).toBeVisible();
    await page.getByTestId('change-poi-step-back').click();
    await expect(page).toHaveURL(/\/places(#|$)/);
    await page.getByTestId('edit-entry-places-back').click();
    await expect(page).toHaveURL(/\/edit(#|$)/);
  });
}
