// @ts-check
/**
 * #1845 離線時的筆記：讀取快取＋離線新增排入佇列，連線後依序送出並換成伺服器 id。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP_ID = 'okinawa-trip-2026-Ray';
const LODGING_DEFAULTS = { address: '', checkInAt: '', checkOutAt: '', bookingNo: '', phone: '', note: '', dayId: null };

test('離線新增住宿：畫面先顯示、離開再回來仍在，連線後送出並換成伺服器 id', async ({ page, context }) => {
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
      const row = { id: 501, sortOrder: 1, name: body.name, version: 0, ...LODGING_DEFAULTS };
      notes.lodgings.push(row);
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(row) });
    }
    return route.fallback();
  });

  const spaNavigate = (path) => page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await page.goto('/account');
  await expect(page.getByTestId('account-page')).toBeVisible({ timeout: 10000 });
  await spaNavigate(`/trip/${TRIP_ID}/notes/lodgings`);
  await expect(page.getByTestId('note-row-1')).toBeVisible({ timeout: 10000 });

  offline = true;
  await context.setOffline(true);

  await page.getByTestId('note-add-row').click();
  await page.getByTestId('note-field-name').fill('離線民宿');
  await page.getByTestId('note-submit').click();
  await expect(page.getByTestId('note-sheet')).toHaveCount(0);
  await expect(page.getByTestId('note-list')).toContainText('離線民宿');
  await expect(page.getByTestId('offline-pending-count')).toHaveText('1 筆尚未送出');
  expect(writes).toEqual([]);

  await spaNavigate('/account');
  await expect(page.getByTestId('account-page')).toBeVisible();
  await expect(page.getByTestId('note-list')).toHaveCount(0);
  await spaNavigate(`/trip/${TRIP_ID}/notes/lodgings`);
  await expect(page.getByTestId('note-row-1')).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId('note-list')).toContainText('離線民宿');

  offline = false;
  await context.setOffline(false);

  await expect(page.getByTestId('note-row-501')).toContainText('離線民宿', { timeout: 10000 });
  expect(writes).toEqual([
    { method: 'POST', path: `/api/trips/${TRIP_ID}/notes/lodgings`, body: { name: '離線民宿' } },
  ]);
});
