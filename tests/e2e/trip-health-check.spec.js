// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_TRIPS_LIST } = require('./api-mocks');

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
  await expect(page.getByTestId('ai-health-source')).toHaveText('由 MuseBot 產生於 2026/12/10');
  await expect(page.getByTestId('ai-health-start-btn')).toHaveCount(0);

  await page.getByRole('button', { name: '請你的 Bot 處理' }).click();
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
  await expect(page.getByRole('button', { name: '請你的 Bot 處理' })).toHaveCount(0);
});
