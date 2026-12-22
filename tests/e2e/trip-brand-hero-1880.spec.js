// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP = 'okinawa-trip-2026-Ray';
const TITLE = '2026 沖繩自駕五日遊';
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '只在 chromium 專案跑');
});

async function open(page, vp, scheme = 'light', contrast = 'no-preference') {
  await page.setViewportSize(vp);
  await page.emulateMedia({ colorScheme: scheme, contrast });
  await setupApiMocks(page);
  await page.goto(`/trips?selected=${TRIP}`);
  const hero = page.getByTestId('trip-hero');
  await expect(hero).toBeVisible();
  return hero;
}

for (const [vpName, vp] of [['手機', MOBILE], ['桌機', DESKTOP]]) {
  test(`行程 hero 在捲動內容最上方、不在標題列裡：${vpName}`, async ({ page }) => {
    const hero = await open(page, vp);
    await expect(hero.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    const m = await hero.evaluate((el) => {
      const nav = document.getElementById('navPills');
      return {
        inTitleBar: !!el.closest('.tp-titlebar'),
        inScroller: !!el.closest('.app-shell-main'),
        aboveDayNav: !!nav && el.getBoundingClientRect().bottom <= nav.getBoundingClientRect().top + 1,
      };
    });
    expect(m).toEqual({ inTitleBar: false, inScroller: true, aboveDayNav: true });
    const stats = hero.getByRole('list', { name: '行程摘要' }).getByRole('listitem');
    await expect(stats).toHaveCount(3);
    await expect(stats.nth(0)).toContainText('停留點');
    await expect(stats.nth(1)).toContainText('已記帳');
  });
}

test('往下捲時 hero 跟著內容捲走，Day 列留下', async ({ page }) => {
  const hero = await open(page, MOBILE);
  await page.evaluate(() => {
    const s = document.querySelector('.app-shell-main');
    if (s) s.scrollTop = 900;
  });
  await expect.poll(() => hero.evaluate((el) => {
    const bar = document.querySelector('.tp-titlebar');
    return bar ? el.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom : null;
  })).toBe(true);
  await expect(page.locator('#navPills')).toBeInViewport();
});

test('hero 的裝飾圖形對輔助技術隱藏', async ({ page }) => {
  const hero = await open(page, MOBILE);
  const exposed = await hero.evaluate((el) => [...el.querySelectorAll('svg')].filter((s) => !s.closest('[aria-hidden="true"]')).length);
  expect(exposed).toBe(0);
});

for (const [scheme, contrast] of /** @type {const} */ ([['light', 'no-preference'], ['dark', 'no-preference'], ['light', 'more'], ['dark', 'more']])) {
  test(`hero 文字對比 ≥ 4.5:1：${scheme} · 對比 ${contrast}`, async ({ page }) => {
    const hero = await open(page, MOBILE, scheme, contrast);
    if (scheme === 'dark') await expect(page.locator('body')).toHaveClass(/\bdark\b/);
    const rows = await hero.evaluate((root) => {
      const parse = (c) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => {
        const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const backgroundsOf = (el) => {
        for (let n = el; n; n = n.parentElement) {
          const cs = getComputedStyle(n);
          const stops = cs.backgroundImage.match(/rgba?\([^)]+\)/g);
          if (stops) return stops.map(parse);
          if (!/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) return [parse(cs.backgroundColor)];
        }
        return [];
      };
      const texts = [...root.querySelectorAll('*')].filter((el) => [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()));
      return texts.map((el) => {
        const fg = parse(getComputedStyle(el).color);
        const bgs = backgroundsOf(el);
        return { text: el.textContent.trim(), min: bgs.length ? Math.min(...bgs.map((bg) => ratio(fg, bg))) : 0 };
      });
    });
    expect(rows.length).toBeGreaterThanOrEqual(6);
    for (const r of rows) expect(r.min, `「${r.text}」對比`).toBeGreaterThanOrEqual(4.5);
  });
}
