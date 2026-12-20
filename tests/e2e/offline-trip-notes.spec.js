// @ts-check
/**
 * #1845 離線時的筆記：讀取快取＋離線新增、修改排入佇列，連線後依序送出並換成伺服器 id。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP_ID = 'okinawa-trip-2026-Ray';
const LODGING_DEFAULTS = { address: '', checkInAt: '', checkOutAt: '', bookingNo: '', phone: '', note: '', dayId: null };

test('離線新增並修改住宿：畫面先顯示、離開再回來仍在，連線後送出並換成伺服器 id', async ({ page, context }) => {
  let offline = false;
  const writes = [];
  const notes = {
    flights: [],
    lodgings: [{ id: 1, sortOrder: 0, name: 'Naha Hotel', version: 0, ...LODGING_DEFAULTS }],
    reservations: [],
    pretripNotes: [],
    emergencyContacts: [],
  };

  await setupApiMocks(page);
  await page.route(new RegExp(`/api/trips/${TRIP_ID}/notes(/.*)?$`), async (route) => {
    if (offline) return route.abort('internetdisconnected');
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'GET' && path.endsWith('/notes')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(notes) });
    }
    const body = req.postData() ? JSON.parse(req.postData() ?? '{}') : undefined;
    writes.push({ method: req.method(), path, body });
    if (req.method() === 'POST' && path.endsWith('/notes/lodgings')) {
      const row = { id: 501, sortOrder: 1, name: '', version: 0, ...LODGING_DEFAULTS };
      notes.lodgings.push(row);
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(row) });
    }
    const match = /\/notes\/lodgings\/(\d+)$/.exec(path);
    if (req.method() === 'PATCH' && match) {
      const row = notes.lodgings.find((r) => r.id === Number(match[1]));
      if (!row) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":"DATA_NOT_FOUND"}}' });
      Object.assign(row, { name: body.name ?? row.name, version: row.version + 1 });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(row) });
    }
    return route.fallback();
  });

  const spaNavigate = (path) => page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await page.goto('/account');
  await expect(page.getByTestId('account-page')).toBeVisible({ timeout: 10000 });
  await spaNavigate(`/trip/${TRIP_ID}/notes`);
  const lodgings = page.getByTestId('lodgings-section');
  await expect(page.getByTestId('trip-notes-section-lodgings')).toBeVisible({ timeout: 10000 });
  const head = page.getByTestId('trip-notes-section-head-lodgings');
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await expect(page.getByTestId('lodging-row-1')).toBeVisible();

  offline = true;
  await context.setOffline(true);

  await page.getByTestId('lodging-add-btn').click();
  const nameInput = lodgings.locator('[data-testid^="lodging-input-name--"]');
  await expect(nameInput).toBeVisible();
  await nameInput.fill('離線民宿');
  await nameInput.blur();
  await expect(page.getByTestId('offline-pending-count')).toHaveText('2 筆尚未送出');
  expect(writes).toEqual([]);

  await spaNavigate('/account');
  await expect(page.getByTestId('account-page')).toBeVisible();
  await expect(page.getByTestId('lodgings-section')).toHaveCount(0);
  await spaNavigate(`/trip/${TRIP_ID}/notes`);
  await expect(page.getByTestId('trip-notes-section-lodgings')).toBeVisible({ timeout: 10000 });
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await expect(page.getByTestId('lodging-row-1')).toBeVisible();
  await expect(lodgings).toContainText('離線民宿');

  offline = false;
  await context.setOffline(false);

  await expect.poll(() => writes.length, { timeout: 10000 }).toBe(2);
  expect(writes).toEqual([
    { method: 'POST', path: `/api/trips/${TRIP_ID}/notes/lodgings`, body: {} },
    { method: 'PATCH', path: `/api/trips/${TRIP_ID}/notes/lodgings/501`, body: { name: '離線民宿', expectedVersion: 0 } },
  ]);
  await expect(page.getByTestId('lodging-row-501')).toBeVisible();
  await expect(page.getByTestId('lodging-row-501')).toContainText('離線民宿');
});
