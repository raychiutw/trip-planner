// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_TRIPS_LIST } = require('./api-mocks');

const PROD_MCP = 'https://trip-planner-api-production.lean-lean.workers.dev/mcp';
const TRIP = MOCK_TRIPS_LIST[0].tripId;

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test.describe('接上新的 Bot（#1799）', () => {
  test('登入授權：網址可一鍵複製、通用步驟，完成回 Bot 分頁且不建立權杖', async ({ page, context, browserName }) => {
    const posts = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/access-tokens')) posts.push(r.url()); });
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/bot/connect');
    await page.getByTestId('connect-bot-mode-oauth').check();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('connect-bot-mcp-url')).toHaveText(PROD_MCP);
    await expect(page.getByTestId('connect-bot-oauth').getByRole('listitem')).toHaveCount(4);
    await expect(page.getByTestId('connect-bot-oauth')).toContainText('出現在「我的 Bot」');
    if (browserName === 'chromium') {
      await page.getByTestId('connect-bot-copy-mcp-url').click();
      await expect(page.getByTestId('connect-bot-copy-mcp-url')).toHaveText('已複製');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(PROD_MCP);
    }
    await page.getByTestId('connect-bot-finish').click();
    await expect(page).toHaveURL(/\/bot$/);
    expect(posts).toEqual([]);
  });

  test('存取權杖五步（群組 bot）：只勾查看、指定行程、群組警告；上一頁回到上一步；完成步驟只顯示一次權杖', async ({ page }) => {
    await page.goto('/bot/connect');
    await page.getByTestId('connect-bot-mode-token').check();
    await page.getByTestId('connect-bot-next').click();
    await page.getByTestId('connect-bot-audience-group').check();
    await expect(page.getByTestId('access-token-group-warning')).toBeVisible();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('connect-bot-progress')).toContainText('第 2 步，共 5 步 · 存取範圍');
    await expect(page.getByTestId('access-token-scope-trips:read')).toBeChecked();
    await expect(page.getByTestId('access-token-scope-trips:write')).not.toBeChecked();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('access-token-trips-selected')).toBeChecked();
    await page.goBack();
    await expect(page.getByTestId('connect-bot-progress')).toContainText('第 2 步');
    await expect(page).toHaveURL(/\/bot\/connect$/);
    await page.getByTestId('connect-bot-next').click();
    await page.getByTestId(`access-token-trip-${TRIP}`).check();
    await page.getByTestId('connect-bot-next').click();
    await page.getByTestId('access-token-name').fill('家族群組 MuseBot');
    await page.getByTestId('connect-bot-create').click();
    await expect(page.getByTestId('connect-bot-progress')).toContainText('第 5 步，共 5 步 · 完成');
    await expect(page.getByTestId('access-token-plaintext')).toHaveText(/^tripline_pat_/);
    await expect(page.getByTestId('access-token-config-header')).toHaveText(/^Authorization: Bearer tripline_pat_/);
    await expect(page.getByTestId('access-token-mcp-json-example')).toContainText('範例');
    await expect(page.getByTestId('access-token-mcp-json')).toContainText('Bearer tripline_pat_');
  });
});
