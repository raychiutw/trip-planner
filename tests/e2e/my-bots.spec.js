// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test.describe('我的 Bot', () => {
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

  test('登入授權詳情只有撤銷；撤銷可用鍵盤操作、失敗可重試', async ({ page }) => {
    let deleteCount = 0;
    await page.route(/\/api\/account\/connected-apps\/calendar-exporter$/, async (route) => {
      deleteCount += 1;
      if (deleteCount > 1) return route.fallback();
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SYS_INTERNAL' } }) });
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
    await expect(page.getByTestId('my-bot-token-at-2')).toBeVisible();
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
});
