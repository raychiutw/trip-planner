// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const CLAUDE_ID = 'https://claude.ai/oauth/mcp-client-metadata';

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test.describe('我的 Bot（#1798）', () => {
  test('Bot 分頁最上方是我的 Bot：權杖與 登入授權同一張、即將到期有標示，接入說明預設收合', async ({ page }) => {
    await page.goto('/bot');
    const list = page.getByTestId('my-bots');
    await expect(list.getByRole('heading', { name: '我的 Bot' })).toBeVisible();
    const family = page.getByTestId('my-bot-token-at-1');
    await expect(family).toContainText('家族群組 MuseBot');
    await expect(family).toContainText('存取權杖');
    await expect(family).toContainText('可查看');
    await expect(family).toContainText('全部行程');
    await expect(family).not.toContainText('即將到期');
    await expect(page.getByTestId('my-bot-token-at-2')).toContainText('即將到期');
    const claude = page.getByTestId(`my-bot-oauth-${CLAUDE_ID}`);
    await expect(claude).toContainText('登入授權');
    await expect(claude).toContainText('授權於');
    await expect(page.getByTestId('my-bots-connect')).toHaveAttribute('href', '/bot/connect');
    await expect(list.getByRole('button', { name: /撤銷/ })).toHaveCount(0);

    const toggle = page.getByTestId('bot-guide-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('access-token-guide-url')).toHaveCount(0);
    await toggle.click();
    await expect(page.getByTestId('access-token-guide-url')).toBeVisible();
  });

  test('點列進詳情頁；權杖有重新建立，撤銷先確認、確認後回清單且那一列消失', async ({ page }) => {
    await page.goto('/bot');
    await page.getByTestId('my-bot-token-at-1').click();
    await expect(page).toHaveURL(/\/bot\/token\/at-1$/);
    await expect(page.getByRole('heading', { level: 1, name: '家族群組 MuseBot' })).toBeVisible();
    await expect(page.getByTestId('my-bot-scopes')).toContainText('查看行程');
    await expect(page.getByTestId('my-bot-trips')).toContainText('全部行程');
    await expect(page.getByTestId('my-bot-recreate')).toHaveAttribute('href', '/bot/connect?from=at-1');
    await page.getByTestId('my-bot-revoke').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('「家族群組 MuseBot」會立即失去存取權，貼在 Bot 設定裡的這組存取權杖會失效，無法復原。');
    const revoked = page.waitForRequest((r) => r.method() === 'DELETE' && r.url().endsWith('/api/account/access-tokens/at-1'));
    await dialog.getByRole('button', { name: '撤銷' }).click();
    await revoked;
    await expect(page).toHaveURL(/\/bot$/);
    await expect(page.getByTestId('my-bot-token-at-2')).toBeVisible();
  });

  test('即將到期的權杖詳情頁提示重新建立', async ({ page }) => {
    await page.goto('/bot/token/at-2');
    await expect(page.getByTestId('my-bot-expiring')).toContainText('重新建立');
    await expect(page.getByTestId('my-bot-scopes')).toContainText('修改行程');
  });

  test('登入授權詳情只有撤銷；撤銷可用鍵盤操作、失敗可重試', async ({ page }) => {
    let deleteCount = 0;
    await page.route(/\/api\/account\/connected-apps\/calendar-exporter$/, async (route) => {
      deleteCount += 1;
      await route.fulfill({
        status: deleteCount === 1 ? 503 : 200,
        contentType: 'application/json',
        body: JSON.stringify(deleteCount === 1 ? { error: { code: 'SYS_INTERNAL' } } : { ok: true, revoked_client_id: 'calendar-exporter' }),
      });
    });
    await page.goto('/bot/oauth/calendar-exporter');
    await expect(page.getByRole('heading', { level: 1, name: 'Calendar Exporter' })).toBeVisible();
    await expect(page.getByTestId('my-bot-recreate')).toHaveCount(0);
    const revoke = page.getByTestId('my-bot-revoke');
    await revoke.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('「Calendar Exporter」會立即失去存取權');
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(revoke).toBeFocused();
    await page.keyboard.press('Enter');
    await dialog.getByRole('button', { name: '撤銷' }).click();
    await expect(dialog).toContainText('撤銷失敗，請重試。');
    await dialog.getByRole('button', { name: '撤銷' }).click();
    await expect(page).toHaveURL(/\/bot$/);
    await expect(page.getByTestId('my-bot-oauth-calendar-exporter')).toHaveCount(0);
    expect(deleteCount).toBe(2);
  });

  for (const old of ['/account/access-tokens', '/account/access-tokens/guide', '/account/connected-apps', '/settings/connected-apps']) {
    test(`舊網址 ${old} 導向 Bot 分頁`, async ({ page }) => {
      await page.goto(old);
      await expect(page).toHaveURL(/\/bot$/);
      await expect(page.getByTestId('my-bots')).toBeVisible();
    });
  }

  test('舊的建立網址導向接上新的 Bot', async ({ page }) => {
    await page.goto('/account/access-tokens/new');
    await expect(page).toHaveURL(/\/bot\/connect$/);
  });

  test('帳號設定沒有存取權杖、已連結的應用程式入口', async ({ page }) => {
    await page.goto('/account');
    await expect(page.getByTestId('account-row-developer')).toBeVisible();
    await expect(page.getByTestId('account-row-access-tokens')).toHaveCount(0);
    await expect(page.getByTestId('account-row-connected-apps')).toHaveCount(0);
  });
});
