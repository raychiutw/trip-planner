// @ts-check
/**
 * QA flows E2E — 3 個核心使用者流程
 *
 * 1. 新增行程 (NewTripPage /trips/new)
 *    POST /api/trips → navigate /trips?selected=:id
 * 3. 搜尋景點加入收藏 (ExplorePage)
 *    搜尋 → 點 heart → POST /api/poi-favorites → saved view 出現
 * 4. 移除收藏 (ExplorePage saved view)
 *    切到收藏 → 勾選 → 移除 → ConfirmModal → DELETE /api/poi-favorites/:id
 *    （UI 動詞是「移除」—— 解除的是 poi_favorites 關聯，POI 仍在 universal pool；#1187。
 *     HTTP method 仍是 DELETE，testid 也仍是 favorites-delete-selected。）
 *
 * 依賴 tests/e2e/api-mocks.js 的 setupApiMocks (含 POST /api/trips mock)
 *
 * 為避免與 setupApiMocks 路由打架,本檔不另註冊 page.route。
 * 改用 page.on('request') / page.on('response') 觀察 API call。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
import { pickDate } from './_helpers/pickDate.js';

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

test.describe('QA Flow 1 — 新增行程', () => {
  test('搜尋目的地 + 填日期 + 提交 → POST /api/trips → 導向 /trips?selected=', async ({ page }) => {
    /** @type {string[]} */
    const apiPosts = [];
    page.on('request', (req) => {
      if (req.method() === 'POST' && /\/api\/trips$/.test(req.url())) {
        apiPosts.push(req.postData() ?? '');
      }
    });

    await page.goto('/trips/new');
    await expect(page.getByTestId('new-trip-page')).toBeVisible();

    // 搜尋目的地 → mock 回沖繩美麗海水族館 (place_id ChIJPZ5hUjH65DQR_p_dD3CmCOo)
    await page.getByTestId('new-trip-destinations').click();
    await page.getByTestId('destination-search-input').fill('沖繩');
    await expect(page.getByTestId('destination-results')).toBeVisible();
    await page.getByTestId('destination-result-ChIJPZ5hUjH65DQR_p_dD3CmCOo').click();
    await expect(page.getByTestId('destination-selected-ChIJPZ5hUjH65DQR_p_dD3CmCOo')).toBeVisible();
    await page.getByRole('button', { name: '返回', exact: true }).click();

    // 預設「固定日期」→ 日期在欄位下方展開
    await pickDate(page, 'new-trip-start-input', '2026-08-01');
    await pickDate(page, 'new-trip-end-input', '2026-08-05');

    // #1559：「建立」在標題列右側（底部列已退役）
    const submitBtn = page.getByTestId('new-trip-submit');
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    // 等待 navigate → /trips?selected=:id
    await page.waitForURL(/\/trips\?selected=/);
    expect(page.url()).toMatch(/selected=.+/);
    expect(apiPosts.length).toBeGreaterThanOrEqual(1);
    const body = JSON.parse(apiPosts[0]);
    expect(body.name).toBeTruthy();
    expect(body.startDate).toBe('2026-08-01');
    expect(body.endDate).toBe('2026-08-05');
    expect(body.destinations).toHaveLength(1);
  });
});

test.describe('QA Flow 3 — 搜尋景點加入收藏', () => {
  test('Explore 搜尋 → 點 heart → POST /api/poi-favorites → 切到 /favorites 看到該 POI (v2.21.0)', async ({ page }) => {
    /** @type {string[]} */
    const savedPosts = [];
    page.on('request', (req) => {
      if (req.method() === 'POST' && /\/api\/poi-favorites$/.test(req.url())) {
        savedPosts.push(req.postData() ?? '');
      }
    });

    await page.goto('/explore');
    await expect(page.getByTestId('explore-page')).toBeVisible();

    // 搜尋
    await page.getByTestId('explore-search-input').fill('沖繩');
    await page.getByTestId('explore-search-input').press('Enter');

    // mock results → place_id ChIJPZ5hUjH65DQR_p_dD3CmCOo 卡片
    const heartBtn = page.getByTestId('explore-save-btn-ChIJPZ5hUjH65DQR_p_dD3CmCOo');
    await expect(heartBtn).toBeVisible();
    await heartBtn.click();

    // POST /api/poi-favorites 應發生
    await expect.poll(() => savedPosts.length, { timeout: 5000 }).toBeGreaterThanOrEqual(1);

    // v2.33.140: ExplorePage 收藏 TitleBar action 拔除（back ← 已回 /favorites 重複入口），
    // 直接 navigate 走 URL — E2E 測 favorites 顯示，不 test 導航 UI。
    await page.goto('/favorites');
    await expect(page.getByTestId('favorites-page')).toBeVisible();
    await expect(page.getByTestId('favorites-count')).toContainText('1 個');
    await expect(page.getByText('沖繩美麗海水族館').first()).toBeVisible();
  });
});

test.describe('QA Flow 4 — 移除收藏 (v2.22.0 PoiFavoritesPage)', () => {
  test('/favorites 勾選 → 移除 → ConfirmModal 確認 → DELETE /api/poi-favorites/:id', async ({ page }) => {
    /** @type {string[]} */
    const deletes = [];
    page.on('request', (req) => {
      if (req.method() === 'DELETE' && /\/api\/poi-favorites\/\d+$/.test(req.url())) {
        deletes.push(req.url());
      }
    });

    // Step 1: 先 explore 加一個收藏
    await page.goto('/explore');
    await page.getByTestId('explore-search-input').fill('沖繩');
    await page.getByTestId('explore-search-input').press('Enter');
    await Promise.all([
      page.waitForResponse((res) => /\/api\/poi-favorites$/.test(res.url()) && res.request().method() === 'POST'),
      page.getByTestId('explore-save-btn-ChIJPZ5hUjH65DQR_p_dD3CmCOo').click(),
    ]);

    // Step 2: v2.33.140 ExplorePage 收藏 action 拔除，直接 navigate /favorites
    await page.goto('/favorites');
    await expect(page.getByTestId('favorites-page')).toBeVisible();
    await expect(page.getByTestId('favorites-count')).toContainText('1 個');

    // Step 3: 進入多選，勾選第一筆
    await page.getByTestId('favorites-more-trigger').click();
    await page.getByTestId('favorites-select-trigger').click();
    const firstCheck = page.locator('[data-testid^="favorites-check-"]').first();
    await firstCheck.check();

    // toolbar 出現「移除」button（本測試只認 testid，不綁文案 —— 文案守衛在
    // tests/unit/favorites-remove-verb.test.ts）
    const deleteBtn = page.getByTestId('favorites-delete-selected');
    await expect(deleteBtn).toBeEnabled();
    await deleteBtn.click();

    // ConfirmModal
    const confirmModal = page.getByTestId('confirm-modal');
    await expect(confirmModal).toBeVisible();
    await page.getByTestId('confirm-modal-confirm').click();

    // 等 DELETE 發出 + empty CTA 出現
    await expect.poll(() => deletes.length, { timeout: 5000 }).toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId('favorites-empty')).toBeVisible();
  });
});

test.describe('QA Flow 5 — 編輯行程 (v2.33.108 auto-save)', () => {
  test('EditTripPage 改 title + desc → debounce 800ms → PUT /api/trips/:id (auto-save)', async ({ page }) => {
    /** @type {string[]} */
    const puts = [];
    page.on('request', (req) => {
      if (req.method() === 'PUT' && /\/api\/trips\/[^/]+$/.test(req.url())) {
        puts.push(req.postData() ?? '');
      }
    });

    await page.goto('/trip/okinawa-trip-2026-Ray/edit');
    await expect(page.getByTestId('edit-trip-page')).toBeVisible();

    // v2.33.108: 移除「儲存」button，改 onChange + 800ms debounce → PUT
    const titleInput = page.getByTestId('edit-trip-title-input');
    await expect(titleInput).toBeVisible();
    await titleInput.fill('沖繩 QA test 改名');

    await page.getByTestId('edit-trip-desc-input').fill('QA spec 編輯描述');

    // 等 debounce 800ms + auto-save fire → PUT
    await expect.poll(() => puts.length, { timeout: 5000 }).toBeGreaterThanOrEqual(1);
    // Take latest PUT (multiple may fire as user types — auto-save coalesces）
    const body = JSON.parse(puts[puts.length - 1]);
    expect(body.title).toBe('沖繩 QA test 改名');
    expect(body.description).toContain('QA spec');
  });

  test('完成 button → navigate back (v2.33.108: 無 ConfirmModal — auto-save 已 commit；#1559 搬到標題列右側)', async ({ page }) => {
    await page.goto('/trip/okinawa-trip-2026-Ray/edit');
    await expect(page.getByTestId('edit-trip-page')).toBeVisible();

    // 「完成」button（等同返回；auto-save 已 commit）
    const done = page.getByTestId('edit-trip-done');
    await expect(done).toBeVisible();
    await done.click();
    // navigate occurs，URL 離開 /edit
    await expect(page).not.toHaveURL(/\/edit$/);
  });
});

test.describe('QA Flow 6 — 編輯停留點 (note inline, v2.33.108 auto-save)', () => {
  test('TimelineRail 展開 entry → 編輯備註 → onBlur → PATCH /api/trips/:id/entries/:eid/pois/:poiId (v2.43.0 per-POI 備註)', async ({ page }) => {
    /** @type {string[]} */
    const patches = [];
    page.on('request', (req) => {
      // v2.43.0 備註 cutover：note 編輯改打 per-POI 端點 /entries/:eid/pois/:masterPoiId
      // （不再是 entry-level /entries/:eid）。master poiId 取自 entry.stopPois sortOrder=1。
      if (req.method() === 'PATCH' && /\/api\/trips\/[^/]+\/entries\/\d+\/pois\/\d+$/.test(req.url())) {
        patches.push(req.url());
      }
    });

    await page.goto('/trip/okinawa-trip-2026-Ray');
    const row = page.getByTestId('timeline-rail-row-101');
    await expect(row).toBeVisible();
    await row.click();
    await expect(page.getByTestId('timeline-rail-detail-101')).toBeVisible();

    // v2.33.108: 移除「儲存」button，改 onBlur 觸發 auto-save PATCH
    await page.getByTestId('timeline-rail-note-value-101').click();
    const noteInput = page.getByTestId('timeline-rail-note-input-101');
    await expect(noteInput).toBeVisible();
    await noteInput.fill('QA spec 改的備註');
    await noteInput.blur(); // onBlur → flush autosave

    await expect.poll(() => patches.length, { timeout: 5000 }).toBeGreaterThanOrEqual(1);
    expect(patches[0]).toMatch(/\/api\/trips\/okinawa-trip-2026-Ray\/entries\/101\/pois\/\d+$/);
  });
});

test.describe('QA Flow 7 — 移動停留點 (cross-day)', () => {
  test('開 ⋯ menu → 移到其他天 → 選 day 2 → 確認 → 依開始時間排進 Day 2', async ({ page }) => {
    /** @type {Array<{url: string, body: string | null}>} */
    const patches = [];
    page.on('request', (req) => {
      if (req.method() === 'PATCH' && /\/api\/trips\/[^/]+\/entries\/batch$/.test(req.url())) {
        patches.push({ url: req.url(), body: req.postData() });
      }
    });

    await page.goto('/trip/okinawa-trip-2026-Ray');
    // rev2 Section 02：動作收進 ⋯ context menu — 先開 menu（trigger opacity 0 不擋 Playwright click）再點動作。
    await page.getByTestId('timeline-rail-menu-101').click();
    await page.getByTestId('timeline-rail-move-open-101').click();

    // navigate 到 /trip/.../stop/101/move
    await expect(page).toHaveURL(/\/trip\/okinawa-trip-2026-Ray\/stop\/101\/move/);
    await expect(page.getByTestId('entry-action-page')).toBeVisible();

    // 等 day list 載入完
    await expect(page.getByTestId('entry-action-day-2')).toBeVisible();
    await page.getByTestId('entry-action-day-2').click();
    await page.getByTestId('entry-action-confirm').click();

    await expect.poll(() => patches.length, { timeout: 5000 }).toBeGreaterThanOrEqual(1);
    const body = JSON.parse(patches[0].body || '{}');
    // v2.45.0 fix: move PATCH body uses snake_case `day_id` to match the backend
    // ALLOWED_FIELDS (functions/api/trips/[id]/entries/[eid].ts:28 + `'day_id' in body`).
    // The prior `dayId` (camelCase) was never read by the backend → move was a no-op;
    // this mock-API test asserted the broken shape and passed as a false green.
    expect(patches).toHaveLength(1);
    expect(body.updates.filter((u) => 'day_id' in u)).toEqual([{ id: 101, day_id: 2, sort_order: expect.any(Number) }]);
    expect(body.updates.map((u) => u.sort_order)).toEqual(body.updates.map((_, i) => i));
  });
});

test.describe('QA Flow 8 — 刪除停留點', () => {
  test('開 ⋯ menu → 刪除停留點 → ConfirmModal 確認 → DELETE /api/trips/:id/entries/:eid', async ({ page }) => {
    /** @type {string[]} */
    const deletes = [];
    page.on('request', (req) => {
      if (req.method() === 'DELETE' && /\/api\/trips\/[^/]+\/entries\/\d+$/.test(req.url())) {
        deletes.push(req.url());
      }
    });

    await page.goto('/trip/okinawa-trip-2026-Ray');
    // rev2 Section 02：刪除收進 ⋯ context menu — 先開 menu 再點刪除。
    await page.getByTestId('timeline-rail-menu-101').click();
    await page.getByTestId('timeline-rail-delete-101').click();

    // v2.55.x: TimelineRail 刪除改用 shared ConfirmModal（portal + --z-modal，修 2-col 遮罩被地圖蓋）
    const modal = page.getByTestId('confirm-modal');
    await expect(modal).toBeVisible();
    await page.getByTestId('confirm-modal-confirm').click();

    await expect.poll(() => deletes.length, { timeout: 5000 }).toBeGreaterThanOrEqual(1);
    expect(deletes[0]).toMatch(/\/api\/trips\/okinawa-trip-2026-Ray\/entries\/101$/);
  });
});

test.describe('QA Flow 9 — 刪除行程', () => {
  test('TripsListPage card menu → 刪除 → ConfirmModal 確認 → DELETE /api/trips/:id', async ({ page }) => {
    /** @type {string[]} */
    const deletes = [];
    page.on('request', (req) => {
      if (req.method() === 'DELETE' && /\/api\/trips\/[^/]+$/.test(req.url()) && !/\/entries\//.test(req.url())) {
        deletes.push(req.url());
      }
    });

    await page.goto('/trips');
    await expect(page.getByTestId('trips-list-page')).toBeVisible();
    await expect(page.getByTestId('trips-list-card-okinawa-trip-2026-Ray')).toBeVisible();

    // open card menu (TripCardMenu portal)
    await page.getByTestId('trip-card-menu-trigger-okinawa-trip-2026-Ray').click();
    await expect(page.getByTestId('trip-card-menu-okinawa-trip-2026-Ray')).toBeVisible();
    await page.getByTestId('trip-card-menu-delete-okinawa-trip-2026-Ray').click();

    // ConfirmModal
    await expect(page.getByTestId('confirm-modal')).toBeVisible();
    await page.getByTestId('confirm-modal-confirm').click();

    await expect.poll(() => deletes.length, { timeout: 5000 }).toBeGreaterThanOrEqual(1);
    expect(deletes[0]).toMatch(/\/api\/trips\/okinawa-trip-2026-Ray$/);
  });
});

test.describe('QA Flow 10 — 帳號頁', () => {
  test('AccountPage render hero + 5 個 row testid + 點 row 跳對應 path', async ({ page }) => {
    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toBeVisible();
    await expect(page.getByTestId('account-hero')).toBeVisible();

    // 5 rows: appearance / notifications / developer / sessions / logout
    const expectedRows = [
      'appearance',
      'notifications',
      'developer',
      'sessions',
      'logout',
    ];
    for (const key of expectedRows) {
      await expect(page.getByTestId(`account-row-${key}`)).toBeVisible();
    }

    // 「開發者選項」 to=/developer/apps (regression: AccountPage.tsx 原 to=/settings/developer-apps 404,
    // 1c15055 修。此 spec lock canonical route。)
    const devRow = page.getByTestId('account-row-developer');
    await expect(devRow).toHaveAttribute('href', '/developer/apps');
  });

  test('登出 row → 開 ConfirmModal', async ({ page }) => {
    await page.goto('/account');
    await page.getByTestId('account-row-logout').click();
    await expect(page.getByTestId('confirm-modal')).toBeVisible();
    // 不真按 confirm,避免清掉 mock session
    await page.getByTestId('confirm-modal-cancel').click();
    await expect(page.getByTestId('confirm-modal')).not.toBeVisible();
  });
});
