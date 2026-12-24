// @ts-check
/**
 * #1559 表單頁主要動作全部放標題列 — 真瀏覽器驗證。
 * chromium（桌機寬）與 mobile-chrome（Pixel 5, 393 寬）兩個 project 都會跑：
 *   - 主要動作在標題列內、標題列 sticky、無 .tp-page-bottom-bar
 *   - 手機寬度也顯示文字 label（不 icon-only），觸控目標 ≥44px
 *   - 送出中 busy label + disabled、返回鈕同時停用
 *   - 失敗：標題列正下方 role=alert 橫幅，主要動作恢復可點
 *   - 新增與編輯行程（#1913）：視窗標題列的 ✕ 與 ✓、捨棄確認、瀏覽器上一頁、往下滑關閉
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
import { pickDate } from './_helpers/pickDate.js';

const TRIP = 'okinawa-trip-2026-Ray';

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

/** 操作頁的標題列是 StackPanelHeader（桌機中欄另有行程詳情的 TitleBar）。 */
const header = (page) => page.getByTestId('stack-panel-header').first();

async function expectHeaderAction(page, testId, labelText) {
  const btn = header(page).getByTestId(testId);
  await expect(btn).toBeVisible();
  const label = btn.locator('.tp-titlebar-action-label');
  const compact = (page.viewportSize()?.width ?? 1280) <= 760;
  if (labelText === '完成' && compact) {
    // #1877（推翻 #1559 的這一項）：手機「完成」是主色圓形打勾，可存取名稱仍是「完成」
    await expect(btn).toHaveAccessibleName('完成');
    await expect(label).toBeHidden();
  } else {
    // 其他動作（建立／儲存…）手機也要看得到文字（不是 icon-only）
    await expect(label).toBeVisible();
    await expect(label).toHaveText(labelText);
  }
  const box = await btn.boundingBox();
  expect(box && box.height).toBeGreaterThanOrEqual(44);
  expect(box && box.width).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.tp-page-bottom-bar')).toHaveCount(0);
  return btn;
}

async function openNewTrip(page) {
  await page.goto('/trips');
  await expect(page.getByTestId('trips-list-page')).toBeVisible();
  await page.getByTestId('trips-list-new-trip-titlebar').click();
  await expect(page.getByTestId('new-trip-page')).toBeVisible();
}

async function fillNewTrip(page) {
  await page.goto('/trips/new');
  await page.getByTestId('new-trip-destinations').click();
  await page.getByTestId('destination-search-input').fill('沖繩');
  await page.getByTestId('destination-result-ChIJPZ5hUjH65DQR_p_dD3CmCOo').click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await pickDate(page, 'new-trip-start-input', '2026-08-01');
  await pickDate(page, 'new-trip-end-input', '2026-08-05');
}

const discard = (page) => page.getByRole('button', { name: '捨棄變更' });

test.describe('新增行程的視窗', () => {
  test('捲到底時 ✕ 與 ✓ 仍在視窗頂端', async ({ page }) => {
    await fillNewTrip(page);
    const body = page.getByTestId('new-trip-page-body');
    const scrolled = await body.evaluate((el) => { el.scrollTop = el.scrollHeight; return el.scrollTop; });
    expect(scrolled, '內容應可捲動').toBeGreaterThan(0);
    const [sheet, submit] = [await page.getByTestId('new-trip-page').boundingBox(), await page.getByTestId('new-trip-submit').boundingBox()];
    expect(submit.y - sheet.y).toBeLessThan(40);
    await expect(page.getByTestId('new-trip-submit')).toBeEnabled();
  });

  test('送出中 ✓ 顯示進度且不能再按，✕ 停用；失敗後保留輸入、可以重試', async ({ page }) => {
    await fillNewTrip(page);
    await page.getByTestId('new-trip-title-input').fill('家庭旅行');
    let posts = 0;
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route('**/api/trips', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      posts += 1;
      await held;
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: '建立失敗：網路異常' } }) });
    });
    const submit = page.getByTestId('new-trip-submit');
    await submit.click();
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByTestId('new-trip-page-cancel')).toBeDisabled();
    await page.keyboard.press('Escape');
    release();
    await expect(page.getByTestId('new-trip-error')).toBeVisible();
    await expect(submit).toBeEnabled();
    await expect(page.getByTestId('new-trip-title-input')).toHaveValue('家庭旅行');
    await expect(page.getByTestId('new-trip-destinations')).toContainText('沖繩美麗海水族館');
    expect(posts).toBe(1);
  });

  test('改過內容：✕ 與瀏覽器上一頁都先問，點旁邊回到表單，捨棄才關', async ({ page }) => {
    await openNewTrip(page);
    await page.getByTestId('new-trip-title-input').fill('家庭旅行');
    await page.getByTestId('new-trip-page-cancel').click();
    await expect(discard(page)).toBeVisible();
    await page.getByTestId('new-trip-page-discard-scrim').click({ position: { x: 5, y: 5 } });
    await expect(discard(page)).toHaveCount(0);
    await page.goBack();
    await expect(discard(page)).toBeVisible();
    await expect(page).toHaveURL(/\/trips\/new$/);
    await expect(page.getByTestId('new-trip-title-input')).toHaveValue('家庭旅行');
    await discard(page).click();
    await expect(page.getByTestId('new-trip-page')).toHaveCount(0);
    await expect(page).toHaveURL(/\/trips$/);
  });

  test('沒改過：瀏覽器上一頁直接關閉；在下一步時上一頁先回到表單', async ({ page }) => {
    await openNewTrip(page);
    await page.getByTestId('new-trip-destinations').click();
    await expect(page.getByTestId('destination-search-input')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('destination-search-input')).toHaveCount(0);
    await expect(page.getByTestId('new-trip-page')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('new-trip-page')).toHaveCount(0);
    await expect(page.getByTestId('trips-list-page')).toBeVisible();
  });
});

test.describe('操作頁', () => {
  test('AddStopPage：完成在標題列、計數在摘要列、無取消鈕', async ({ page }) => {
    await page.goto(`/trip/${TRIP}/add-stop?day=1`);
    await expect(page.getByTestId('add-stop-page')).toBeVisible();
    await expectHeaderAction(page, 'add-stop-confirm', '完成');
    await expect(page.getByTestId('add-stop-cancel')).toHaveCount(0);
    await expect(page.locator('.tp-form-summary').getByTestId('add-stop-counter')).toContainText('已選');
  });

  test('換景點（#1915）：左 ✕ 右 ✓，沒選地點不能按', async ({ page }) => {
    await page.goto(`/trip/${TRIP}/stop/101/change-poi?mode=master`);
    const step = page.getByTestId('change-poi-step');
    await expect(step.getByTestId('change-poi-page')).toBeVisible();
    await expect(step.getByTestId('change-poi-step-back')).toHaveAccessibleName('取消');
    await expect(step.getByTestId('change-poi-submit')).toHaveAccessibleName('換景點');
    await expect(step.getByTestId('change-poi-submit')).toBeDisabled();
    await expect(page.locator('.tp-page-bottom-bar')).toHaveCount(0);
  });

  test('複製（#1915）：左 ✕ 右文字膠囊', async ({ page }) => {
    await page.goto(`/trip/${TRIP}/stop/101/copy`);
    await expect(page.getByTestId('entry-action-day-2')).toBeVisible();
    await expect(page.getByTestId('entry-action-page-cancel')).toHaveAccessibleName('取消');
    await expect(page.getByTestId('entry-action-confirm')).toHaveText('複製');
    await expect(page.locator('.tp-page-bottom-bar')).toHaveCount(0);
  });
});

test.describe('觸控', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('從標題往下滑關閉；改過內容則先問', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', '用 CDP 送觸控事件');
    const cdp = await page.context().newCDPSession(page);
    const swipeDown = async () => {
      const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y }] });
      await touch('touchStart', 40);
      for (let y = 60; y <= 260; y += 20) await touch('touchMove', y);
      await touch('touchEnd');
    };
    await openNewTrip(page);
    await page.waitForTimeout(400);
    await page.getByTestId('new-trip-title-input').fill('家庭旅行');
    await swipeDown();
    await expect(discard(page)).toBeVisible();
    await page.getByTestId('new-trip-page-discard-scrim').click({ position: { x: 5, y: 800 } });
    await page.getByTestId('new-trip-title-input').fill('');
    await swipeDown();
    await expect(page.getByTestId('new-trip-page')).toHaveCount(0);
    await expect(page).toHaveURL(/\/trips$/);
  });
});

test.describe('編輯行程的視窗', () => {
  test('疊在行程上，按 ✓ 關閉後離開 /edit', async ({ page }) => {
    await page.goto(`/trip/${TRIP}/edit`);
    await expect(page.getByTestId('edit-trip-page')).toBeVisible();
    await expect(page.getByTestId('trip-hero')).toBeAttached();
    await page.getByTestId('edit-trip-done').click();
    await expect(page.getByTestId('edit-trip-page')).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/edit$/);
  });

  test('公開與不公開都完整顯示公開範圍說明，不截斷（#1912）', async ({ page }) => {
    await page.goto(`/trip/${TRIP}/edit`);
    const toggle = page.getByRole('switch', { name: '公開行程' });
    const note = page.getByRole('group', { name: '發布' }).getByText(/任何知道網址的人都能看到完整行程，包含訂位資訊、備註與緊急聯絡人。/);
    for (const on of [false, true]) {
      await toggle.setChecked(on);
      await note.scrollIntoViewIfNeeded();
      await expect(note).toBeVisible();
      const fits = await note.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1 && box.left >= 0 && box.right <= window.innerWidth;
      });
      expect(fits).toBe(true);
    }
  });
});
