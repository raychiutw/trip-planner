// @ts-check
/**
 * #1845 完全離線冷啟動：重新整理後仍留在 App 內，行程筆記從本機讀取快取顯示。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP_ID = 'okinawa-trip-2026-Ray';
const NOTES = {
  flights: [],
  lodgings: [{ id: 1, sortOrder: 0, name: 'Naha Hotel', address: '', checkInAt: '', checkOutAt: '', bookingNo: '', phone: '', note: '', dayId: null, version: 0 }],
  reservations: [],
  pretripNotes: [],
  emergencyContacts: [],
};

test('離線重新整理筆記頁：不導去登入頁，從本機快取顯示筆記', async ({ page, context, baseURL }) => {
  let offline = false;
  const origin = new URL(baseURL ?? 'http://localhost').origin;
  await context.route((url) => url.origin !== origin, (route) => route.abort());
  await setupApiMocks({ route: (matcher, handler) => context.route(matcher, (route, request) => (offline ? route.abort('internetdisconnected') : handler(route, request))) });
  await context.route(new RegExp(`/api/trips/${TRIP_ID}/notes$`), (route) => (offline
    ? route.abort('internetdisconnected')
    : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTES) })));

  await page.goto(`/trip/${TRIP_ID}/notes`);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });
  await page.reload();
  await expect(page.getByTestId('trip-notes-tile-lodgings')).toHaveAccessibleName('住宿，1 筆', { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('tripline-offline-queue');
    req.onsuccess = () => {
      const get = req.result.transaction('meta').objectStore('meta').get('accountId');
      get.onsuccess = () => resolve(get.result ?? null);
    };
  }))).toBe('user-ray');
  await page.evaluate(() => Promise.all(['api-cache', 'api-cache-dev'].map((name) => caches.delete(name))));

  offline = true;
  await context.setOffline(true);
  await page.reload();

  await expect(page.getByTestId('server-status-banner')).toBeVisible({ timeout: 10000 });
  expect(new URL(page.url()).pathname).toBe(`/trip/${TRIP_ID}/notes`);
  await expect(page.getByTestId('trip-notes-tile-lodgings')).toHaveAccessibleName('住宿，1 筆', { timeout: 10000 });
  expect(new URL(page.url()).pathname).toBe(`/trip/${TRIP_ID}/notes`);
});
