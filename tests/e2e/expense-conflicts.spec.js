// @ts-check
/**
 * #1846：衝突待處理——存在 IndexedDB、重新整理後還在，逐筆選擇後按「完成」送出。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_TRIPS_LIST } = require('./api-mocks');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const BASE = { id: 'e1', title: '居酒屋續攤', amount: 12000, currency: 'JPY', payerId: 'm1', splitMethod: 'equal', splits: [{ memberId: 'm1' }, { memberId: 'm2' }, { memberId: 'm3' }], version: 3 };

const CONFLICTS = [
  {
    kind: 'stale', type: 'expense.patch', method: 'PATCH', path: `/api/trips/${TRIP}/expenses/e1`,
    body: { amount: 12500, title: '居酒屋', expectedVersion: 3 },
    base: BASE,
    theirs: { ...BASE, amount: 13200, splitMethod: 'exact', splits: [{ memberId: 'm1', value: 6600 }, { memberId: 'm2', value: 6600 }], version: 4 },
    fields: ['amount', 'currency', 'splitMethod', 'splits'],
  },
  {
    kind: 'rejected', type: 'expense.put', method: 'PUT', path: `/api/trips/${TRIP}/expenses/e2`,
    body: { title: '藥妝店', amount: 38000, currency: 'KRW', payerId: 'm1', splitMethod: 'equal', splits: [{ memberId: 'm1' }] },
    base: null, theirs: null, fields: [], errorCode: 'DATA_VALIDATION', reason: 'CURRENCY_NOT_ALLOWED',
  },
];

async function seedConflicts(page) {
  await page.evaluate(async ({ conflicts }) => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('tripline-offline-conflicts', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('conflicts', { keyPath: 'id', autoIncrement: true }).createIndex('accountId', 'accountId');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction(['conflicts'], 'readwrite');
        for (const c of conflicts) tx.objectStore('conflicts').add({ ...c, accountId: 'user-ray', createdAt: new Date().toISOString() });
        tx.oncomplete = () => { req.result.close(); resolve(undefined); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, { conflicts: CONFLICTS });
}

test.describe('桌機', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('分帳頁顯示待處理筆數；衝突視窗疊在分帳上、重新整理後還在；選好按「完成」送出', async ({ page }) => {
    await setupApiMocks(page);
    const sent = [];
    await page.route(/\/api\/trips\/[^/]+\/expenses\/[^/?]+/, async (route) => {
      sent.push({ method: route.request().method(), body: route.request().postDataJSON() });
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...BASE, version: 5 }) });
    });

    await page.goto(`/trip/${TRIP}/expense`);
    await seedConflicts(page);
    await page.reload();
    await expect(page.getByTestId('expense-page')).toHaveAttribute('data-can-write', 'true');

    await page.getByTestId('expense-conflicts-entry').getByRole('button', { name: '檢視' }).click();
    await expect(page).toHaveURL(new RegExp(`/trip/${TRIP}/expense/conflicts$`));
    await expect(page).toHaveTitle(/^同步衝突/);
    await expect(page.getByTestId('expense-conflict')).toHaveCount(2);
    await expect(page.getByTestId('expense-page')).toBeAttached();

    await page.reload();
    await expect(page.getByRole('dialog', { name: '同步衝突' })).toBeVisible();
    const [stale, rejected] = [page.getByTestId('expense-conflict').nth(0), page.getByTestId('expense-conflict').nth(1)];
    await expect(stale.getByText('居酒屋 · 金額與分攤（一起選）')).toBeVisible();
    await expect(stale.getByRole('radio', { name: /^你的.*12,500/ })).toBeVisible();
    await expect(rejected.getByText(/幣別「KRW」已不在/)).toBeVisible();

    await stale.getByRole('radio', { name: /^你的/ }).check();
    await rejected.getByRole('checkbox', { name: '捨棄這筆' }).check();
    await page.getByRole('button', { name: '完成' }).click();

    await expect(page).toHaveURL(new RegExp(`/trip/${TRIP}/expense$`));
    await expect(page.getByTestId('expense-conflicts-entry')).toHaveCount(0);
    expect(sent).toEqual([{ method: 'PATCH', body: { amount: 12500, splitMethod: 'equal', splits: BASE.splits, title: '居酒屋', expectedVersion: 4 } }]);
  });
});
