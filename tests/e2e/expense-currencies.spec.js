// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_TRIPS_LIST, MOCK_LEDGER_MEMBERS } = require('./api-mocks');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const [ME, MEI] = MOCK_LEDGER_MEMBERS;

const expense = (id, currency, amount, payerId, title, date) => ({
  id, currency, amount, payerId, splitMethod: 'equal', splits: MOCK_LEDGER_MEMBERS.map((m) => ({ memberId: m.id })),
  title, date, category: null, note: null,
  createdBy: 'user-ray', updatedBy: 'user-ray', createdByBot: null, updatedByBot: null, version: 1,
  createdAt: `${date}T12:00:00Z`, updatedAt: `${date}T12:00:00Z`,
});

const expenses = [
  expense('9b1c2d3e-0000-4000-8000-0000000000a1', 'TWD', 3000, MEI.id, '一蘭拉麵', '2026-07-02'),
  expense('9b1c2d3e-0000-4000-8000-0000000000a2', 'TWD', 900, ME.id, '機場接送', '2026-07-01'),
];

const settingsPatches = (page) => {
  const bodies = [];
  page.on('requestfinished', (req) => {
    if (req.method() === 'PATCH' && /\/api\/trips\/[^/]+\/expense-settings$/.test(new URL(req.url()).pathname)) bodies.push(req.postDataJSON());
  });
  return bodies;
};

test.describe('手機', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('舊行程第一次打開分帳：帳本上方提示確認旅行幣別，確認後不再提示', async ({ page }) => {
    await setupApiMocks(page, { ledgers: { [TRIP]: { members: MOCK_LEDGER_MEMBERS.map((m) => ({ ...m, version: 1 })), expenses } } });
    const patches = settingsPatches(page);
    await page.goto(`/trip/${TRIP}/expense`);
    const prompt = page.getByTestId('expense-currency-confirm');
    await expect(prompt).toContainText('這趟行程還沒設定旅行幣別');
    await prompt.getByRole('button', { name: '確認幣別' }).click();
    await expect(prompt).toHaveCount(0);
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({ expectedVersion: 0, travelCurrencies: [] });
  });

  test('還沒確認幣別時，結算畫面的合併結算先導去確認幣別', async ({ page }) => {
    await setupApiMocks(page, { ledgers: { [TRIP]: { members: MOCK_LEDGER_MEMBERS.map((m) => ({ ...m, version: 1 })), expenses } } });
    const patches = settingsPatches(page);
    await page.goto(`/trip/${TRIP}/expense?op=settle`);
    await page.getByRole('radio', { name: '合併' }).click();
    await expect(page.getByRole('button', { name: '儲存匯率' })).toHaveCount(0);
    await page.getByTestId('settle-view').getByRole('button', { name: '確認幣別' }).click();
    await expect(page.getByTestId('expense-op-currencies')).toContainText('確認後才能設定結算幣別與匯率');
    expect(patches).toHaveLength(0);
  });
});

test.describe('桌機', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('從「⋯」打開幣別與匯率：右欄列出幣別，可以設定結算幣別與匯率', async ({ page }) => {
    await setupApiMocks(page, { ledgers: { [TRIP]: { settings: { travelCurrencies: ['JPY'], version: 1 }, members: MOCK_LEDGER_MEMBERS.map((m) => ({ ...m, version: 1 })), expenses } } });
    const patches = settingsPatches(page);
    await page.goto(`/trip/${TRIP}/expense`);
    await expect(page.getByTestId('expense-currency-confirm')).toHaveCount(0);
    await page.getByTestId('expense-more').click();
    await page.getByRole('menuitem', { name: '幣別與匯率' }).click();
    const pane = page.getByTestId('expense-op-currencies');
    await expect(pane.getByTestId('trip-currency-field')).toContainText('日圓 JPY');
    await expect(pane.getByRole('button', { name: '移除幣別：日圓 JPY' })).toHaveCount(0);
    await pane.getByRole('textbox', { name: '1 日圓 換多少新台幣' }).fill('0.21');
    await pane.getByRole('button', { name: '儲存匯率' }).click();
    await expect.poll(() => patches.length).toBe(1);
    expect(patches[0]).toEqual({ expectedVersion: 1, settlementCurrency: 'TWD', rates: { JPY: '0.21' } });
  });
});
