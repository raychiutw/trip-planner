/**
 * #1831：在某個依行程的 tab 換行程後，點其他依行程的 tab 要停在新行程，不是回到該 tab 記住的舊行程。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_TRIPS_LIST } = require('./api-mocks');

const TRIP_A = MOCK_TRIPS_LIST[0].tripId;
const TRIP_B = MOCK_TRIPS_LIST[1].tripId;

const VIEWPORTS = [
  { name: '桌機側欄', viewport: { width: 1280, height: 800 }, tab: (key) => `sidebar-nav-${key}`, switcher: 'trip-hero' },
  { name: '手機底部 tab', viewport: { width: 390, height: 844 }, tab: (key) => `global-bottom-nav-${key}`, switcher: 'trips' },
];

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
  await page.route(/maps\.googleapis\.com/, (r) => r.abort());
  await page.route('**/api/route**', (r) => r.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ polyline: [], duration: null, distance: 0, approx: true }),
  }));
});

for (const { name, viewport, tab, switcher } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport });

    test('在行程 tab 換行程後，地圖 tab 與行程 tab 都停在新行程', async ({ page }) => {
      await page.goto(`/trips?selected=${TRIP_A}`);
      await page.waitForLoadState('networkidle');

      await page.getByTestId(tab('map')).click();
      await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_A}/map`));
      await page.getByTestId(tab('trips')).click();
      await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP_A}`));

      await page.getByTestId(`${switcher}-trip-title`).click();
      await page.getByTestId(`${switcher}-trip-pick-${TRIP_B}`).click();
      await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP_B}`));

      await page.getByTestId(tab('map')).click();
      await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_B}/map`));
      await page.getByTestId(tab('trips')).click();
      await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP_B}`));
    });

    test('在地圖 tab 換行程後，行程 tab 與地圖 tab 都停在新行程', async ({ page }) => {
      await page.goto(`/trips?selected=${TRIP_A}`);
      await page.waitForLoadState('networkidle');

      await page.getByTestId(tab('map')).click();
      await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_A}/map`));

      await page.getByTestId('map-trip-title').click();
      await page.getByTestId(`map-trip-pick-${TRIP_B}`).click();
      await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_B}/map`));

      await page.getByTestId(tab('trips')).click();
      await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP_B}`));
      await page.getByTestId(tab('map')).click();
      await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_B}/map`));
    });
  });
}
