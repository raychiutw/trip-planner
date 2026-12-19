// PROTOTYPE（#1828）：分帳 Web 原型截圖，不是測試。只在 throwaway 分支。
// 跑法：npx playwright test tests/e2e/prototype --project=chromium
import { test } from '@playwright/test';
const { setupApiMocks } = require('../api-mocks');
const OUT = process.env.PROTO_OUT || 'proto-shots';

const cases = [
  ['w375', 375, 740, '/expense?x=1'],
  ['w320', 320, 640, '/expense?x=1'],
  ['w375-scroll', 375, 740, '/expense?x=1', 700],
  ['w375-op-expense', 375, 740, '/expense?op=expense'],
  ['w375-detail', 375, 740, '/expense?op=detail&sel=e3'],
  ['w375-conflict', 375, 740, '/expense?op=conflict'],
  ['w800', 800, 900, '/expense?x=1'],
  ['w1280', 1280, 820, '/expense?x=1'],
  ['w1280-detail', 1280, 820, '/expense?op=detail&sel=e3'],
  ['w1280-ctx', 1280, 820, '/expense?ctx=e4'],
  ['w1280-op-expense', 1280, 820, '/expense?op=expense'],
  ['w1280-op-repay', 1280, 820, '/expense?op=repay'],
  ['w1280-op-members', 1280, 820, '/expense?op=members'],
  ['w1280-op-edit', 1280, 820, '/expense?op=edit&sel=e3'],
  ['w1280-conflict', 1280, 820, '/expense?op=conflict'],
];

for (const [name, w, h, url, scroll] of cases) {
  test(`shot ${name}`, async ({ page }) => {
    await setupApiMocks(page);
    await page.setViewportSize({ width: w, height: h });
    await page.goto(url + '&sw=0');
    await page.getByTestId('expense-proto').waitFor();
    if (scroll) await page.mouse.wheel(0, scroll);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/${name}.png` });
  });
}
