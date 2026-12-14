import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.PROTO_BASE ?? 'http://localhost:5207';
const OUT = process.argv[2] ?? 'prototype-bot-final-step-screenshots';
mkdirSync(OUT, { recursive: true });

const SHOTS = [
  ['login', 'C', false],
  ['token', 'C1', false],
  ['token', 'C2', false],
  ['login', 'C', true],
  ['token', 'C2', false, 'token'],
];
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

const browser = await chromium.launch();
const files = [];
for (const [vpName, opts] of Object.entries(VIEWPORTS)) {
  const ctx = await browser.newContext({ ...opts, colorScheme: 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[pageerror] ${e.message}`));
  for (const [screen, variant, drawer, click] of SHOTS) {
    const url = `${BASE}/prototype/bot-final-step?screen=${screen}&variant=${variant}&bar=0${drawer ? '&drawer=1' : ''}`;
    await page.setViewportSize(opts.viewport);
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector(`[data-testid="prototype-bot-final-step"][data-variant="${variant}"]`, { state: 'attached' });
    await page.waitForTimeout(300);
    if (!drawer) {
      const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight,
        ...[...document.querySelectorAll('*')].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)).map((el) => el.scrollHeight + el.getBoundingClientRect().top)));
      if (h > opts.viewport.height) { await page.setViewportSize({ width: opts.viewport.width, height: Math.ceil(h) + 24 }); await page.waitForTimeout(200); }
    }
    if (click) { await page.click(`[data-testid="bfs-copy-${click}"]`); await page.waitForTimeout(200); }
    const file = join(OUT, drawer ? `bot-text-drawer-${vpName}-${opts.viewport.width}.png` : `${screen}-${variant}${click ? `-copied-${click}` : ''}-${vpName}-${opts.viewport.width}.png`);
    await page.screenshot({ path: file, fullPage: true });
    files.push(file);
  }
  await ctx.close();
}
await browser.close();
console.log(files.join('\n'));
