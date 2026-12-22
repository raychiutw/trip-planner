// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { SCENES, setupSceneExtras } = require('./hig-scene-fixtures');

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '只在 chromium 專案跑');
});

const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

async function open(page, name, vp = MOBILE, { scheme = 'light', contrast = 'no-preference' } = {}) {
  const scene = SCENES.find((s) => s.name === name);
  if (!scene) throw new Error(`沒有場景 ${name}`);
  await page.setViewportSize(vp);
  await page.emulateMedia({ colorScheme: scheme, contrast });
  await setupApiMocks(page);
  await setupSceneExtras(page);
  if (scene.loggedIn === false) {
    await page.route(/\/api\/oauth\/userinfo$/, (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' }));
  }
  if (scene.stub) await scene.stub(page);
  if (name === 'favorites') {
    await page.route(/\/api\/poi-favorites$/, (r) => (r.request().method() === 'GET'
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FAVORITES) })
      : r.fallback()));
  }
  await page.goto(scene.path);
  await page.waitForLoadState('networkidle');
  if (scene.proof) await page.getByTestId(scene.proof).first().waitFor();
  if (scene.proofText) await page.getByText(scene.proofText).first().waitFor();
  await page.waitForTimeout(300);
}

const FAVORITE = (id, poiName, poiAddress, poiType) => ({ id, poiId: 100 + id, poiName, poiAddress, poiType, poiRating: null, favoritedAt: '2026-12-01T00:00:00Z', note: null, usages: [] });
const FAVORITES = [
  FAVORITE(1, '美麗海水族館', '沖縄県国頭郡本部町', 'attraction'),
  FAVORITE(2, '通堂拉麵', '沖縄県那覇市', 'restaurant'),
  FAVORITE(3, '景福宮', '서울 종로구', 'attraction'),
];

const HEROES = [
  { scene: 'expense-ledger', hero: 'expense-hero', heading: /^你應(收|付)/ },
  { scene: 'favorites', hero: 'favorites-hero', heading: /個地點$/ },
  { scene: 'bot', hero: 'bot-intro', heading: '讓你的 Bot 管理行程' },
  { scene: 'account', hero: 'account-hero', heading: null },
];

async function accentColors(page) {
  return page.evaluate(() => {
    const probe = document.createElement('span');
    document.body.appendChild(probe);
    const resolve = (t) => { probe.style.backgroundColor = `var(${t})`; return getComputedStyle(probe).backgroundColor; };
    const out = {
      fill: resolve('--color-accent-fill'),
      accent: resolve('--color-accent'),
      deep: resolve('--color-accent-deep'),
      bg: resolve('--color-accent-bg'),
      subtle: resolve('--color-accent-subtle'),
      selectedFg: resolve('--color-selected-fg'),
      destructive: resolve('--color-priority-high-dot'),
    };
    probe.remove();
    return out;
  });
}

async function solidAccentControls(page) {
  return page.evaluate(() => {
    const probe = document.createElement('span');
    document.body.appendChild(probe);
    const solids = ['--color-accent-fill', '--color-accent', '--color-accent-deep'].map((t) => {
      probe.style.backgroundColor = `var(${t})`;
      return getComputedStyle(probe).backgroundColor;
    });
    probe.remove();
    return [...document.querySelectorAll('button, a, [role="button"]')].filter((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden') return false;
      return solids.includes(cs.backgroundColor);
    }).map((el) => el.getAttribute('aria-label') || el.textContent.trim());
  });
}

for (const [vpName, vp] of [['手機', MOBILE], ['桌機', DESKTOP]]) {
  for (const { scene, hero: id, heading } of HEROES) {
    test(`hero 在捲動內容裡、不在標題列裡，標題是頁內第二層標題：${scene} · ${vpName}`, async ({ page }) => {
      await open(page, scene, vp);
      const hero = page.getByTestId(id);
      await expect(hero).toBeVisible();
      const m = await hero.evaluate((el) => ({
        inTitleBar: !!el.closest('[data-testid="titlebar"]'),
        exposedSvg: [...el.querySelectorAll('svg')].filter((s) => !s.closest('[aria-hidden="true"]')).length,
        image: getComputedStyle(el).backgroundImage,
      }));
      expect(m.inTitleBar).toBe(false);
      expect(m.exposedSvg, '裝飾圖形對輔助技術隱藏').toBe(0);
      const c = await accentColors(page);
      expect(m.image, 'hero 是淡柔褐漸層').toContain(c.bg.replace(/^rgb\(|\)$/g, ''));
      if (heading) await expect(hero.getByRole('heading', { level: 2, name: heading })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    });
  }
}

for (const scene of ['expense-ledger', 'expense', 'favorites', 'bot', 'bot-empty', 'bot-logged-out', 'account', 'trip-map']) {
  for (const [vpName, vp] of [['手機', MOBILE], ['桌機', DESKTOP]]) {
    test(`畫面上的實心柔褐按鈕最多一顆：${scene} · ${vpName}`, async ({ page }) => {
      await open(page, scene, vp);
      const solids = await solidAccentControls(page);
      expect(solids.length, `實心柔褐：${solids.join('、')}`).toBeLessThanOrEqual(1);
    });
  }
}

test('分帳：新增支出是標題列右上的實心圓形「＋」，手機只有圖示', async ({ page }) => {
  await open(page, 'expense-ledger');
  const add = page.getByTestId('titlebar').getByRole('button', { name: '新增支出' });
  await expect(add).toBeVisible();
  const c = await accentColors(page);
  const m = await add.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const label = el.querySelector('.tp-titlebar-action-label');
    const account = /** @type {HTMLElement} */ (el.closest('.tp-titlebar')?.querySelector('[aria-label="帳號"]')).getBoundingClientRect();
    return { bg: getComputedStyle(el).backgroundColor, w: r.width, h: r.height, gapToAccount: account.left - r.right, accountToEdge: document.body.getBoundingClientRect().right - account.right, labelShown: !!label && getComputedStyle(label).display !== 'none' };
  });
  expect(m.bg).toBe(c.fill);
  expect(Math.abs(m.w - m.h), '圓形').toBeLessThanOrEqual(1);
  expect(m.labelShown).toBe(false);
  expect(m.accountToEdge, '帳號圓圈貼齊內容右緣').toBeGreaterThanOrEqual(0);
  expect(m.accountToEdge, '帳號圓圈貼齊內容右緣').toBeLessThanOrEqual(16);
  expect(m.gapToAccount, '「＋」緊鄰帳號圓圈左側').toBeGreaterThanOrEqual(0);
  expect(m.gapToAccount, '「＋」緊鄰帳號圓圈左側').toBeLessThanOrEqual(12);
  expect(await solidAccentControls(page)).toEqual(['新增支出']);
});

test('Bot：hero 裡的「接上新的 Bot」是唯一的實心主要動作', async ({ page }) => {
  await open(page, 'bot');
  const connect = page.getByTestId('bot-intro').getByRole('link', { name: '接上新的 Bot' });
  await expect(connect).toBeVisible();
  await expect(connect).toHaveAttribute('href', '/bot/connect');
  expect(await solidAccentControls(page)).toEqual(['接上新的 Bot']);
});

test('收藏：hero 在搜尋框下方，寫總數與各地分布', async ({ page }) => {
  await open(page, 'favorites');
  const hero = page.getByTestId('favorites-hero');
  const search = page.getByRole('searchbox', { name: '搜尋收藏' });
  const [h, s] = [await hero.boundingBox(), await search.boundingBox()];
  expect(h.y).toBeGreaterThan(s.y + s.height - 1);
  await expect(hero).toContainText('我的收藏');
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('3 個地點');
  await expect(hero).toContainText('沖繩 2 · 首爾 1');
});

test('收藏：篩選選中是淡柔褐底、選中前景色', async ({ page }) => {
  await open(page, 'favorites');
  const c = await accentColors(page);
  const all = page.getByRole('group', { name: '景點類型篩選' }).getByRole('button', { name: '全部' });
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  const s = await all.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color }));
  expect(s).toEqual({ bg: c.bg, fg: c.selectedFg });
  const other = page.getByRole('group', { name: '景點類型篩選' }).getByRole('button', { name: '景點' });
  const o = await other.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(o).not.toBe(c.bg);
});

for (const scheme of ['light', 'dark']) {
  test(`收藏：未選中篩選維持 #1888 之前的次要底、次要字（${scheme}）`, async ({ page }) => {
    await open(page, 'favorites', MOBILE, { scheme });
    if (scheme === 'dark') await expect(page.locator('body')).toHaveClass(/\bdark\b/);
    const other = page.getByRole('group', { name: '景點類型篩選' }).getByRole('button', { name: '景點' });
    await expect(other).toHaveAttribute('aria-pressed', 'false');
    const s = await other.evaluate((el) => {
      const probe = document.createElement('span');
      document.body.appendChild(probe);
      const resolve = (prop, t) => { probe.style[prop] = `var(${t})`; return getComputedStyle(probe)[prop]; };
      const want = { bg: resolve('backgroundColor', '--color-secondary'), fg: resolve('color', '--color-muted') };
      probe.remove();
      return { bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color, want };
    });
    expect({ bg: s.bg, fg: s.fg }).toEqual(s.want);
  });
}

test('帳號：柔褐頭像在 hero 裡，登出維持紅色', async ({ page }) => {
  await open(page, 'account');
  const c = await accentColors(page);
  const hero = page.getByTestId('account-hero');
  await expect(hero).toContainText('個行程');
  const logout = page.getByTestId('account-row-logout');
  const fg = await logout.evaluate((el) => getComputedStyle(el.querySelector('*:not(svg):not(path)') ?? el).color);
  const title = await logout.getByText('登出', { exact: true }).evaluate((el) => getComputedStyle(el).color);
  expect(title).toBe(c.destructive);
  expect(fg).not.toBe(c.accent);
});

test('桌機側欄：選中的分頁是淡柔褐底', async ({ page }) => {
  await open(page, 'expense-ledger', DESKTOP);
  const c = await accentColors(page);
  const current = page.locator('nav [aria-current="page"]').filter({ hasText: '分帳' }).first();
  await expect(current).toBeVisible();
  expect(await current.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(c.bg);
});

test('地圖頁不加 hero；選中的 Day 是淡柔褐、選中的地點卡序號是實心柔褐', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await setupApiMocks(page);
  await page.route('**/api/route**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ polyline: [], duration: null, distance: 0, approx: true }) }));
  await page.goto('/trip/okinawa-trip-2026-Ray/map?day=all');
  const cards = page.locator('.tp-map-entry-card');
  await expect(cards.first()).toBeVisible();
  const c = await accentColors(page);
  await expect(page.locator('.tp-brand-hero')).toHaveCount(0);
  const day = page.getByRole('navigation', { name: '行程日期' }).getByRole('button', { name: /Day 2\b/ });
  await day.click();
  await expect(day).toHaveAttribute('aria-current', 'true');
  await expect.poll(() => day.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color }))).toEqual({ bg: c.bg, fg: c.selectedFg });
  const card = cards.first();
  await card.click();
  await expect(card).toHaveAttribute('aria-current', 'true');
  await expect.poll(() => card.locator('.tp-map-entry-card-num').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(c.fill);
});

const HERO_CONTRAST = ['expense-ledger', 'favorites', 'bot', 'account'];
for (const scene of HERO_CONTRAST) {
  for (const [scheme, contrast] of /** @type {const} */ ([['light', 'no-preference'], ['dark', 'no-preference'], ['light', 'more'], ['dark', 'more']])) {
    test(`hero 文字對比 ≥ 4.5:1：${scene} · ${scheme} · 對比 ${contrast}`, async ({ page }) => {
      await open(page, scene, MOBILE, { scheme, contrast });
      if (scheme === 'dark') await expect(page.locator('body')).toHaveClass(/\bdark\b/);
      const id = HEROES.find((h) => h.scene === scene).hero;
      const rows = await page.getByTestId(id).evaluate((root) => {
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
        const texts = [...root.querySelectorAll('*')].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
        });
        return texts.map((el) => {
          const fg = parse(getComputedStyle(el).color);
          const bgs = backgroundsOf(el);
          return { text: el.textContent.trim(), min: bgs.length ? Math.min(...bgs.map((bg) => ratio(fg, bg))) : 0 };
        });
      });
      expect(rows.length).toBeGreaterThanOrEqual(3);
      for (const r of rows) expect(r.min, `「${r.text}」對比`).toBeGreaterThanOrEqual(4.5);
    });
  }
}
