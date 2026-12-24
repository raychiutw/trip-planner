// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { SCENES, setupSceneExtras } = require('./hig-scene-fixtures');

const MOBILE = { width: 390, height: 844 };
const SMALL = { width: 320, height: 568 };
const DESKTOP = { width: 1440, height: 900 };
const GOOGLE_FOOTER = 26;

async function open(page, name, vp = MOBILE, media = {}) {
  const scene = SCENES.find((s) => s.name === name);
  if (!scene) throw new Error(`沒有場景 ${name}`);
  await page.emulateMedia({ colorScheme: 'light', ...media });
  await page.setViewportSize(vp);
  await setupApiMocks(page);
  await setupSceneExtras(page);
  if (scene.stub) await scene.stub(page);
  await page.goto(scene.path);
  await page.waitForLoadState('networkidle');
  if (scene.proof) await page.getByTestId(scene.proof).first().waitFor();
}

const rect = (/** @type {import('@playwright/test').Locator} */ l) => l.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
});

for (const [vpName, vp] of /** @type {const} */ ([['手機', MOBILE], ['桌機', DESKTOP]])) {
  test(`行程排序在「…」裡：鍵盤可選、看得出目前排序：${vpName}`, async ({ page }) => {
    await open(page, 'trips-list', vp);
    await expect(page.getByTestId('trips-list-sort')).toHaveCount(0);
    const trigger = page.getByTestId('trips-more-trigger');
    await trigger.focus();
    await page.keyboard.press('Enter');
    const menu = page.locator('#trips-more-menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: '匯入行程 JSON' })).toBeFocused();
    await expect(menu.getByRole('separator')).toHaveCount(1);
    for (const item of await menu.locator('[role^="menuitem"]').all()) {
      expect((await rect(item)).height).toBeGreaterThanOrEqual(44);
    }
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitemradio', { name: '名稱 A→Z' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(menu.getByRole('menuitemradio', { checked: true })).toHaveText('名稱 A→Z');
    await expect(menu.getByRole('menuitemradio', { checked: true }).locator('[data-icon="check"]')).toBeVisible();
    const box = await rect(menu);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(vp.width);
  });
}

for (const scene of ['trips-list', 'expense-ledger', 'favorites', 'bot', 'trip-map']) {
  test(`帳號鈕是最右邊的玻璃圓鈕：${scene}`, async ({ page }) => {
    await open(page, scene);
    const account = page.getByTestId('titlebar-account');
    const m = await account.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, filter: cs.backdropFilter, shadow: cs.boxShadow, radius: parseFloat(cs.borderTopLeftRadius) };
    });
    const nav = await page.locator('.tp-global-bottom-nav').evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(m.filter).toBe(nav);
    expect(m.filter).not.toBe('none');
    expect(m.shadow).not.toBe('none');
    expect(m.bg).not.toBe('rgba(0, 0, 0, 0)');
    const r = await rect(account);
    expect(Math.abs(r.width - r.height)).toBeLessThanOrEqual(1);
    expect(r.width).toBeGreaterThanOrEqual(44);
    expect(m.radius).toBeGreaterThanOrEqual(r.width / 2 - 1);
    const others = await page.getByTestId('titlebar').locator('button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
    for (const right of others) expect(right).toBeLessThanOrEqual(r.left);
  });
}

test('桌機的帳號入口也在標題列右上，側欄沒有帳號（#1926）', async ({ page }) => {
  await open(page, 'trips-list', DESKTOP);
  const account = page.getByRole('link', { name: '帳號' });
  await expect(account).toHaveCount(1);
  const b = await account.evaluate((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, right: r.right, inTitlebar: !!e.closest('[data-testid="titlebar"]') }; });
  expect([b.w, b.h, b.inTitlebar]).toEqual([44, 44, true]);
  const others = await page.getByTestId('titlebar').locator('button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
  for (const right of others) expect(right).toBeLessThanOrEqual(b.right - b.w);
});

for (const [vpName, vp] of /** @type {const} */ ([['390', MOBILE], ['320', SMALL]])) {
  test(`手機地圖鋪到標題列與景點卡後方，最底的 Google 標示露出：${vpName}`, async ({ page }) => {
    await open(page, 'trip-map', vp);
    await expect(page.locator('.tp-map-entry-card').first()).toBeVisible();
    await page.locator('.map-page-body').evaluate((el) => {
      const fab = document.createElement('div');
      fab.className = 'tp-map-fabs';
      fab.style.cssText = 'position:absolute;right:16px;min-width:44px;min-height:98px';
      el.appendChild(fab);
    });
    const check = async () => {
      const map = await rect(page.locator('.tp-map-container'));
      const cards = await page.locator('.map-page-cards > *').evaluateAll((els) => {
        const rs = els.map((e) => e.getBoundingClientRect());
        return { top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)) };
      });
      const bar = await rect(page.getByTestId('titlebar'));
      const nav = await rect(page.locator('.tp-global-bottom-nav'));
      const fabs = await rect(page.locator('.tp-map-fabs'));
      expect(map.top).toBeLessThanOrEqual(0);
      expect(bar.height).toBeGreaterThan(40);
      expect(cards.top, '景點卡疊在地圖上').toBeLessThan(map.bottom);
      expect(map.bottom - cards.bottom, '標示露出').toBeGreaterThanOrEqual(GOOGLE_FOOTER);
      expect(map.bottom, '標示不被分頁列蓋住').toBeLessThanOrEqual(nav.top);
      expect(fabs.bottom, '地圖按鈕在景點卡上方').toBeLessThanOrEqual(cards.top);
    };
    await check();
    await page.locator('.tp-map-entry-card').first().evaluate((el) => { el.style.height = '150px'; });
    await expect(check).toPass({ timeout: 3000 });
  });
}

test('手機地圖：標題列與卡片列的空白處可以拖地圖，按鈕與卡片仍可點', async ({ page }) => {
  await open(page, 'trip-map');
  await expect(page.locator('.tp-map-entry-card').first()).toBeVisible();
  const hit = (/** @type {number} */ x, /** @type {number} */ y) => page.evaluate(([px, py]) => {
    const el = document.elementFromPoint(px, py);
    return { map: !!el?.closest('.map-page-body'), bar: !!el?.closest('[data-testid="titlebar"]') };
  }, [x, y]);
  const title = await rect(page.getByTestId('map-trip-title'));
  const account = await rect(page.getByTestId('titlebar-account'));
  expect((await hit((title.right + account.left) / 2, title.top + 20)).map).toBe(true);
  const card = await rect(page.locator('.tp-map-entry-card').first());
  expect((await hit(card.left + 40, card.bottom + 14)).map).toBe(true);
  await page.getByTestId('map-trip-title').click();
  await expect(page.getByRole('menuitemradio').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.tp-map-entry-card').first().click();
  await expect(page.locator('.tp-map-entry-card.is-active')).toHaveCount(1);
});

for (const media of [{ reducedMotion: /** @type {const} */ ('reduce'), contrast: /** @type {const} */ ('more') }]) {
  test('提高對比時，疊在地圖上的底色不透明', async ({ page }) => {
    await open(page, 'trip-map', MOBILE, media);
    await expect(page.locator('.tp-map-entry-card').first()).toBeVisible();
    for (const sel of ['.tp-titlebar-trip-title', '.tp-titlebar-back', '.tp-account-circle', '.tp-map-day-tabs', '.tp-map-entry-card']) {
      const alpha = await page.locator(sel).first().evaluate((el) => {
        const cx = document.createElement('canvas').getContext('2d');
        if (!cx) throw new Error('canvas');
        cx.fillStyle = getComputedStyle(el).backgroundColor;
        cx.fillRect(0, 0, 1, 1);
        return cx.getImageData(0, 0, 1, 1).data[3];
      });
      expect(alpha, sel).toBe(255);
    }
  });
}

test('桌機地圖維持原版面：標題列在地圖上方、景點卡在地圖下方', async ({ page }) => {
  await open(page, 'trip-map', DESKTOP);
  await expect(page.locator('.tp-map-entry-card').first()).toBeVisible();
  const map = await rect(page.locator('.tp-map-container'));
  const bar = await rect(page.getByTestId('titlebar'));
  const card = await rect(page.locator('.tp-map-entry-card').first());
  expect(map.top).toBeGreaterThanOrEqual(bar.bottom - 1);
  expect(map.bottom).toBeLessThanOrEqual(card.top - 8);
});
