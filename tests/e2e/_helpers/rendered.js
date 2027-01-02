// @ts-check
const { expect } = require('@playwright/test');

/**
 * 頁面真的有內容，不是錯誤頁或空白頁；載入後與每次換主題後都要確認，否則掃描會空洞通過。
 * @param {import('@playwright/test').Page} page
 * @param {string} where 失敗訊息要指出的頁面與主題
 */
async function expectRendered(page, where) {
  await expect(page.locator('body'), `${where} 進了 error boundary`).not.toContainText(/哎呀，出了點狀況|Unexpected Application Error/);
  expect((await page.locator('body').innerText()).trim().length, `${where} 空白頁`).toBeGreaterThan(15);
}

module.exports = { expectRendered };
