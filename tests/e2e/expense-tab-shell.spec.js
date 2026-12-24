// @ts-check
/**
 * #1847：分帳 tab 外殼——依目前行程顯示、trip switcher 與側欄行程列留在分帳、沒有行程時引導建立。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks, stubNoTrips, stubViewerTrip, MOCK_TRIPS_LIST, MOCK_VIEWER_TRIP } = require('./api-mocks');

const TRIP_A = MOCK_TRIPS_LIST[0].tripId;
const TRIP_B = MOCK_TRIPS_LIST[1].tripId;

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test.describe('桌機側欄', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('分帳 tab 打開目前行程的分帳；行程 tab 不亮；側欄行程列導到該行程的分帳', async ({ page }) => {
    await page.goto(`/trips?selected=${TRIP_A}`);
    await page.getByTestId('sidebar-nav-expense').click();
    await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_A}/expense$`));
    await expect(page.getByTestId('expense-page')).toBeVisible();
    await expect(page.getByTestId('sidebar-nav-expense')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('sidebar-nav-trips')).not.toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('sidebar-nav-expense').locator('[data-icon="nav-split-fill"]')).toHaveCount(1);
    await expect(page).toHaveTitle(/^分帳 · /);

    await page.getByTestId(`sidebar-trip-${TRIP_B}`).click();
    await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_B}/expense$`));
    await expect(page.getByTestId('expense-page')).toHaveAttribute('data-trip-id', TRIP_B);
  });

  test('側欄主導覽是五個，分帳在地圖和收藏之間', async ({ page }) => {
    await page.goto('/favorites');
    await expect(page.getByTestId('sidebar-nav-bot')).toBeVisible();
    const keys = await page.locator('[data-testid^="sidebar-nav-"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
    expect(keys).toEqual(['sidebar-nav-trips', 'sidebar-nav-map', 'sidebar-nav-expense', 'sidebar-nav-favorites', 'sidebar-nav-explore', 'sidebar-nav-bot']);
  });
});

test.describe('手機底部 tab', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('五個 tab；trip switcher 換行程後留在分帳', async ({ page }) => {
    await page.goto(`/trips?selected=${TRIP_A}`);
    await expect(page.locator('a.tp-global-bottom-nav-btn')).toHaveText(['行程', '地圖', '分帳', '收藏', 'Bot']);
    await page.getByTestId('global-bottom-nav-expense').click();
    await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_A}/expense$`));
    await expect(page.getByTestId('global-bottom-nav-expense')).toHaveClass(/is-active/);
    await expect(page.getByTestId('global-bottom-nav-trips')).not.toHaveClass(/is-active/);

    await page.getByTestId('expense-trip-title').click();
    await page.getByTestId(`expense-trip-pick-${TRIP_B}`).click();
    await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_B}/expense$`));

    await page.getByTestId('global-bottom-nav-trips').click();
    await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP_B}`));
  });

  test('沒有任何行程時顯示建立行程的引導', async ({ page }) => {
    await stubNoTrips(page);
    await page.goto('/expense');
    await expect(page.getByTestId('expense-no-trips')).toBeVisible();
    await expect(page.getByTestId('expense-new-trip')).toBeVisible();
    await expect(page).toHaveURL(/\/expense$/);
  });
});

test.describe('共用的分帳 fixture', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('viewer 的行程也能打開分帳；幣別清單、空帳本與 viewer 不能寫都有 mock', async ({ page }) => {
    await stubViewerTrip(page);
    await page.goto(`/trip/${MOCK_VIEWER_TRIP.tripId}/expense`);
    await expect(page.getByTestId('expense-empty')).toBeVisible();
    await expect(page.getByTestId('sidebar-nav-expense')).toHaveAttribute('aria-current', 'page');

    const res = await page.evaluate(async (ids) => {
      const get = (u) => fetch(u).then((r) => r.json());
      return {
        currencies: await get('/api/currencies'),
        viewer: await get(`/api/trips/${ids.viewer}/ledger`),
        owner: await get(`/api/trips/${ids.owner}/ledger`),
        settings: await get(`/api/trips/${ids.owner}/expense-settings`),
      };
    }, { viewer: MOCK_VIEWER_TRIP.tripId, owner: TRIP_A });
    expect(res.currencies.items.find((c) => c.code === 'JPY')).toMatchObject({ decimals: 0, countries: ['JP'] });
    expect(res.viewer).toMatchObject({ canWrite: false, expenses: [], repayments: [] });
    expect(res.owner).toMatchObject({ canWrite: true, expenses: [] });
    expect(res.settings).toMatchObject({ homeCurrency: 'TWD', version: 0 });
  });
});
