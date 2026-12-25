// @ts-check
const { test, expect } = require('@playwright/test');
const { setupApiMocks, MOCK_TRIPS_LIST, MOCK_DAY1_OKINAWA } = require('./api-mocks');
const { openPage } = require('./_helpers/page-ready');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const TIMELINE = `/trips?selected=${TRIP}`;

/** @param {import('@playwright/test').Page} page */
async function openTimeline(page) {
  const server = { online: true, version: 3, startTime: '09:00', endTime: '10:30', description: '原本的說明' };
  /** @type {any[]} */
  const writes = [];
  await setupApiMocks(page);
  const { id, master, stopPois } = MOCK_DAY1_OKINAWA.timeline[0];
  const stop = () => ({ id, dayId: MOCK_DAY1_OKINAWA.id, master, stopPois, alternates: [], version: server.version, startTime: server.startTime, endTime: server.endTime, description: server.description });
  await page.route(/\/days\?all=1$/, async (r) => {
    if (!server.online) return r.abort('internetdisconnected');
    const day = { ...MOCK_DAY1_OKINAWA, timeline: [{ ...MOCK_DAY1_OKINAWA.timeline[0], ...stop() }, ...MOCK_DAY1_OKINAWA.timeline.slice(1)] };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([day]) });
  });
  await page.route(/\/days\/1$/, (r) => (server.online
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK_DAY1_OKINAWA, timeline: [{ ...MOCK_DAY1_OKINAWA.timeline[0], ...stop() }, ...MOCK_DAY1_OKINAWA.timeline.slice(1)] }) })
    : r.abort('internetdisconnected')));
  await page.route(/\/entries\/101$/, (r) => {
    if (!server.online) return r.abort('internetdisconnected');
    if (r.request().method() === 'PATCH') {
      const body = r.request().postDataJSON();
      writes.push(body);
      if (body.expectedVersion !== server.version) return r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'STALE_ENTRY' } }) });
      server.version += 1;
      if ('start_time' in body) server.startTime = body.start_time;
      if ('description' in body) server.description = body.description;
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(stop()) });
  });
  await openPage(page, TIMELINE);
  await page.getByTestId('timeline-rail-menu-101').click();
  await page.getByTestId('timeline-rail-edit-101').click();
  await expect(page.getByTestId('edit-entry-description-input')).toHaveValue('原本的說明');
  return { server, writes };
}

/** @param {import('@playwright/test').Page} page */
async function saveOffline(page, server) {
  server.online = false;
  await page.getByTestId('edit-entry-description-input').fill('離線改的說明');
  await page.getByTestId('edit-entry-submit').click();
  await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
  await page.getByTestId('timeline-rail-toggle-101').click();
}

/** @param {import('@playwright/test').Page} page */
const reconnect = async (page, server) => {
  server.online = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
};

test('離線按 ✓：排入待送、關閉視窗、時間軸顯示新的說明；連線後送出', async ({ page }) => {
  const { server, writes } = await openTimeline(page);
  await saveOffline(page, server);
  await expect(page.getByTestId('timeline-rail-description-101')).toContainText('離線改的說明');
  expect(writes).toEqual([]);

  await reconnect(page, server);
  await expect.poll(() => writes, { timeout: 20000 }).toEqual([{ description: '離線改的說明', expectedVersion: 3 }]);
  await expect(page.getByTestId('timeline-rail-description-101')).toContainText('離線改的說明');
  await expect(page.getByTestId('expense-conflicts-entry')).toHaveCount(0);
});

test('離線期間旅伴也改了說明：行程頁提示同步衝突，選「你的」才覆蓋', async ({ page }) => {
  const { server, writes } = await openTimeline(page);
  await saveOffline(page, server);
  Object.assign(server, { version: 5, startTime: '08:00', description: '旅伴改的說明' });
  await reconnect(page, server);

  const entry = page.getByTestId('expense-conflicts-entry');
  await expect(entry).toContainText('1 筆同步衝突', { timeout: 20000 });
  await expect(page.getByText('離線時改的停留點有同步衝突')).toBeVisible();
  await expect(page.getByTestId('timeline-rail-description-101')).toContainText('旅伴改的說明');
  await entry.getByRole('button', { name: '檢視' }).click();
  const conflict = page.getByRole('group', { name: '首里城 · 說明' });
  await expect(conflict.getByRole('radio', { name: '對方的：旅伴改的說明' })).toBeVisible();
  await conflict.getByRole('radio', { name: '你的：離線改的說明' }).check();
  await page.getByTestId('expense-conflicts-done').click();

  await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP}`));
  await expect(entry).toHaveCount(0);
  await expect(page.getByTestId('timeline-rail-description-101')).toContainText('離線改的說明');
  expect(writes.at(-1)).toEqual({ description: '離線改的說明', expectedVersion: 5 });
  expect(server.startTime).toBe('08:00');
});
