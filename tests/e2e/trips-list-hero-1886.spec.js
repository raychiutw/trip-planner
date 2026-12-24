// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
const NOW = new Date('2026-06-19T03:00:00Z');

const TRIPS = [
  { tripId: 'busan-trip-2026-Demo', name: '釜山', title: '首爾美食三日', owner: 'Demo', role: 'owner', countries: '["KR"]', totalDays: 3, startDate: '2026-09-12', endDate: '2026-09-14', memberCount: 2 },
  { tripId: 'hokkaido-trip-2025-Demo', name: '北海道', title: '2025 北海道', owner: 'Demo', role: 'owner', countries: '["JP"]', totalDays: 6, startDate: '2025-02-03', endDate: '2025-02-08', memberCount: 3 },
  { tripId: 'okinawa-trip-2026-Ray', name: '沖繩自駕五日遊', title: '2026 沖繩自駕五日遊', owner: 'Ray', role: 'owner', countries: '["JP"]', totalDays: 5, startDate: '2026-07-01', endDate: '2026-07-05', memberCount: 4 },
];

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '只在 chromium 專案跑');
});

async function open(page, vp, { trips = TRIPS, scheme = 'light', contrast = 'no-preference' } = {}) {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize(vp);
  await page.emulateMedia({ colorScheme: scheme, contrast });
  await setupApiMocks(page);
  await page.route(/\/api\/my-trips$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(trips) }));
  await page.goto('/trips');
  if (scheme === 'dark') await expect(page.locator('body')).toHaveClass(/\bdark\b/);
}

const visibleSolidAccentButtons = (page) => page.evaluate(() => {
  const probe = document.createElement('div');
  document.body.appendChild(probe);
  const solids = ['--color-accent-fill', '--color-accent', '--color-accent-deep'].map((t) => {
    probe.style.backgroundColor = `var(${t})`;
    return getComputedStyle(probe).backgroundColor;
  });
  probe.remove();
  return [...document.querySelectorAll('button, a, [role="button"]')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && solids.includes(getComputedStyle(el).backgroundColor);
  }).length;
});

for (const [vpName, vp] of [['手機', MOBILE], ['桌機', DESKTOP]]) {
  test(`下一趟 hero 在內容裡、標題列外，其他行程是色帶卡：${vpName}`, async ({ page }) => {
    await open(page, vp);
    const hero = page.getByTestId('trips-list-next-hero');
    await expect(hero.getByRole('heading', { level: 2, name: '2026 沖繩自駕五日遊' })).toBeVisible();
    await expect(hero).toContainText('下一趟 · 日本');
    await expect(hero).toContainText('7/1（三）– 7/5（日）· 4 位旅伴');
    const m = await hero.evaluate((el) => ({ inTitleBar: !!el.closest('.tp-titlebar'), inScroller: !!el.closest('.app-shell-main') }));
    expect(m).toEqual({ inTitleBar: false, inScroller: true });

    const solid = hero.getByRole('listitem').filter({ hasText: '出發倒數' });
    await expect(solid).toContainText('12 天');
    const [solidBg, plainBg] = await Promise.all([
      solid.evaluate((el) => getComputedStyle(el).backgroundColor),
      hero.getByRole('listitem').filter({ hasText: '旅伴' }).evaluate((el) => getComputedStyle(el).backgroundColor),
    ]);
    expect(solidBg).not.toBe(plainBg);

    const others = page.getByRole('list', { name: '其他行程' });
    await expect(others.getByRole('button', { name: /2026 沖繩自駕五日遊/ })).toHaveCount(0);
    const bandOf = async (t) => {
      const card = others.getByRole('button', { name: new RegExp(t) });
      await expect(card).toBeVisible();
      return card.evaluate((el) => {
        const band = el.firstElementChild;
        const cs = band ? getComputedStyle(band) : null;
        return { image: cs?.backgroundImage ?? '', color: cs?.backgroundColor ?? '', card: getComputedStyle(el).backgroundColor };
      });
    };
    const upcoming = await bandOf('首爾美食三日');
    const ended = await bandOf('2025 北海道');
    expect([upcoming.image, ended.image], '色帶是實色').toEqual(['none', 'none']);
    expect(upcoming.color).not.toBe(ended.color);
    expect(ended.color).not.toMatch(/rgba\(0, 0, 0, 0\)/);
    expect(ended.color).not.toBe(ended.card);
    expect(await visibleSolidAccentButtons(page)).toBeLessThanOrEqual(1);
  });
}

test('已結束的行程卡有「已結束」文字，未結束的沒有', async ({ page }) => {
  await open(page, MOBILE);
  const others = page.getByRole('list', { name: '其他行程' });
  await expect(others.getByRole('button', { name: /2025 北海道/ }).getByText('已結束')).toBeVisible();
  await expect(others.getByRole('button', { name: /首爾美食三日/ })).not.toContainText('已結束');
});

test('點下一趟 hero 打開該行程', async ({ page }) => {
  await open(page, MOBILE);
  await page.getByTestId('trips-list-next-hero').getByRole('button', { name: '2026 沖繩自駕五日遊' }).click();
  await expect(page).toHaveURL(/selected=okinawa-trip-2026-Ray/);
  await expect(page.getByTestId('trip-hero')).toBeVisible();
});

test('點 hero 統計區（標題以外）也能打開行程', async ({ page }) => {
  await open(page, MOBILE);
  const box = await page.getByTestId('trips-list-next-hero').getByRole('listitem').filter({ hasText: '旅伴' }).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/selected=okinawa-trip-2026-Ray/);
});

test('沒有行程：柔褐空狀態＋唯一一顆實心「建立行程」', async ({ page }) => {
  await open(page, MOBILE, { trips: [] });
  const empty = page.getByTestId('trips-list-empty');
  await expect(empty.getByRole('heading', { name: '還沒有行程' })).toBeVisible();
  await expect(empty.getByRole('button')).toHaveCount(1);
  await expect(empty.getByRole('button', { name: '建立行程' })).toBeVisible();
  expect(await visibleSolidAccentButtons(page)).toBe(1);
  const bg = await empty.evaluate((el) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--color-hero)';
    document.body.appendChild(probe);
    const hero = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { solid: getComputedStyle(el).backgroundImage === 'none', hero: getComputedStyle(el).backgroundColor === hero };
  });
  expect(bg).toEqual({ solid: true, hero: true });
  await expect(page.getByTestId('trips-list-next-hero')).toHaveCount(0);
});

test('hero、色帶卡與空狀態的裝飾圖形對輔助技術隱藏', async ({ page }) => {
  await open(page, MOBILE);
  const exposed = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="trips-list-page"] svg')]
    .filter((s) => !s.closest('[aria-hidden="true"]')).length);
  expect(await exposed()).toBe(0);
  await open(page, MOBILE, { trips: [] });
  await expect(page.getByTestId('trips-list-empty')).toBeVisible();
  expect(await exposed()).toBe(0);
});

const contrastRows = (root) => root.evaluate((el) => {
  const parse = (c) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => {
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const backgroundsOf = (node) => {
    for (let n = node; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      const stops = cs.backgroundImage.match(/rgba?\([^)]+\)/g);
      if (stops) return stops.map(parse);
      if (!/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) return [parse(cs.backgroundColor)];
    }
    return [];
  };
  const texts = [...el.querySelectorAll('*')].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()));
  return texts.map((n) => {
    const fg = parse(getComputedStyle(n).color);
    const bgs = backgroundsOf(n);
    return { text: n.textContent.trim(), min: bgs.length ? Math.min(...bgs.map((bg) => ratio(fg, bg))) : 0 };
  });
});

for (const [scheme, contrast] of /** @type {const} */ ([['light', 'no-preference'], ['dark', 'no-preference'], ['light', 'more'], ['dark', 'more']])) {
  test(`hero、色帶卡、空狀態文字對比 ≥ 4.5:1：${scheme} · 對比 ${contrast}`, async ({ page }) => {
    await open(page, MOBILE, { scheme, contrast });
    const hero = page.getByTestId('trips-list-next-hero');
    await expect(hero).toBeVisible();
    const rows = [...await contrastRows(hero), ...await contrastRows(page.getByRole('list', { name: '其他行程' }))];
    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const r of rows) expect(r.min, `「${r.text}」對比`).toBeGreaterThanOrEqual(4.5);

    await open(page, MOBILE, { trips: [], scheme, contrast });
    const empty = page.getByTestId('trips-list-empty');
    await expect(empty).toBeVisible();
    for (const r of await contrastRows(empty)) expect(r.min, `空狀態「${r.text}」對比`).toBeGreaterThanOrEqual(4.5);
  });
}
