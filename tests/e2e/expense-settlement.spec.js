// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks, stubViewerTrip, MOCK_TRIPS_LIST, MOCK_VIEWER_TRIP, MOCK_LEDGER_MEMBERS } = require('./api-mocks');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const [ME, MEI, XIONG] = MOCK_LEDGER_MEMBERS;

const expense = (id, currency, amount, payerId, title, date) => ({
  id, currency, amount, payerId, splitMethod: 'equal', splits: MOCK_LEDGER_MEMBERS.map((m) => ({ memberId: m.id })),
  title, date, category: null, note: null,
  createdBy: 'user-ray', updatedBy: 'user-ray', createdByBot: null, updatedByBot: null, version: 1,
  createdAt: `${date}T12:00:00Z`, updatedAt: `${date}T12:00:00Z`,
});

const seeded = {
  settings: { travelCurrencies: ['JPY'], version: 1 },
  members: MOCK_LEDGER_MEMBERS.map((m) => ({ ...m, version: 1 })),
  expenses: [
    expense('9b1c2d3e-0000-4000-8000-0000000000a1', 'JPY', 3000, MEI.id, '一蘭拉麵', '2026-07-02'),
    expense('9b1c2d3e-0000-4000-8000-0000000000a2', 'TWD', 900, ME.id, '機場接送', '2026-07-01'),
  ],
};

const repaymentPuts = (page) => {
  const bodies = [];
  page.on('requestfinished', (req) => {
    if (req.method() === 'PUT' && /\/api\/trips\/[^/]+\/repayments\/[^/]+$/.test(new URL(req.url()).pathname)) bodies.push(req.postDataJSON());
  });
  return bodies;
};

test.describe('手機', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('看分開結算，輸入匯率後看合併結算', async ({ page }) => {
    await setupApiMocks(page, { ledgers: { [TRIP]: seeded } });
    await page.goto(`/trip/${TRIP}/expense`);
    await page.getByTestId('expense-more').click();
    await page.getByRole('menuitem', { name: '結算' }).click();

    const view = page.getByTestId('settle-view');
    await expect(view.getByRole('radio', { name: '分開' })).toHaveAttribute('aria-checked', 'true');
    const jpy = view.getByTestId('settle-card-JPY');
    await expect(jpy.getByTestId(`settle-balance-${MEI.id}`)).toContainText('已付 ¥3,000');
    await expect(jpy.getByTestId('expense-transfer')).toHaveCount(2);
    await expect(view.getByTestId('settle-card-TWD').getByTestId('expense-transfer')).toHaveCount(2);

    await view.getByRole('radio', { name: '合併' }).click();
    await expect(view.getByRole('alert')).toContainText('還缺 日圓 JPY 的匯率');
    await view.getByRole('textbox', { name: '1 日圓 換多少新台幣' }).fill('0.2');
    await view.getByRole('button', { name: '儲存匯率' }).click();

    const combined = view.getByTestId('settle-card-combined');
    await expect(combined).toContainText('合併成 新台幣 TWD');
    await expect(view.getByRole('alert')).toHaveCount(0);
    const transfers = combined.getByTestId('expense-transfer');
    await expect(transfers).toHaveCount(2);
    await expect(transfers.first()).toContainText(`${XIONG.name} → ${ME.name}（你）`);
    await expect(transfers.first()).toContainText('NT$400');
  });

  test('從建議記一筆還款後，結算跟著更新', async ({ page }) => {
    const puts = repaymentPuts(page);
    await setupApiMocks(page, { ledgers: { [TRIP]: seeded } });
    await page.goto(`/trip/${TRIP}/expense`);

    const mine = page.getByRole('region', { name: '跟你有關的轉帳' });
    await mine.getByRole('button', { name: `記還款：${ME.name}（你）付給${MEI.name} ¥1,000` }).click();
    const sheet = page.getByRole('dialog', { name: '新增還款' });
    await expect(sheet.getByRole('textbox', { name: '金額' })).toHaveValue('1000');
    await sheet.getByRole('button', { name: '加入' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(mine.getByRole('button', { name: /付給小美 ¥1,000/ })).toHaveCount(0);
    await expect.poll(() => puts).toEqual([expect.objectContaining({ currency: 'JPY', amount: 1000, fromId: ME.id, toId: MEI.id })]);

    await page.getByTestId('expense-summary-settle').click();
    const jpy = page.getByTestId('settle-card-JPY');
    await expect(jpy.getByTestId('expense-transfer')).toHaveCount(1);
    await expect(jpy.getByTestId('expense-transfer')).toContainText(`${XIONG.name} → ${MEI.name}`);
    await expect(page.getByTestId('settle-repayment')).toContainText(`${ME.name}（你） → ${MEI.name}`);
  });

  test('離線記的還款，結算也算進去', async ({ page, context }) => {
    await setupApiMocks(page, { ledgers: { [TRIP]: seeded } });
    await page.goto(`/trip/${TRIP}/expense?op=settle`);
    await expect(page.getByTestId('settle-card-JPY').getByTestId('expense-transfer')).toHaveCount(2);

    const cutOff = (route) => route.abort('internetdisconnected');
    await page.route(/\/api\/trips\/[^/]+\/(repayments|ledger)/, cutOff);
    await context.setOffline(true);
    await page.getByTestId('settle-card-JPY').getByRole('button', { name: new RegExp(`^記還款：${XIONG.name}`) }).click();
    await page.getByRole('dialog', { name: '新增還款' }).getByRole('button', { name: '加入' }).click();

    await expect(page.getByTestId('settle-card-JPY').getByTestId('expense-transfer')).toHaveCount(1);
    await expect(page.getByTestId('settle-repayment')).toContainText('未同步');
  });

  test('viewer 看得到結算，沒有記還款', async ({ page }) => {
    await setupApiMocks(page, { ledgers: { [MOCK_VIEWER_TRIP.tripId]: seeded } });
    await stubViewerTrip(page);
    await page.goto(`/trip/${MOCK_VIEWER_TRIP.tripId}/expense?op=settle`);
    await expect(page.getByTestId('settle-card-JPY').getByTestId('expense-transfer')).toHaveCount(2);
    await expect(page.getByRole('button', { name: /^記還款/ })).toHaveCount(0);
    await page.getByRole('radio', { name: '合併' }).click();
    await expect(page.getByRole('textbox', { name: /換多少/ })).toHaveCount(0);
  });
});

test.describe('桌機', () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test('結算 hero 在中欄頂端；跟你有關的轉帳在帳本右側；結算開在右欄', async ({ page }) => {
    await setupApiMocks(page, { ledgers: { [TRIP]: seeded } });
    await page.goto(`/trip/${TRIP}/expense`);
    const hero = page.getByTestId('expense-hero');
    await expect(hero.getByRole('heading', { level: 2 })).toContainText('應收');
    const summary = page.getByTestId('expense-summary');
    await expect(summary.getByRole('region', { name: '跟你有關的轉帳' })).toBeVisible();
    const table = await page.locator('.tp-xp-ledger').boundingBox();
    const side = await summary.boundingBox();
    const top = await hero.boundingBox();
    expect(side.x).toBeGreaterThan(table.x + table.width - 1);
    expect(top.y + top.height).toBeLessThanOrEqual(table.y + 1);

    await page.getByTestId('expense-summary-settle').click();
    await expect(page.locator('.tp-xp-pane').getByTestId('settle-view')).toBeVisible();
  });
});
