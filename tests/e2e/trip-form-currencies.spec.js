// @ts-check
/**
 * #1848：行程表單的幣別區塊——編輯頁讀寫分帳設定、409 回復、版面不溢出。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks, mockExpenseSettings, MOCK_TRIPS_LIST } = require('./api-mocks');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const SETTINGS_PATH = new RegExp(`/api/trips/${TRIP}/expense-settings$`);

async function stubSettings(page, { patchStatus = 200, patchBody } = {}) {
  let current = { ...mockExpenseSettings(TRIP), travelCurrencies: ['JPY', 'KRW'], version: 2, updatedAt: '2026-12-20T00:00:00Z' };
  const patches = [];
  await page.route(SETTINGS_PATH, async (route) => {
    const req = route.request();
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON();
      patches.push(body);
      if (patchStatus !== 200) return route.fulfill({ status: patchStatus, contentType: 'application/json', body: JSON.stringify(patchBody) });
      const { expectedVersion: _v, ...rest } = body;
      current = { ...current, ...rest, version: current.version + 1 };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(current) });
  });
  return patches;
}

const travelCodes = (page) => page.getByTestId('trip-currency-travel').locator('[data-testid^="trip-currency-travel-"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid').slice(-3)));

async function openCurrencies(page) {
  await page.goto(`/trip/${TRIP}/edit`);
  await page.getByTestId('edit-trip-currencies').click();
  return page.getByTestId('trip-currency-field');
}

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test.describe('桌機', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('把另一個幣別設為預設，帶 version 寫入並顯示新順序', async ({ page }) => {
    const patches = await stubSettings(page);
    const field = await openCurrencies(page);
    await field.getByRole('button', { name: '設為預設：韓元 KRW' }).click();
    await expect.poll(() => travelCodes(page)).toEqual(['KRW', 'JPY']);
    expect(patches).toEqual([{ expectedVersion: 2, travelCurrencies: ['KRW', 'JPY'] }]);
  });

  test('移除使用中的幣別被擋：顯示原因並回復清單', async ({ page }) => {
    await stubSettings(page, { patchStatus: 409, patchBody: { error: { code: 'EXPENSE_CURRENCY_IN_USE', currencies: ['KRW'], message: 'in use' } } });
    const field = await openCurrencies(page);
    await field.getByTestId('trip-currency-option-KRW').click();
    await expect(field.getByRole('alert')).toContainText('韓元 KRW 已有支出或還款使用，不能移除');
    await expect.poll(() => travelCodes(page)).toEqual(['JPY', 'KRW']);
  });
});

test.describe('手機', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('幣別列不造成水平捲動', async ({ page }) => {
    await stubSettings(page);
    const field = await openCurrencies(page);
    await expect(field.getByRole('button', { name: '設為預設：韓元 KRW' })).toBeVisible();
    const overflow = await field.evaluate((el) => {
      const sheet = el.closest('[role="dialog"]').querySelector('.is-step');
      return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, sheet.scrollWidth - sheet.clientWidth);
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
