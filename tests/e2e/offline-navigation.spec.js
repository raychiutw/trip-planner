import { test, expect } from '@playwright/test';

const DEEP_ROUTE = '/trip/offline-check-trip/map';

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await context.route((url) => url.origin !== origin, (route) => route.abort());
});

async function waitForServiceWorkerControl(page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });
}

test('有網路時深層路由照常由網路載入 app', async ({ page }, testInfo) => {
  const response = await page.goto(DEEP_ROUTE);
  expect(response?.status()).toBe(200);
  await expect(page.locator('#reactRoot > *').first()).toBeAttached();
  await expect(page.getByTestId('server-status-banner')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('online-deep-route.png'), fullPage: true });
});

test('沒有網路時重新整理深層路由也能載入 app，並顯示離線提示', async ({ page, context }, testInfo) => {
  await page.goto('/');
  await waitForServiceWorkerControl(page);

  await context.setOffline(true);
  await page.goto(DEEP_ROUTE);
  await expect(page.locator('#reactRoot > *').first()).toBeAttached();
  await expect(page.getByTestId('server-status-banner')).toBeVisible({ timeout: 10000 });

  const routeRan = page.waitForRequest((req) => new URL(req.url()).pathname === '/api/trips/offline-check-trip');
  await page.reload();
  await routeRan;
  await expect(page.locator('#reactRoot > *').first()).toBeAttached();
  expect(new URL(page.url()).pathname).toBe(DEEP_ROUTE);
  await page.screenshot({ path: testInfo.outputPath('offline-deep-route.png'), fullPage: true });
});
