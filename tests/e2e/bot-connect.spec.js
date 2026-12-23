// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const PROD_MCP = 'https://trip-planner-api-production.lean-lean.workers.dev/mcp';
const TECH_WORDS = /MCP|OAuth|header|mcp\.json|其他 API|群組 bot|誰會使用/;

const BOT_TEXT_TOKEN = `請幫我把 Tripline（旅遊行程規劃服務）加成 MCP 連線（Streamable HTTP）。

網址：${PROD_MCP}
驗證方式：每個請求帶 HTTP header「Authorization: Bearer <在設定畫面填入你的存取權杖>」

存取權杖請貼進 Bot 的連線設定欄位，不要直接貼進對話或提示詞。我不會在對話裡給你存取權杖。
請告訴我在你的設定裡，網址和存取權杖分別要填在哪個欄位；如果你不支援帶 header 的連線，也請直接告訴我。`;

const BOT_TEXT_LOGIN = `請幫我把 Tripline（旅遊行程規劃服務）加成 MCP 連線。

網址：${PROD_MCP}
連線時會要求登入 Tripline，由我在跳出的頁面登入並同意權限。
請告訴我在你的設定裡，這個網址要加在哪裡。`;

/** @param {import('@playwright/test').Page} page */
const mainText = async (page) => ((await page.getByTestId('connect-bot-page').innerText()) ?? '').replaceAll(PROD_MCP, '');

/** @param {import('@playwright/test').Locator} code */
const lineWidths = (code) => code.evaluate((el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  /** @type {Map<number, number>} */
  const lines = new Map();
  for (const r of range.getClientRects()) {
    const top = Math.round(r.top);
    lines.set(top, (lines.get(top) ?? 0) + r.width);
  }
  const text = el.textContent ?? '';
  const charWidth = range.getBoundingClientRect().width / Math.max(1, text.length);
  return { widths: [...lines.values()], charWidth };
});

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test.describe('接上新的 Bot', () => {
  test('用 Tripline 帳號登入：網址與「複製給你的 Bot 看」，完成回 Bot 分頁且不建立權杖', async ({ page, context, browserName }) => {
    const posts = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/access-tokens')) posts.push(r.url()); });
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/bot/connect');
    await expect(page.getByTestId('connect-bot-mode-oauth').locator('xpath=ancestor::label')).toContainText('用 Tripline 帳號登入');
    await expect(page.getByTestId('connect-bot-mode-token').locator('xpath=ancestor::label')).toContainText('用存取權杖');
    expect(await mainText(page)).not.toMatch(TECH_WORDS);
    await page.getByTestId('connect-bot-mode-oauth').check();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByRole('heading', { level: 1, name: '用 Tripline 帳號登入' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '把這個網址交給 Bot' })).toBeVisible();
    await expect(page.getByTestId('connect-bot-url')).toHaveText(PROD_MCP);
    expect(await mainText(page)).not.toMatch(TECH_WORDS);
    if (browserName === 'chromium') {
      await page.getByRole('button', { name: '複製網址' }).click();
      await expect(page.getByTestId('connect-bot-toast')).toHaveText('已複製網址');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(PROD_MCP);
      await page.getByRole('button', { name: '複製給你的 Bot 看' }).click();
      await expect(page.getByTestId('connect-bot-toast')).toHaveText('已複製給 Bot 的連線說明');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(BOT_TEXT_LOGIN);
    }
    await page.getByTestId('connect-bot-finish').click();
    await expect(page).toHaveURL(/\/bot$/);
    expect(posts).toEqual([]);
  });

  test('用存取權杖：預設只勾查看行程與全部行程；最後一步網址在前、權杖在後，複製給 Bot 的說明不含權杖', async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/bot/connect');
    await page.getByTestId('connect-bot-mode-token').check();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('connect-bot-progress')).toContainText('第 1 步，共 4 步 · 存取範圍');
    await expect(page.getByTestId('access-token-scope-trips:read')).toBeChecked();
    await expect(page.getByTestId('access-token-scope-trips:write')).not.toBeChecked();
    expect(await mainText(page)).not.toMatch(TECH_WORDS);
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('access-token-trips-all')).toBeChecked();
    await page.goBack();
    await expect(page.getByTestId('connect-bot-progress')).toContainText('第 1 步');
    await expect(page).toHaveURL(/\/bot\/connect$/);
    await page.getByTestId('connect-bot-next').click();
    await page.getByTestId('connect-bot-next').click();
    await page.getByTestId('access-token-name').fill('旅行小幫手');
    await page.getByTestId('connect-bot-create').click();

    const done = page.getByTestId('connect-bot-done');
    await expect(page.getByRole('heading', { level: 1, name: '存取權杖已建立' })).toBeVisible();
    await expect(done.getByRole('heading', { name: '把網址和存取權杖交給 Bot' })).toBeVisible();
    await expect(done).toContainText('只會顯示這一次');
    await expect(done).toContainText('存取權杖請貼進 Bot 的連線設定欄位，不要直接貼進對話或提示詞。');
    await expect(done.getByRole('button')).toHaveText(['複製網址', '複製存取權杖', '複製給你的 Bot 看']);
    const token = (await done.getByTestId('access-token-plaintext').textContent()) ?? '';
    expect(token).toMatch(/^tripline_pat_/);
    expect(await mainText(page)).not.toMatch(TECH_WORDS);

    const urlBox = await done.getByRole('button', { name: '複製網址' }).boundingBox();
    const tokenBox = await done.getByRole('button', { name: '複製存取權杖' }).boundingBox();
    expect(tokenBox?.y).toBeGreaterThan(urlBox?.y ?? Infinity);
    expect(tokenBox?.width).toBe(urlBox?.width);
    expect(tokenBox?.height).toBe(urlBox?.height);

    const { widths, charWidth } = await lineWidths(done.getByTestId('access-token-plaintext'));
    for (const w of widths) expect(w).toBeGreaterThan(charWidth * 1.5);

    if (browserName === 'chromium') {
      await done.getByRole('button', { name: '複製存取權杖' }).click();
      await expect(page.getByTestId('connect-bot-toast')).toHaveText('已複製存取權杖');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(token);
      await done.getByRole('button', { name: '複製給你的 Bot 看' }).click();
      await expect(page.getByTestId('connect-bot-toast')).toHaveText('已複製給 Bot 的連線說明');
      const forBot = await page.evaluate(() => navigator.clipboard.readText());
      expect(forBot).toBe(BOT_TEXT_TOKEN);
      expect(forBot).not.toContain(token);
    }
  });

  for (const width of [320, 390, 1280]) {
    test(`存取權杖在 ${width}px 寬度換行時不會只剩單一字元`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/bot/connect');
      await page.getByTestId('connect-bot-mode-token').check();
      await page.getByTestId('connect-bot-next').click();
      await page.getByTestId('connect-bot-next').click();
      await page.getByTestId('connect-bot-next').click();
      await page.getByTestId('access-token-name').fill('x');
      await page.getByTestId('connect-bot-create').click();
      const code = page.getByTestId('access-token-plaintext');
      const { widths, charWidth } = await lineWidths(code);
      for (const w of widths) expect(w).toBeGreaterThan(charWidth * 1.5);

      const orphans = await code.evaluate((el) => {
        const cap = /** @type {HTMLElement} */ (el.parentElement);
        const range = document.createRange();
        range.selectNodeContents(el);
        const found = [];
        const max = cap.getBoundingClientRect().width;
        for (let w = 160; w <= max; w += 2) {
          cap.style.width = `${w}px`;
          const lines = new Map();
          for (const r of range.getClientRects()) lines.set(Math.round(r.top), (lines.get(Math.round(r.top)) ?? 0) + r.width);
          const charWidth = range.getBoundingClientRect().width / (el.textContent ?? '').length;
          if ([...lines.values()].some((lw) => lw < charWidth * 1.5)) found.push(w);
        }
        cap.style.width = '';
        return found;
      });
      expect(orphans).toEqual([]);
    });
  }
});
