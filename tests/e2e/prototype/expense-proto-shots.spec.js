// PROTOTYPE（#1828）：分帳 Web 原型截圖，不是測試。只在 throwaway 分支。
// 跑法：npx playwright test tests/e2e/prototype --project=chromium
import { test } from '@playwright/test';
const { setupApiMocks } = require('../api-mocks');
const OUT = process.env.PROTO_OUT || 'proto-shots';

const cases = [
  ['w375', 375, 740, '/expense?variant=A'],
  ['w320', 320, 640, '/expense?variant=A'],
  ['w375-op-expense', 375, 740, '/expense?variant=A&op=expense'],
  ['w375-conflict', 375, 740, '/expense?variant=A&op=conflict'],
  ['w800', 800, 900, '/expense?variant=A'],
  ['w800-op-expense', 800, 900, '/expense?variant=A&op=expense'],
  ['w1280-A', 1280, 820, '/expense?variant=A'],
  ['w1280-B', 1280, 820, '/expense?variant=B'],
  ['w1280-C', 1280, 820, '/expense?variant=C'],
  ['w1280-A-op-expense', 1280, 820, '/expense?variant=A&op=expense'],
  ['w1280-B-op-repay', 1280, 820, '/expense?variant=B&op=repay'],
  ['w1280-C-op-members', 1280, 820, '/expense?variant=C&op=members'],
  ['w1280-conflict', 1280, 820, '/expense?variant=A&op=conflict'],
];

for (const [name, w, h, url] of cases) {
  test(`shot ${name}`, async ({ page }) => {
    await setupApiMocks(page);
    await page.setViewportSize({ width: w, height: h });
    await page.goto(url + '&sw=0');
    await page.getByTestId('expense-proto').waitFor();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/${name}.png` });
  });
}
