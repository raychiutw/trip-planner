// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_TRIPS_LIST } = require('./api-mocks');
const { openByActivation } = require('./open-by-activation');
const { nothingHappensFor, settled } = require('./_helpers/page-ready');

const TRIP_ID = 'okinawa-trip-2026-Ray';

const REPORT = {
  tripId: TRIP_ID,
  userId: 'u1',
  status: 'completed',
  requestId: null,
  findings: [{ severity: 'high', title: 'Day 3 行程過密', description: '8 個景點 110 km', actionTarget: { day: 3 } }],
  createdAt: '2026-12-10 04:00:00',
  completedAt: '2026-12-10 04:00:00',
  sourceBotName: 'MuseBot',
  generatedAt: '2026-12-10 04:00:00',
};

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
  await page.route(new RegExp(`/api/trips/${TRIP_ID}/health-check$`), (route) => {
    if (route.request().method() !== 'GET') return route.abort();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ report: REPORT }) });
  });
});

test('健檢頁顯示 Bot 寫入的報告，改由「請你的 Bot 處理」，不觸發健檢也不查 AI 授權', async ({ page }) => {
  const aiCalls = [];
  page.on('request', (req) => {
    if (/ai-authorization$/.test(req.url()) || (req.method() === 'POST' && /health-check$/.test(req.url()))) aiCalls.push(req.url());
  });
  await page.goto(`/trip/${TRIP_ID}/health`);
  await expect(page.getByTestId('ai-health-page')).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId('ai-health-results')).toContainText('Day 3 行程過密');
  await expect(page.getByTestId('ai-health-source')).toHaveText(/^MuseBot · 2026\/12\/10 \d\d:00 檢查$/);
  await expect(page.getByTestId('ai-health-start-btn')).toHaveCount(0);

  await expect(page.getByTestId('ask-bot-command')).toHaveText('幫我健檢『2026 沖繩自駕五日遊』');
  await expect(page.getByRole('link', { name: '還沒接 Bot？' })).toHaveAttribute('href', '/bot');
  expect(aiCalls).toEqual([]);
});

test('檢視成員沒有報告時只看到「尚未有健檢報告」，沒有請 Bot 的說明', async ({ page }) => {
  await page.route(/\/api\/my-trips$/, (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify(MOCK_TRIPS_LIST.map((t) => ({ ...t, role: 'viewer', ownerUserId: 'someone-else' }))),
  }));
  await page.route(new RegExp(`/api/trips/${TRIP_ID}/health-check$`), (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ report: null }) }));
  await page.goto(`/trip/${TRIP_ID}/health`);
  const empty = page.getByTestId('ai-health-empty');
  await expect(empty.getByRole('heading', { name: '尚未有健檢報告' })).toBeVisible({ timeout: 10000 });
  await expect(empty).not.toContainText('Bot');
  await expect(page.getByText('請你的 Bot 處理')).toHaveCount(0);
});

const poiHealth = (items) => ({
  version: 1,
  closed: items.filter((i) => i.status === 'closed').length,
  missing: items.filter((i) => i.status === 'missing').length,
  items,
});
const CLOSED_ON_DAY4 = { poi_id: 401, poi_name: '北谷・恩納景點', status: 'closed', reason: 'CLOSED_PERMANENTLY' };

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`檢視成員從健檢點景點，行程捲到那個停留點（${viewport.width}）`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route(/\/api\/my-trips$/, (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(MOCK_TRIPS_LIST.map((t) => ({ ...t, role: 'viewer', ownerUserId: 'someone-else' }))),
    }));
    await page.route(new RegExp(`/api/trips/${TRIP_ID}/health$`), (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(poiHealth([CLOSED_ON_DAY4])) }));
    await page.goto(`/trips?selected=${TRIP_ID}`);
    const stop = page.locator('[data-scroll-anchor="entry-401"]');
    await expect(stop).toBeAttached({ timeout: 10000 });
    await page.locator('.app-shell-main').evaluate((el) => { el.scrollTop = 40; });
    await settled(page);
    await expect(stop).not.toBeInViewport();

    await page.getByTestId('trips-embedded-menu-trigger').click();
    await page.getByTestId(`trip-embedded-menu-health-${TRIP_ID}`).click();
    await page.getByRole('link', { name: /北谷・恩納景點/ }).click();

    await expect(page).toHaveURL(/focus=401/);
    await expect(stop).toBeInViewport({ ratio: 0.99 });
    await nothingHappensFor(page, 1200);
    const reachable = await stop.locator('.tp-rail-name').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + 8, r.top + r.height / 2));
    });
    expect(reachable, '停留點被標題列或底部分頁列蓋住').toBe(true);
  });
}

const ALL_DAYS = [1, 2, 3].map((day) => ({ severity: 'medium', dimension: 'timing', title: `Day ${day} 太滿`, description: '', actionTarget: { day } }));
const stubReport = (page, findings) => page.route(new RegExp(`/api/trips/${TRIP_ID}/health-check$`), (route) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ report: { ...REPORT, findings } }) }));
const openHealth = async (page) => {
  await page.goto(`/trips?selected=${TRIP_ID}`);
  await expect(page.locator('#day3')).toBeAttached({ timeout: 10000 });
  await page.locator('.app-shell-main').evaluate((el) => { el.scrollTop = 40; });
  await settled(page);
  await page.getByTestId('trips-embedded-menu-trigger').click();
  await page.getByTestId(`trip-embedded-menu-health-${TRIP_ID}`).click();
  await expect(page).toHaveURL(/\/health$/);
};

test('機器慢、捲動晚 0.7 秒才開始時，「前往 Day 3」之後網址仍是 Day 3', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1194 }); // 這個高度捲到底時 Day 3 停在畫面中段，捲動偵測會認成 Day 2
  await page.addInitScript(() => {
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...args) {
      original.apply(this, args);
      if (this.id !== 'day3') return;
      const until = performance.now() + 700;
      while (performance.now() < until) { /* 卡住主執行緒 */ }
    };
  });
  await stubReport(page, ALL_DAYS);
  await openHealth(page);
  await page.getByRole('button', { name: /前往 Day 3/ }).click();
  await expect(page.locator('#day3')).toBeInViewport({ ratio: 0.99 });
  await settled(page);
  await nothingHappensFor(page, 300);
  await expect(page).toHaveURL(/#day3$/);

  await page.locator('.app-shell-main').evaluate((el) => { el.scrollTo({ top: 0, behavior: 'smooth' }); });
  await expect(page).toHaveURL(/#day1$/);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 834, height: 1194 }, { width: 1280, height: 800 }]) {
  test(`「前往 Day 3」捲到 Day 3，不回到上次的位置（${viewport.width}）`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await stubReport(page, ALL_DAYS);
    await openHealth(page);
    await page.getByRole('button', { name: /前往 Day 3/ }).click();
    await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP_ID}#day3$`));
    await expect(page.locator('#day3')).toBeInViewport({ ratio: 0.99 });
    await nothingHappensFor(page, 1200);
    await expect(page.locator('#day3')).toBeInViewport({ ratio: 0.99 });
    await expect(page).toHaveURL(/#day3$/);
  });

  test(`從健檢編輯停留點，完成後回到健檢並把焦點放回那一項（${viewport.width}）`, async ({ page, browserName }) => {
    await page.setViewportSize(viewport);
    await stubReport(page, [{ ...ALL_DAYS[0], actionTarget: { day: 1, entryId: 101 } }]);
    await openHealth(page);
    const finding = page.getByRole('button', { name: /前往停留點/ });
    await openByActivation(finding, page, browserName);
    await expect(page).toHaveURL(/\/stop\/101\/edit/);
    await page.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page).toHaveURL(/\/health$/);
    await expect(finding).toBeFocused();
    await page.getByRole('button', { name: '返回行程' }).click();
    await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP_ID}`));
  });
}
