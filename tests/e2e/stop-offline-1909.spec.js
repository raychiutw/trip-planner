// @ts-check
const { test, expect } = require('@playwright/test');
const { setupApiMocks, MOCK_TRIPS_LIST, MOCK_DAY1_OKINAWA } = require('./api-mocks');
const { openPage } = require('./_helpers/page-ready');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const TIMELINE = `/trips?selected=${TRIP}`;

/** @param {import('@playwright/test').Page} page */
async function openTimeline(page) {
  const server = { online: true, reject: false, version: 3, startTime: '09:00', endTime: '10:30', description: '原本的說明' };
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
      if (server.reject) return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 'DATA_VALIDATION' } }) });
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
const scrollTimeline = (page, top) => page.locator('.app-shell-main').evaluate((el, y) => { el.scrollTop = y; }, top);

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
  await scrollTimeline(page, 0);
  await reconnect(page, server);

  const entry = page.getByTestId('expense-conflicts-entry');
  await expect(entry).toContainText('1 筆同步衝突', { timeout: 20000 });
  await expect(entry).toBeInViewport();
  await expect(page.getByTestId('timeline-rail-description-101')).toContainText('旅伴改的說明');
  await expect(page.getByText('離線時改的停留點有同步衝突')).toHaveCount(0);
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

test('往下捲、看不到橫幅時：跳通知，按「檢視」進入同步衝突', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  const { server } = await openTimeline(page);
  await saveOffline(page, server);
  Object.assign(server, { version: 5, description: '旅伴改的說明' });
  await scrollTimeline(page, 400);
  await expect.poll(() => page.locator('.app-shell-main').evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  await reconnect(page, server);

  const notice = page.getByRole('alert').filter({ hasText: '離線時改的停留點有同步衝突' });
  await expect(notice).toBeVisible({ timeout: 20000 });
  await notice.getByRole('button', { name: '檢視' }).click();
  await expect(page.getByTestId('expense-conflict')).toHaveCount(1);
});

test('離線連續改同一欄、旅伴也改了：只有一筆衝突，選「你的」存成最後的內容', async ({ page }) => {
  const { server } = await openTimeline(page);
  await saveOffline(page, server);
  await page.getByTestId('timeline-rail-menu-101').click();
  await page.getByTestId('timeline-rail-edit-101').click();
  const input = page.getByTestId('edit-entry-description-input');
  await expect(input).toHaveValue('離線改的說明');
  await input.fill('最後的說明');
  await page.getByTestId('edit-entry-submit').click();
  await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
  Object.assign(server, { version: 5, description: '旅伴改的說明' });
  await reconnect(page, server);

  const entry = page.getByTestId('expense-conflicts-entry');
  await expect(entry).toContainText('1 筆同步衝突', { timeout: 20000 });
  await entry.getByRole('button', { name: '檢視' }).click();
  await expect(page.getByTestId('expense-conflict')).toHaveCount(1);
  await page.getByRole('radio', { name: '你的：最後的說明' }).check();
  await page.getByTestId('expense-conflicts-done').click();

  await expect.poll(() => server.description).toBe('最後的說明');
  const toggle = page.getByTestId('timeline-rail-toggle-101');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await expect(page.getByTestId('timeline-rail-description-101')).toContainText('最後的說明');
  await expect(entry).toHaveCount(0);
});

test('離線的修改被拒絕：按「修正…」帶入當時改的內容，存好後不再提示', async ({ page }) => {
  const { server } = await openTimeline(page);
  await saveOffline(page, server);
  server.reject = true;
  await reconnect(page, server);

  const entry = page.getByTestId('expense-conflicts-entry');
  await expect(entry).toBeVisible({ timeout: 20000 });
  server.reject = false;
  const fix = async () => {
    await entry.getByRole('button', { name: '檢視' }).click();
    await page.getByRole('button', { name: '修正…' }).click();
    await expect(page.getByTestId('edit-entry-description-input')).toHaveValue('離線改的說明');
  };
  await fix();
  await page.getByTestId('edit-entry-page-cancel').click();
  await page.getByTestId('edit-entry-page-discard').click();
  await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
  await expect(entry).toBeVisible();

  await fix();
  await page.getByTestId('edit-entry-submit').click();
  await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
  await expect(entry).toHaveCount(0);
  expect(server.description).toBe('離線改的說明');
});

test('被拒絕後旅伴也改了同一欄：按「修正…」先問，確認才存成我的', async ({ page }) => {
  const { server } = await openTimeline(page);
  await saveOffline(page, server);
  server.reject = true;
  await reconnect(page, server);
  const entry = page.getByTestId('expense-conflicts-entry');
  await expect(entry).toBeVisible({ timeout: 20000 });
  Object.assign(server, { reject: false, version: 6, description: '旅伴後來改的' });

  await entry.getByRole('button', { name: '檢視' }).click();
  await page.getByRole('button', { name: '修正…' }).click();
  await expect(page.getByTestId('edit-entry-description-input')).toHaveValue('離線改的說明');
  await expect(page.getByTestId('edit-entry-error')).toContainText('協作者也修改了說明');
  await page.getByTestId('edit-entry-submit').click();
  await page.getByRole('button', { name: '保留我的版本' }).click();
  await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
  await expect(entry).toHaveCount(0);
  expect(server.description).toBe('離線改的說明');
});

test('有衝突時直接改同一欄並存好：衝突提示消失', async ({ page }) => {
  const { server } = await openTimeline(page);
  await saveOffline(page, server);
  Object.assign(server, { version: 5, description: '旅伴改的說明' });
  await reconnect(page, server);
  const entry = page.getByTestId('expense-conflicts-entry');
  await expect(entry).toBeVisible({ timeout: 20000 });

  await page.getByTestId('timeline-rail-menu-101').click();
  await page.getByTestId('timeline-rail-edit-101').click();
  const input = page.getByTestId('edit-entry-description-input');
  await expect(input).toHaveValue('旅伴改的說明');
  await input.fill('兩人討論後的說明');
  await page.getByTestId('edit-entry-submit').click();
  await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
  await expect(entry).toHaveCount(0);
  expect(server.description).toBe('兩人討論後的說明');
});

test('離線在卡片上直接改時間、旅伴也改了：提示同步衝突，不蓋掉旅伴的時間', async ({ page }) => {
  const { server, writes } = await openTimeline(page);
  await page.getByTestId('edit-entry-description-input').press('Escape');
  await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
  server.online = false;
  await page.getByTestId('timeline-rail-time-chip-101').click();
  await page.getByRole('button', { name: /，開始時間$/ }).click();
  await page.locator('[data-h="08"]').click();
  await page.locator('[data-m="15"]').click();
  await page.getByRole('group', { name: '起訖時間' }).getByRole('button', { name: '完成' }).click();
  await expect(page.getByTestId('timeline-rail-time-chip-101')).toContainText('08:15');
  Object.assign(server, { version: 5, startTime: '07:00' });
  await reconnect(page, server);

  const entry = page.getByTestId('expense-conflicts-entry');
  await expect(entry).toContainText('1 筆同步衝突', { timeout: 20000 });
  expect(server.startTime).toBe('07:00');
  await entry.getByRole('button', { name: '檢視' }).click();
  await page.getByRole('radio', { name: /^你的：/ }).check();
  await page.getByTestId('expense-conflicts-done').click();
  await expect.poll(() => server.startTime).toBe('08:15');
  expect(writes.at(-1)).toEqual({ start_time: '08:15', expectedVersion: 5 });
});
