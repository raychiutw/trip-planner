// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { nothingHappensFor } = require('./_helpers/page-ready');

const TRIP = 'okinawa-trip-2026-Ray';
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
  await expect(page.getByTestId('trip-hero')).toBeVisible();
  await expect(page.getByTestId('day-card')).toHaveCount(5);
}

async function roomBelow(page) {
  await page.locator('.tp-page').evaluate((el) => { el.style.paddingBottom = '2000px'; });
}

async function settle(locator) {
  let last = NaN;
  await expect.poll(async () => {
    const top = await locator.evaluate((el) => el.getBoundingClientRect().top);
    const same = Math.abs(top - last) < 0.5;
    last = top;
    return same;
  }, { intervals: [150], timeout: 5000 }).toBe(true);
}

test('每一天都有每日色卡：實心 Day 序號方塊、日期、當天標題、停留點', async ({ page }) => {
  await open(page, MOBILE);
  const card = page.locator('#day1');
  await expect(card).toHaveAttribute('data-testid', 'day-card');
  await expect(card.getByRole('heading', { level: 2 })).toHaveAccessibleName('Day 1 那霸市區');
  await expect(card.getByText('7/1（三）')).toBeVisible();
  await expect(card.getByText(/\d+ 個停留點/)).toBeVisible();
  const m = await card.evaluate((el) => {
    const badge = /** @type {HTMLElement} */ (el.querySelector('.tp-day-card-badge'));
    const probe = document.createElement('div');
    probe.style.color = 'var(--color-accent-fill)';
    document.body.appendChild(probe);
    const fill = getComputedStyle(probe).color;
    probe.style.color = 'var(--color-hero)';
    const hero = getComputedStyle(probe).color;
    probe.remove();
    return {
      badgeHidden: badge.getAttribute('aria-hidden'),
      badgeFilled: getComputedStyle(badge).backgroundColor === fill,
      solidHero: getComputedStyle(el).backgroundImage === 'none' && getComputedStyle(el).backgroundColor === hero,
    };
  });
  expect(m).toEqual({ badgeHidden: 'true', badgeFilled: true, solidHero: true });
});

test('Day 列置頂後是獨立一塊滿欄寬玻璃，選中用淡柔褐底', async ({ page }) => {
  await open(page, MOBILE);
  const m = await page.evaluate(() => {
    const nav = /** @type {HTMLElement} */ (document.getElementById('navPills'));
    const page = /** @type {HTMLElement} */ (document.querySelector('.tp-page'));
    const active = /** @type {HTMLElement} */ (nav.querySelector('[aria-current="true"]'));
    const probe = document.createElement('div');
    probe.style.color = 'var(--color-accent-bg)';
    document.body.appendChild(probe);
    const accentBg = getComputedStyle(probe).color;
    probe.remove();
    const cs = getComputedStyle(nav);
    const pr = page.getBoundingClientRect();
    const pcs = getComputedStyle(page);
    const contentW = pr.width - parseFloat(pcs.paddingLeft) - parseFloat(pcs.paddingRight);
    return {
      glass: cs.backdropFilter !== 'none',
      fullWidth: Math.abs(nav.getBoundingClientRect().width - contentW) <= 1,
      roundedAllSides: parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderBottomWidth) > 0,
      activeBg: getComputedStyle(active).backgroundColor === accentBg,
    };
  });
  expect(m).toEqual({ glass: true, fullWidth: true, roundedAllSides: true, activeBg: true });
});

test('往下捲 Day 列固定在標題列下方，選中隨捲動切換', async ({ page }) => {
  await open(page, MOBILE);
  await roomBelow(page);
  await page.mouse.move(195, 500);
  const day3 = page.getByTestId('dn-day-3');
  await expect.poll(async () => {
    if (await day3.getAttribute('aria-current') === 'true') return true;
    await page.mouse.wheel(0, 60);
    await settle(page.locator('#day3'));
    return await day3.getAttribute('aria-current') === 'true';
  }, { intervals: [50], timeout: 30000 }).toBe(true);
  await expect(day3).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('dn-day-1')).not.toHaveAttribute('aria-current', 'true');
  const m = await page.evaluate(() => {
    const nav = /** @type {HTMLElement} */ (document.getElementById('navPills')).getBoundingClientRect();
    const bar = /** @type {HTMLElement} */ (document.querySelector('.tp-titlebar')).getBoundingClientRect();
    return { below: nav.top >= bar.bottom - 0.5, gap: nav.top - bar.bottom };
  });
  expect(m.below).toBe(true);
  expect(m.gap).toBeLessThanOrEqual(12);
});

for (const [name, vp] of [['手機', MOBILE], ['桌機', DESKTOP]]) {
  test(`點 Day 跳到該天，色卡頂端接在 Day 列下方不被遮：${name}`, async ({ page }) => {
    await open(page, vp);
    await roomBelow(page);
    for (const n of [4, 2]) {
      await page.getByTestId(`dn-day-${n}`).click();
      const card = page.locator(`#day${n}`);
      await settle(card);
      const gap = await card.evaluate((el) => el.getBoundingClientRect().top
        - /** @type {HTMLElement} */ (document.getElementById('navPills')).getBoundingClientRect().bottom);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(16);
      await expect(page.getByTestId(`dn-day-${n}`)).toHaveAttribute('aria-current', 'true');
    }
  });
}

test('隔天色卡也落在上方三分之一時，點 Day 選中的仍是那一天；之後手動捲動照常跟著切換', async ({ page }) => {
  await open(page, { width: 1280, height: 1100 });
  await roomBelow(page);
  await page.getByTestId('dn-day-4').click();
  await settle(page.locator('#day4'));
  await nothingHappensFor(page, 700);
  const nextDay = await page.evaluate(() => {
    const nav = /** @type {HTMLElement} */ (document.getElementById('navPills')).getBoundingClientRect();
    const top = /** @type {HTMLElement} */ (document.getElementById('day5')).getBoundingClientRect().top;
    return { top, threshold: nav.bottom + (window.innerHeight - nav.bottom) / 3 };
  });
  expect(nextDay.top).toBeLessThan(nextDay.threshold);
  await expect(page.getByTestId('dn-day-4')).toHaveAttribute('aria-current', 'true');
  await page.mouse.move(640, 700);
  await expect.poll(async () => {
    await page.mouse.wheel(0, -200);
    return page.getByTestId('dn-day-1').getAttribute('aria-current');
  }, { intervals: [100], timeout: 10000 }).toBe('true');
});

test('鍵盤操作 Day 列時焦點不被標題列或 tab bar 遮住', async ({ page }) => {
  await open(page, MOBILE);
  await roomBelow(page);
  await page.locator('#day3').evaluate((el) => {
    const s = /** @type {HTMLElement} */ (document.querySelector('.app-shell-main'));
    s.scrollTop += el.getBoundingClientRect().top - 200;
  });
  await page.getByTestId('dn-day-3').focus();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft']) {
    await page.keyboard.press(key);
    const r = await page.evaluate(() => {
      const el = /** @type {HTMLElement} */ (document.activeElement);
      const b = el.getBoundingClientRect();
      const pts = [[b.left + 4, b.top + 4], [b.right - 4, b.top + 4], [b.left + 4, b.bottom - 4], [b.right - 4, b.bottom - 4], [b.left + b.width / 2, b.top + b.height / 2]];
      return {
        id: el.dataset.testid,
        visible: pts.every(([x, y]) => { const hit = document.elementFromPoint(x, y); return !!hit && (hit === el || el.contains(hit)); }),
      };
    });
    expect(r.id).toMatch(/^dn-day-\d$/);
    expect(r.visible, `${r.id} 焦點被遮`).toBe(true);
  }
});

test('時間軸節點、連接線、類型小標用柔褐；節點對輔助技術隱藏', async ({ page }) => {
  await open(page, MOBILE);
  const m = await page.locator('#day-slot-1').evaluate((slot) => {
    const color = (v) => {
      const probe = document.createElement('div');
      probe.style.color = `var(${v})`;
      document.body.appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    };
    const dot = /** @type {HTMLElement} */ (slot.querySelector('.tp-rail-item:not([data-now="true"]) .tp-rail-dot'));
    const type = /** @type {HTMLElement} */ (slot.querySelector('.tp-rail-sub-type'));
    const body = /** @type {HTMLElement} */ (slot.querySelector('.tp-rail-body'));
    return {
      dotBorder: getComputedStyle(dot).borderTopColor === color('--color-accent'),
      dotText: getComputedStyle(dot).color === color('--color-accent-text'),
      dotHidden: dot.getAttribute('aria-hidden'),
      spine: getComputedStyle(body, '::before').backgroundColor === color('--color-accent-bg'),
      type: getComputedStyle(type).color === color('--color-accent-text'),
    };
  });
  expect(m).toEqual({ dotBorder: true, dotText: true, dotHidden: 'true', spine: true, type: true });
});

for (const [scheme, contrast] of /** @type {const} */ ([['light', 'no-preference'], ['dark', 'no-preference'], ['light', 'more'], ['dark', 'more']])) {
  test(`每日色卡文字對比 ≥ 4.5:1：${scheme} · 對比 ${contrast}`, async ({ page }) => {
    await open(page, MOBILE, scheme, contrast);
    if (scheme === 'dark') await expect(page.locator('body')).toHaveClass(/\bdark\b/);
    const rows = await page.locator('#day1').evaluate((root) => {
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
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const r of rows) expect(r.min, `「${r.text}」對比`).toBeGreaterThanOrEqual(4.5);
  });
}
