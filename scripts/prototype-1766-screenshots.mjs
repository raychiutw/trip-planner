// PROTOTYPE（拋棄式，#1766）：用 repo 的 Playwright 截第三方存取 prototype 的桌機／手機畫面。
// 先開 dev server：npx vite --port 5199，再跑：node scripts/prototype-1766-screenshots.mjs <輸出資料夾>
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.PROTO_BASE ?? 'http://localhost:5199';
const OUT = process.argv[2] ?? 'prototype-1766-screenshots';
mkdirSync(OUT, { recursive: true });

// owner 決定（#1766）：存取權杖頁採 A2（A 為主＋C 的到期提示／重新建立＋寫入轉紅警告），只截 A2。
// A／B／C 與其他畫面的舊截圖請看 git 歷史中這支腳本的前一版。
const SHOTS = ['list', 'create', 'create-write', 'reveal', 'revoke', 'recreate'].map((state) => ['tokens', 'A2', state]);
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  mobile: { ...devices['iPhone 13'], defaultBrowserType: undefined },
};

const browser = await chromium.launch();
const files = [];
for (const [vpName, opts] of Object.entries(VIEWPORTS)) {
  const ctx = await browser.newContext({ ...opts, colorScheme: 'light' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[pageerror] ${e.message}`));
  for (const [screen, variant, state, step] of SHOTS) {
    const url = `${BASE}/prototype/third-party-access?screen=${screen}&variant=${variant}&state=${state}${step ? `&step=${step}` : ''}&bar=0`;
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector(`[data-testid="prototype-third-party-access"][data-variant="${variant}"]`, { state: "attached" });
    await page.waitForTimeout(250);
    // app shell 是內部捲動容器，fullPage 截不到；把視窗拉高到內容高度再截（dialog／sheet 狀態維持原視窗高）
    const base = opts.viewport;
    await page.setViewportSize(base);
    if (!/reveal|revoke/.test(state) && !(screen === 'tokens' && variant === 'B' && state.startsWith('create'))) {
      const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight,
        ...[...document.querySelectorAll('*')].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)).map((el) => el.scrollHeight + el.getBoundingClientRect().top)));
      if (h > base.height) { await page.setViewportSize({ width: base.width, height: Math.ceil(h) + 24 }); await page.waitForTimeout(200); }
    }
    const file = join(OUT, `${screen}-${variant}-${state}${step ? `-step${step}` : ''}-${vpName}.png`);
    await page.screenshot({ path: file, fullPage: true });
    files.push(file);
  }
  await ctx.close();
}
await browser.close();
console.log(files.join('\n'));
