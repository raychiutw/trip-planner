// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_TRIPS_LIST } = require('./api-mocks');
const { layoutWidth } = require('./_helpers/layout-width');
const { openPage, settled } = require('./_helpers/page-ready');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const STOP = `/trip/${TRIP}/stop/101`;
const SIZES = [
  { name: '手機', width: 390, height: 844, pane: false },
  { name: 'iPad', width: 834, height: 1194, pane: true },
  { name: '桌機', width: 1280, height: 800, pane: true },
];

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '寬度由本檔自行設定');
  await setupApiMocks(page);
  await page.route(/maps\.googleapis\.com/, (r) => r.abort());
});

/** @param {import('@playwright/test').Page} page */
const stopPane = (page) => page.getByTestId('app-shell-sheet').getByTestId('edit-entry-page');
/** @param {import('@playwright/test').Page} page */
const main = (page) => page.getByTestId('app-shell-main');
/** @param {import('@playwright/test').Page} page */
const discard = (page) => page.getByTestId('edit-entry-page-discard');

/** @param {import('@playwright/test').Page} page */
async function openEditFromTimeline(page) {
  await openPage(page, `/trips?selected=${TRIP}`);
  const menu = page.getByTestId('timeline-rail-menu-101');
  await menu.scrollIntoViewIfNeeded();
  await settled(page);
  const top = await main(page).evaluate((el) => el.scrollTop);
  await menu.click();
  await page.getByTestId('timeline-rail-edit-101').click();
  await expect(page.getByTestId('edit-entry-page')).toBeVisible();
  return { menu, top };
}

for (const size of SIZES) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('直接打開網址：位置正確，底下是同一個行程，標題不帶行程名稱', async ({ page }) => {
      for (const [path, title] of [['edit', '編輯停留點'], ['places', '管理地點'], ['place-info?poi=101', '編輯地點資訊'], ['change-poi', '換景點'], ['move', '移動停留點'], ['copy', '複製停留點']]) {
        await page.goto(`${STOP}/${path}`);
        const dialog = page.getByRole('dialog', { name: title, exact: true });
        await expect(dialog).toBeVisible();
        await expect(page.getByRole('dialog')).toHaveCount(1);
        await expect(page.getByTestId('app-shell-sheet').getByRole('dialog')).toHaveCount(size.pane ? 1 : 0);
        await expect(main(page).getByTestId('trip-hero-trip-title')).toBeAttached();
        await dialog.evaluate((el) => Promise.all(el.getAnimations().map((x) => x.finished)));
        const b = await dialog.boundingBox();
        if (!b) throw new Error('量不到視窗');
        if (size.pane) expect(Math.abs(b.x + b.width - await layoutWidth(page))).toBeLessThanOrEqual(1);
        else expect([b.x, b.width, b.y > 0 && b.y < 80]).toEqual([0, await layoutWidth(page), true]);
      }
    });

    test('關閉後回到原本的捲動位置，焦點回到原按鈕', async ({ page }) => {
      const { menu, top } = await openEditFromTimeline(page);
      await page.getByTestId('edit-entry-manage-places').click();
      await expect(page).toHaveURL(/\/places(#|$)/);
      await page.getByTestId('edit-entry-change-poi').click();
      await page.getByTestId('change-poi-step-back').or(page.getByTestId('change-poi-step').getByRole('button', { name: '取消' })).first().click();
      await expect(page.getByTestId('edit-entry-change-poi'), '第二層返回後焦點回到原按鈕').toBeFocused();
      await page.getByTestId('edit-entry-places-back').click();
      await expect(page).toHaveURL(/\/edit(#|$)/);
      await expect(page.getByTestId('edit-entry-manage-places')).toBeFocused();
      await page.getByTestId('edit-entry-submit').click();
      await expect(page).toHaveURL(/\/trips\?selected=/);
      await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
      await expect(menu).toBeFocused();
      await settled(page);
      expect(Math.abs((await main(page).evaluate((el) => el.scrollTop)) - top)).toBeLessThanOrEqual(2);
    });

    test('瀏覽器上一頁逐層退回，最後關閉視窗', async ({ page }) => {
      await openEditFromTimeline(page);
      await page.getByTestId('edit-entry-manage-places').click();
      await page.getByTestId('edit-entry-change-poi').click();
      await expect(page.getByTestId('change-poi-step')).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(1);
      await page.goBack();
      await expect(page).toHaveURL(/\/places(#|$)/);
      await page.goBack();
      await expect(page).toHaveURL(/\/edit(#|$)/);
      await page.goBack();
      await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
      await expect(page).toHaveURL(/\/trips\?selected=/);
    });

    test('編輯地點資訊：同一個視窗推入，改過才問捨棄，存好回到管理地點', async ({ page }) => {
      /** @type {any[]} */
      const saved = [];
      await page.route(/\/entries\/101\/pois\/101$/, (r) => {
        saved.push(r.request().postDataJSON());
        return r.fulfill({ status: 200, contentType: 'application/json', body: '{"poiId":101}' });
      });
      await openEditFromTimeline(page);
      await page.getByTestId('edit-entry-manage-places').click();
      await page.getByTestId('edit-entry-place-info').click();
      await expect(page).toHaveURL(/\/place-info\?poi=101/);
      await expect(page.getByRole('dialog')).toHaveCount(1);
      await page.getByTestId('place-info-reservation').fill('已訂 11:30，4 位');
      await page.goBack();
      await expect(page).toHaveURL(/\/place-info\?poi=101/);
      await expect(discard(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await page.getByTestId('place-info-submit').click();
      await expect(page).toHaveURL(/\/places(#|$)/);
      expect(saved).toEqual([{ reservation: '已訂 11:30，4 位' }]);
      await page.goBack();
      await expect(page).toHaveURL(/\/edit(#|$)/);
    });

    test('按 ✓ 才存：改過要離開先問，按 ✓ 一次送出後關閉', async ({ page }) => {
      let fail = true;
      /** @type {any[]} */
      const saved = [];
      await page.route(/\/entries\/101$/, (r) => {
        if (r.request().method() !== 'PATCH') return r.fallback();
        saved.push(r.request().postDataJSON());
        return r.fulfill({ status: fail ? 500 : 200, contentType: 'application/json', body: '{}' });
      });
      await openEditFromTimeline(page);
      const input = page.getByTestId('edit-entry-description-input');
      await input.fill('還沒存的說明');
      await page.keyboard.press('Escape');
      await expect(discard(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(discard(page)).toHaveCount(0);
      await page.getByTestId('edit-entry-page-cancel').click();
      await expect(discard(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await page.goBack();
      await expect(discard(page)).toBeVisible();
      await expect(page).toHaveURL(/\/edit(#|$)/);
      await page.keyboard.press('Escape');
      expect(saved).toEqual([]);

      await page.getByTestId('edit-entry-submit').click();
      await expect(page.getByTestId('edit-entry-error')).toContainText('停留點沒有存到，輸入的內容還在。可以再試一次。');
      await expect(input).toHaveValue('還沒存的說明');
      fail = false;
      await page.getByTestId('edit-entry-error').getByRole('button', { name: '重試' }).click();
      await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
      await expect(page).toHaveURL(/\/trips\?selected=/);
      expect(saved).toEqual([{ description: '還沒存的說明' }, { description: '還沒存的說明' }]);
    });

    test('捨棄變更：關閉視窗，什麼都不送出', async ({ page }) => {
      let writes = 0;
      page.on('request', (r) => { if (r.method() === 'PATCH') writes += 1; });
      await openEditFromTimeline(page);
      await page.getByTestId('edit-entry-description-input').fill('不要了');
      await page.getByTestId('edit-entry-page-cancel').click();
      await discard(page).click();
      await expect(page.getByTestId('edit-entry-page')).toHaveCount(0);
      expect(writes).toBe(0);
    });

    test('改過時重新整理：瀏覽器先提醒', async ({ page }) => {
      await page.goto(`${STOP}/edit`);
      const input = page.getByTestId('edit-entry-description-input');
      await input.click();
      await input.fill('還沒存');
      const asked = page.waitForEvent('dialog');
      void page.reload().catch(() => undefined);
      const dialog = await asked;
      expect(dialog.type()).toBe('beforeunload');
      await dialog.dismiss();
      await expect(input).toHaveValue('還沒存');
    });

    test('時間在欄位下方展開；停留時間自動算出', async ({ page }) => {
      await page.goto(`${STOP}/edit`);
      await expect(page.getByTestId('edit-entry-duration')).toContainText('1 小時 30 分');
      const row = page.getByTestId('edit-entry-end-time');
      await row.getByRole('button').first().click();
      const panel = row.locator('.tp-form-picker-panel');
      await expect(panel).toBeVisible();
      const [r, p] = [await row.getByRole('button').first().boundingBox(), await panel.boundingBox()];
      expect(p && r && p.y >= r.y + r.height - 1).toBe(true);
      await panel.locator('[data-h="11"]').click();
      await panel.locator('[data-m="00"]').click();
      await expect(page.getByTestId('edit-entry-duration')).toContainText('2 小時');
    });
  });
}

test('縮放視窗：手機視窗與右欄互換時，輸入、展開的時間與推入的下一步都還在', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${STOP}/edit`);
  const input = page.getByTestId('edit-entry-description-input');
  await input.fill('改到一半');
  await page.getByTestId('edit-entry-start-time').getByRole('button').first().click();
  for (const width of [834, 1280, 390, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(input).toHaveValue('改到一半');
    await expect(page.locator('.tp-form-picker-panel')).toBeVisible();
    await expect(stopPane(page)).toHaveCount(width >= 720 ? 1 : 0);
    await expect(page.getByRole('dialog')).toHaveCount(1);
  }
  page.once('dialog', (d) => d.accept());
  await page.goto(`${STOP}/place-info?poi=101`);
  await page.getByTestId('place-info-note').fill('備註打到一半');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(stopPane(page).getByTestId('place-info-note')).toHaveValue('備註打到一半');
});

test('右欄開著時換到別的地方：改過先問，捨棄才走', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${STOP}/edit`);
  await page.getByTestId('edit-entry-description-input').fill('還沒存');
  await page.getByTestId('timeline-rail-menu-102').click();
  await page.getByTestId('timeline-rail-edit-102').click();
  await expect(discard(page)).toBeVisible();
  await expect(page).toHaveURL(/\/stop\/101\/edit(#|$)/);
  await page.keyboard.press('Escape');
  await page.getByTestId('sidebar-nav-favorites').click();
  await expect(discard(page)).toBeVisible();
  await expect(page).toHaveURL(/\/edit(#|$)/);
  await discard(page).click();
  await expect(page).toHaveURL(/\/favorites$/);
});

test('移動選了自訂時間又取消：問是否捨棄', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${STOP}/move`);
  await page.getByTestId('entry-action-day-2').click();
  await page.getByTestId('entry-action-page-cancel').click();
  await expect(page.getByTestId('entry-action-page-discard')).toBeVisible();
  await page.getByTestId('entry-action-page-discard').click();
  await expect(page).toHaveURL(/\/trips\?selected=/);
});

test('地點資訊：打完字馬上按上一頁，也會先問要不要捨棄', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1112 });
  await openPage(page, `${STOP}/places`);
  await page.getByTestId('edit-entry-place-info').click();
  await expect(page).toHaveURL(/\/place-info\?poi=101/);
  await page.getByTestId('place-info-reservation').evaluate((/** @type {HTMLInputElement} */ el) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, '已訂');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    history.back();
  });
  await expect(discard(page)).toBeVisible();
});
