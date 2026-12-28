// @ts-check
const { test, expect } = require('@playwright/test');
const { setupApiMocks, MOCK_TRIPS_LIST } = require('./api-mocks');
const { openPage } = require('./_helpers/page-ready');

const [A, B] = MOCK_TRIPS_LIST.map((t) => t.tripId);
const DENIED = { status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'PERM_DENIED', message: '沒有權限' } }) };

/** @param {import('@playwright/test').Page} page */
const queueEdits = (page, ops) => page.evaluate(async (rows) => {
  await new Promise((resolve, reject) => {
    const req = indexedDB.open('tripline-offline-queue');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction(['ops'], 'readwrite');
      for (const row of rows) tx.objectStore('ops').add({ ...row, accountId: 'user-ray', createdAt: new Date().toISOString() });
      tx.oncomplete = () => { req.result.close(); resolve(undefined); };
      tx.onerror = () => reject(tx.error);
    };
  });
}, ops);

test('失去一趟行程的編輯權限：別趟照常送出，這一趟說明原因、留在清單', async ({ page }) => {
  await setupApiMocks(page);
  /** @type {string[]} */
  const sent = [];
  await page.route(/\/api\/trips\/[^/]+\/expenses\/[^/?]+/, (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname.includes(`/trips/${A}/`)) return r.fulfill(DENIED);
    sent.push(pathname);
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"version":1}' });
  });
  await openPage(page, `/trip/${B}/expense`);
  const put = (trip, id, title) => ({ type: 'expense.put', method: 'PUT', path: `/api/trips/${trip}/expenses/${id}`, body: { title, currency: 'TWD', amount: 100, payerId: 'm1', splitMethod: 'equal', splits: [{ memberId: 'm1' }] } });
  await queueEdits(page, [put(A, 'a1', '居酒屋'), put(A, 'a2', '計程車'), put(B, 'b1', '早餐')]);
  await page.reload();

  await expect.poll(() => sent).toEqual([`/api/trips/${B}/expenses/b1`]);
  const notice = page.getByText('離線時的變更沒有存進去：你沒有編輯這趟行程的權限。');
  await expect(notice).toHaveCount(1);
  await page.getByRole('button', { name: '檢視' }).click();
  await expect(page).toHaveURL(new RegExp(`/trip/${A}/expense/conflicts$`));
  const items = page.getByTestId('expense-conflict');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('居酒屋 · 沒有權限');
  await expect(items.first()).toContainText('你沒有編輯這趟行程的權限，這筆沒有存進去。');
});
