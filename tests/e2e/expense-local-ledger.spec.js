// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks, stubViewerTrip, MOCK_TRIPS_LIST, MOCK_VIEWER_TRIP } = require('./api-mocks');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const ledgerUrl = (tripId) => new RegExp(`/api/trips/${tripId}/ledger$`);

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test('從沒在線上打開過分帳的行程，離線時顯示需要先連線一次', async ({ page }) => {
  await page.route(ledgerUrl(TRIP), (route) => route.abort('internetdisconnected'));
  await page.goto(`/trip/${TRIP}/expense`);
  await expect(page.getByTestId('expense-needs-online')).toBeVisible();
  await expect(page.getByTestId('expense-needs-online')).toContainText('需要先連線一次');
});

test('線上打開過的分帳，之後離線重新整理仍顯示本機帳本', async ({ page }) => {
  await page.goto(`/trip/${TRIP}/expense`);
  await expect(page.getByTestId('expense-empty')).toBeVisible();
  await expect(page.getByTestId('expense-page')).toHaveAttribute('data-can-write', 'true');

  await page.route(ledgerUrl(TRIP), (route) => route.abort('internetdisconnected'));
  await page.reload();
  await expect(page.getByTestId('expense-empty')).toBeVisible();
  await expect(page.getByTestId('expense-needs-online')).toHaveCount(0);
  await expect(page.getByTestId('expense-page')).toHaveAttribute('data-can-write', 'true');
});

test('能不能寫取自帳本：viewer 不能寫', async ({ page }) => {
  await stubViewerTrip(page);
  await page.goto(`/trip/${MOCK_VIEWER_TRIP.tripId}/expense`);
  await expect(page.getByTestId('expense-empty')).toBeVisible();
  await expect(page.getByTestId('expense-page')).toHaveAttribute('data-can-write', 'false');
});

test('我的行程清單拿不到時，仍依帳本顯示分帳與能不能寫', async ({ page }) => {
  await page.route(/\/api\/my-trips$/, (route) => route.abort('internetdisconnected'));
  await page.goto(`/trip/${TRIP}/expense`);
  await expect(page.getByTestId('expense-empty')).toBeVisible();
  await expect(page.getByTestId('expense-page')).toHaveAttribute('data-can-write', 'true');
});

test('帳本回 403 時顯示只有成員能看', async ({ page }) => {
  await page.route(ledgerUrl(TRIP), (route) => route.fulfill({
    status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'PERM_DENIED', message: '沒有權限' } }),
  }));
  await page.goto(`/trip/${TRIP}/expense`);
  await expect(page.getByTestId('expense-not-member')).toBeVisible();
});
