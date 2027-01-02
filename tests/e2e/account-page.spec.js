// @ts-check
/**
 * Account hub page E2E — Section 2 (terracotta-account-hub-page)
 *
 * 驗外觀設定、舊通知網址與登出確認的取消。hero、統計與分組在 account-page.test.tsx；
 * 登出後導到 /login 在 account-page.test.tsx，撤銷憑證在 new-api-e2e.spec.js 的「登出」。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { nothingHappensFor } = require('./_helpers/page-ready');

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test.describe('AccountPage — Section 2', () => {
  test('外觀 row click → /account/appearance', async ({ page }) => {
    await page.goto('/account');
    await expect(page.getByTestId('account-row-appearance')).toContainText('跟隨系統');
    await page.getByTestId('account-row-appearance').click();
    await expect(page).toHaveURL(/\/account\/appearance$/);
    // AppearanceSettingsPage TitleBar
    await expect(page.getByRole('heading', { name: '外觀', exact: true })).toBeVisible();
  });

  test('手動淺色覆蓋系統深色變化，重載後仍維持偏好', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/account/appearance');
    const light = page.getByTestId('appearance-theme-light');
    await light.focus();
    await page.keyboard.press('Space');
    await expect(light).toBeFocused();
    await expect(light).toBeChecked();
    await page.emulateMedia({ colorScheme: 'dark' });
    await nothingHappensFor(page, 100);
    await expect(page.locator('body')).not.toHaveClass(/\bdark\b/);
    await page.reload();
    await expect(page.getByTestId('appearance-theme-light')).toBeChecked();
    await expect(page.locator('body')).not.toHaveClass(/\bdark\b/);
  });

  test('三種外觀選項說明系統跟隨與固定模式', async ({ page }) => {
    await page.goto('/account/appearance');
    const group = page.getByRole('group', { name: '深淺模式' });
    await expect(group.getByRole('radio', { name: '淺色' })).toBeVisible();
    await expect(group.getByRole('radio', { name: '跟隨系統' })).toBeVisible();
    await expect(group.getByRole('radio', { name: '深色' })).toBeVisible();
    await expect(page.getByText('跟隨系統會依裝置設定切換；淺色與深色會固定顯示。')).toBeVisible();
  });

  test('跟隨系統只在自動模式隨裝置深淺色變化', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/account/appearance');
    const auto = page.getByTestId('appearance-theme-auto');
    await auto.click();
    await expect(auto).toBeChecked();
    await expect(page.locator('body')).not.toHaveClass(/\bdark\b/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('body')).toHaveClass(/\bdark\b/);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('body')).not.toHaveClass(/\bdark\b/);

    const dark = page.getByTestId('appearance-theme-dark');
    await dark.click();
    await expect(dark).toBeChecked();
    await expect(page.locator('body')).toHaveClass(/\bdark\b/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.emulateMedia({ colorScheme: 'light' });
    await nothingHappensFor(page, 100);
    await expect(page.locator('body')).toHaveClass(/\bdark\b/);
  });

  test('帳號 sheet 的外觀選擇會立即套用並保留鍵盤焦點', async ({ page }) => {
    await page.goto('/trips');
    await page.getByTestId('titlebar-account').click();
    const sheet = page.getByRole('dialog', { name: '帳號' });
    await sheet.getByTestId('account-row-appearance').click();
    const dark = sheet.getByTestId('appearance-theme-dark');
    await dark.focus();
    await page.keyboard.press('Space');
    await expect(dark).toBeFocused();
    await expect(dark).toBeChecked();
    await expect(page.locator('body')).toHaveClass(/\bdark\b/);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('body')).toHaveClass(/\bdark\b/);
  });

  test('通知設定已移除：帳號頁沒有這一列，舊網址回到帳號頁', async ({ page }) => {
    for (const url of ['/account/notifications', '/settings/notifications']) {
      await page.goto(url);
      await expect(page).toHaveURL(/\/account$/);
      await expect(page.getByTestId('account-row-appearance')).toBeVisible();
      await expect(page.getByTestId('account-row-notifications')).toHaveCount(0);
    }
  });

  test('登出 modal 取消 → modal 關閉，URL 不變', async ({ page }) => {
    await page.goto('/account');
    await page.getByTestId('account-row-logout').click();
    await expect(page.getByTestId('confirm-modal-confirm')).toBeVisible();
    await page.getByRole('button', { name: '取消' }).click();
    await expect(page.getByTestId('confirm-modal-confirm')).not.toBeVisible();
    await expect(page).toHaveURL(/\/account$/);
  });

  test('標題列點帳號鈕 → 已在 /account', async ({ page }) => {
    await page.goto('/trips');
    await page.getByTestId('titlebar-account').click();
    await expect(page).toHaveURL(/\/account$/);
  });
});
