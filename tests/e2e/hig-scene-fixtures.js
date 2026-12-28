// @ts-check
/**
 * HIG 場景的共用資料：場景清單與 API mock。hig-scenes.spec.js（截圖與觸控目標）與
 * hig-a11y-collect.spec.js（axe、重排、鍵盤焦點的收集）共用，避免兩邊的場景清單各自過期。
 */
const { expect } = require('@playwright/test');
const { MOCK_TRIPS_LIST, MOCK_TRIP_META_OKINAWA, MOCK_DAY1_OKINAWA, stubAccessTokens, mockEmptyLedger, MOCK_LEDGER_MEMBERS } = require('./api-mocks');
const { FAKE_GOOGLE_MAPS_SCRIPT } = require('./fake-google-maps');
const { leaveUnanswered, openPage, settled } = require('./_helpers/page-ready');

const TRIP = MOCK_TRIPS_LIST[0].tripId;

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const errBody = (code, message = '') => ({ error: { code, message } });
const stubLogin = (status, code, headers = {}) => (page) =>
  page.route(/\/api\/oauth\/login$/, (r) =>
    r.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(errBody(code)) }));
const submitLogin = async (page) => {
  await page.locator('input[type=email]').fill('ray@example.com');
  await page.locator('input[type=password]').fill('wrong-password');
  await Promise.all([
    page.waitForResponse(/\/api\/oauth\/login$/),
    page.locator('button[type=submit]').click(),
  ]);
};
const INVITE = { tripId: TRIP, tripTitle: '沖繩家族之旅', invitedEmail: 'ray@example.com', role: 'member', inviterDisplayName: 'Mia', inviterEmail: 'mia@example.com', expiresAt: '2026-12-31T00:00:00Z' };
const stubInvite = (page) =>
  page.route(/\/api\/invitations(\?.*)?$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(INVITE) }));
// 真實契約：GET /api/invitations?token= 對無效／過期／已接受都回 410（functions/api/_errors.ts），
// 訊息來自 src/types/api.ts。用不存在的錯誤碼會讓頁面走到「未知錯誤→重試」分支，拍到不真實的畫面。
const stubInviteInvalid = (page) =>
  page.route(/\/api\/invitations(\?.*)?$/, (r) =>
    r.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify(errBody('INVITATION_INVALID', '邀請連結無效，請聯絡邀請者重寄')) }));
// #1567：公開分享頁讀 GET /api/share/:token，回 { meta, days, notes }（loadSharePrintData）；資料取自既有行程 mock。
const SHARE_NOTES = { flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [] };
const stubShareRead = (page) =>
  page.route(/\/api\/share\/demo-share$/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ meta: { ...MOCK_TRIP_META_OKINAWA, sharedBy: 'Ray' }, days: [MOCK_DAY1_OKINAWA], notes: SHARE_NOTES }) }));
// #1769 存取權杖的 mock 在 api-mocks（setupApiMocks 預設就掛上，設計守門與 axe 掃描也用得到）。
const stubMyBotsEmpty = async (page) => {
  await page.route(/\/api\/account\/access-tokens$/, (r) => r.fulfill(json({ accessTokens: [] })));
  await page.route(/\/api\/account\/connected-apps$/, (r) => r.fulfill(json({ apps: [] })));
};
const BOT_CONNECT = { path: '/bot/connect', stub: stubAccessTokens };
const BOT_RECREATE = { path: '/bot/connect?from=at-2', stub: stubAccessTokens };
const connectNext = (page) => page.getByTestId('connect-bot-next').click();
const connectThrough = (until, { mode = 'token' } = {}) => async (page) => {
  if (until === 'mode') return page.getByTestId(`connect-bot-mode-${mode}`).check();
  if (mode) {
    await page.getByTestId(`connect-bot-mode-${mode}`).check();
    await connectNext(page);
  }
  if (until === 'oauth' || until === 'scopes') return;
  if (until === 'scopes-write') return page.getByTestId('access-token-scope-trips:write').check();
  await connectNext(page);
  if (until === 'trips') {
    await page.getByTestId('access-token-trips-selected').check();
    return page.getByTestId(`access-token-trip-${TRIP}`).check();
  }
  await connectNext(page);
  if (until === 'details') return page.getByTestId('access-token-name').fill('家族群組 MuseBot');
  if (mode) await page.getByTestId('access-token-name').fill('家族群組 MuseBot');
  await page.getByTestId('connect-bot-create').click();
  await page.getByTestId('connect-bot-done').waitFor();
  if (until === 'revoke-old') await page.getByTestId('connect-bot-revoke-old-button').click();
};
const leaveConnect = async (page) => {
  await connectThrough('scopes-write')(page);
  await page.getByRole('button', { name: '返回上一步' }).click();
  await page.getByRole('button', { name: '取消' }).click();
};
const CLAUDE_BOT_PATH = `/bot/oauth/${encodeURIComponent('https://claude.ai/oauth/mcp-client-metadata')}`;

const EXPENSE_ID = '9b1c2d3e-0000-4000-8000-000000000001';
const expenseRow = (id, over) => ({
  id, currency: 'TWD', payerId: MOCK_LEDGER_MEMBERS[0].id, splitMethod: 'equal', category: 'food', note: null,
  splits: MOCK_LEDGER_MEMBERS.map((m) => ({ memberId: m.id })),
  createdBy: 'user-ray', updatedBy: 'user-ray', createdByBot: null, updatedByBot: null, version: 1,
  createdAt: '2026-07-02T12:00:00Z', updatedAt: '2026-07-02T12:00:00Z', ...over,
});
const stubLedgerWithExpenses = (page) => page.route(/\/api\/trips\/[^/]+\/ledger$/, (r) => {
  const tripId = decodeURIComponent(new URL(r.request().url()).pathname.split('/')[3]);
  const ledger = mockEmptyLedger(tripId);
  ledger.settings = { ...ledger.settings, version: 1 };
  ledger.members = [...ledger.members.map((m) => ({ ...m, version: 1 })), { id: '6a2f1c3e-0000-5000-8000-000000000004', name: '阿明的媽媽', userId: null, defaultIncluded: false, defaultShares: 1, sortOrder: 3, version: 1 }];
  ledger.expenses = [
    expenseRow(EXPENSE_ID, { amount: 4800, title: '海鮮丼', date: '2026-07-02' }),
    expenseRow('9b1c2d3e-0000-4000-8000-000000000002', { amount: 9600, title: '租車', date: '2026-07-03', category: 'transport', payerId: MOCK_LEDGER_MEMBERS[1].id, splitMethod: 'shares', splits: MOCK_LEDGER_MEMBERS.map((m, i) => ({ memberId: m.id, value: i === 0 ? 2 : 1 })) }),
  ];
  return r.fulfill(json(ledger));
});
const stubLedgerForSettlement = (page) => page.route(/\/api\/trips\/[^/]+\/ledger$/, (r) => {
  const tripId = decodeURIComponent(new URL(r.request().url()).pathname.split('/')[3]);
  const ledger = mockEmptyLedger(tripId);
  ledger.settings = { ...ledger.settings, travelCurrencies: ['JPY'], version: 1 };
  ledger.members = ledger.members.map((m) => ({ ...m, version: 1 }));
  ledger.expenses = [
    expenseRow(EXPENSE_ID, { currency: 'JPY', amount: 4800, title: '海鮮丼', date: '2026-07-02', payerId: MOCK_LEDGER_MEMBERS[1].id }),
    expenseRow('9b1c2d3e-0000-4000-8000-000000000002', { amount: 1800, title: '機場接送', date: '2026-07-01', category: 'transport' }),
  ];
  const repaid = (id, fromId) => ({
    id, currency: 'TWD', amount: 600, fromId, toId: MOCK_LEDGER_MEMBERS[0].id,
    date: '2026-07-03', note: null, createdBy: 'user-ray', updatedBy: 'user-ray', createdByBot: null, updatedByBot: null, version: 1,
    createdAt: '2026-07-03T12:00:00Z', updatedAt: '2026-07-03T12:00:00Z',
  });
  ledger.repayments = [repaid('9b1c2d3e-0000-4000-8000-0000000000f1', MOCK_LEDGER_MEMBERS[1].id), repaid('9b1c2d3e-0000-4000-8000-0000000000f2', MOCK_LEDGER_MEMBERS[2].id)];
  return r.fulfill(json(ledger));
});
const stubCurrencySettings = async (page) => {
  await stubLedgerForSettlement(page);
  await page.route(/\/api\/trips\/[^/]+\/expense-settings$/, (r) => {
    const tripId = decodeURIComponent(new URL(r.request().url()).pathname.split('/')[3]);
    return r.fulfill(json({ ...mockEmptyLedger(tripId).settings, travelCurrencies: ['JPY'], version: 1 }));
  });
};
const EXPENSE_PATH = `/trip/${TRIP}/expense`;
const REPAYMENT_ID = '9b1c2d3e-0000-4000-8000-0000000000f1';
const EXPENSE_SHEET = '[data-testid="expense-sheet"]';
const REPAYMENT_SHEET = '[data-testid="repayment-sheet"]';
const stubLedger = (patch) => (page) => page.route(/\/api\/trips\/[^/]+\/ledger$/, (r) => {
  const ledger = mockEmptyLedger(decodeURIComponent(new URL(r.request().url()).pathname.split('/')[3]));
  return r.fulfill(json({ ...ledger, settings: { ...ledger.settings, version: 1 }, members: ledger.members.map((m) => ({ ...m, version: 1 })), ...patch }));
});
const stubLedgerBlank = stubLedger({});
const stubLedgerSettled = stubLedger({
  expenses: [expenseRow(EXPENSE_ID, { amount: 1800, title: '機場接送', date: '2026-07-01', category: 'transport' })],
  repayments: [1, 2].map((i) => ({
    id: `9b1c2d3e-0000-4000-8000-0000000000f${i}`, currency: 'TWD', amount: 600, fromId: MOCK_LEDGER_MEMBERS[i].id, toId: MOCK_LEDGER_MEMBERS[0].id,
    date: '2026-07-03', note: null, createdBy: 'user-ray', updatedBy: 'user-ray', createdByBot: null, updatedByBot: null, version: 1,
    createdAt: '2026-07-03T12:00:00Z', updatedAt: '2026-07-03T12:00:00Z',
  })),
});
const fillExpense = (method, values) => async (page) => {
  const sheet = page.locator(EXPENSE_SHEET);
  await sheet.getByRole('textbox', { name: '金額' }).fill('4800');
  await sheet.getByRole('textbox', { name: '名稱' }).fill('海鮮丼');
  if (!method) return;
  await sheet.getByRole('radio', { name: method }).click();
  for (const [i, value] of values.entries()) await sheet.getByTestId(`expense-split-${MOCK_LEDGER_MEMBERS[i].id}`).getByRole('textbox').fill(value);
};
const openExpenseCategory = (page) => page.locator(EXPENSE_SHEET).getByTestId('expense-category').getByRole('button').click();
const discardExpense = async (page) => {
  await fillExpense()(page);
  await page.locator(EXPENSE_SHEET).getByRole('button', { name: '取消' }).click();
};
const seedConflicts = (conflicts) => async (page) => {
  await page.evaluate(async (rows) => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('tripline-offline-conflicts', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('conflicts', { keyPath: 'id', autoIncrement: true }).createIndex('accountId', 'accountId');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction(['conflicts'], 'readwrite');
        for (const c of rows) tx.objectStore('conflicts').add({ ...c, accountId: 'user-ray', createdAt: '2026-07-03T12:00:00Z' });
        tx.oncomplete = () => { req.result.close(); resolve(undefined); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, conflicts);
  await page.reload();
  await settled(page);
};
const CONFLICT_BASE = { id: EXPENSE_ID, title: '居酒屋', amount: 12000, currency: 'TWD', payerId: MOCK_LEDGER_MEMBERS[0].id, splitMethod: 'equal', splits: MOCK_LEDGER_MEMBERS.map((m) => ({ memberId: m.id })), version: 3 };
const seedExpenseConflicts = seedConflicts([
  { kind: 'stale', type: 'expense.patch', method: 'PATCH', path: `/api/trips/${TRIP}/expenses/${EXPENSE_ID}`, body: { amount: 12500, expectedVersion: 3 }, base: CONFLICT_BASE, theirs: { ...CONFLICT_BASE, amount: 13200, version: 4 }, fields: ['amount', 'currency', 'splitMethod', 'splits'] },
  { kind: 'rejected', type: 'expense.put', method: 'PUT', path: `/api/trips/${TRIP}/expenses/e2`, body: { title: '藥妝店', amount: 38000, currency: 'KRW', payerId: MOCK_LEDGER_MEMBERS[0].id, splitMethod: 'equal', splits: [{ memberId: MOCK_LEDGER_MEMBERS[0].id }] }, base: null, theirs: null, fields: [], errorCode: 'DATA_VALIDATION', reason: 'CURRENCY_NOT_ALLOWED' },
]);
const STOP_CONFLICT_BASE = { title: '首里城', start_time: '09:00', end_time: '10:30', description: '世界遺產' };
const seedStopConflicts = seedConflicts([
  { kind: 'stale', type: 'entry.update', method: 'PATCH', path: `/api/trips/${TRIP}/entries/101`, body: { start_time: '10:00', description: '先去玉陵', expectedVersion: 3 }, base: STOP_CONFLICT_BASE, theirs: { ...STOP_CONFLICT_BASE, start_time: '08:30', version: 4 }, fields: ['start_time'] },
  { kind: 'rejected', type: 'entry.update', method: 'PATCH', path: `/api/trips/${TRIP}/entries/199`, body: { description: '吃完再逛商店街' }, base: { title: '牧志公設市場' }, theirs: null, fields: [], errorCode: 'DATA_NOT_FOUND' },
]);
const showStopConflictsBanner = async (page) => {
  await seedStopConflicts(page);
  await page.getByTestId('expense-conflicts-entry').evaluate((el) => el.scrollIntoView({ block: 'center' }));
};
const openStopConflicts = async (page) => {
  await seedStopConflicts(page);
  await page.getByTestId('expense-conflicts-entry').getByRole('button', { name: '檢視' }).click();
};
const openConflicts = async (page) => {
  await seedExpenseConflicts(page);
  await page.getByTestId('expense-conflicts-entry').getByRole('button', { name: '檢視' }).click();
};

const stubTripsEmpty = (page) =>
  page.route(/\/api\/my-trips$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
const stubTripsError = (page) =>
  page.route(/\/api\/my-trips$/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(errBody('INTERNAL')) }));

// ── 彈出層場景（#1565～#1568）：每個都從使用者實際走得到的操作打開彈出層 ──
const openAccountSheet = (page) =>
  page.getByTestId('titlebar-account').filter({ visible: true }).first().click();
const SHARE_ROW = { id: 1, label: '給爸媽', visibleSections: '["flights","lodgings"]', expiresAt: null, viewCount: 3, anonymous: 0, createdBy: 'owner@example.com', createdAt: '2026-10-20T08:00:00Z', revokedAt: null };
const SHARE_ROWS = [
  SHARE_ROW,
  { ...SHARE_ROW, id: 2, label: '', visibleSections: '[]', expiresAt: Date.UTC(2026, 10, 13, 4), viewCount: 0, anonymous: 1 },
  { ...SHARE_ROW, id: 3, label: '旅行社', expiresAt: Date.UTC(2026, 10, 1, 4), viewCount: 12 },
  { ...SHARE_ROW, id: 4, label: '舊連結', viewCount: 5, revokedAt: '2026-10-25T08:00:00Z' },
];
const SHARE_CREATED = { id: 5, token: 'demo-share', url: '/s/demo-share', label: '給爸媽', visibleSections: [], expiresAt: null, anonymous: 0 };
const stubShares = (shares = SHARE_ROWS) => async (page) => {
  await freezeToday(page);
  await page.route(new RegExp(`/api/trips/${TRIP}/shares$`), (r) =>
    r.fulfill(r.request().method() === 'GET' ? json({ shares }) : json(SHARE_CREATED, 201)));
};
const newShare = (page) => page.getByTestId('share-create').click();
const pickShareDate = async (page) => {
  await newShare(page);
  await page.getByTestId('share-expiry-custom').click();
  await page.getByTestId('share-expiry-date').locator('button').first().click();
  await page.getByRole('grid').evaluate((el) => el.scrollIntoView({ block: 'center' }));
};
const createShareLink = async (page) => {
  await newShare(page);
  await page.getByTestId('share-label').fill('給爸媽');
  await page.getByTestId('share-submit').click();
};
const openShareMenu = (page) => page.getByTestId('share-menu-trigger-1').click();
const failShareRevoke = async (page) => {
  await page.route(/\/shares\/\d+/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500)));
  await openShareMenu(page);
  await page.getByTestId('share-revoke-1').click();
  await page.getByTestId('confirm-modal-confirm').click();
};
const failNoteReorder = async (page) => {
  await page.route(/\/notes\/emergency\/reorder$/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500)));
  await page.getByRole('button', { name: '拖移排序：沖繩縣警察' }).focus();
  for (const key of ['Space', 'ArrowDown', 'Space']) {
    await page.keyboard.press(key);
    await settled(page);
  }
};
const failExpenseDelete = async (page) => {
  await page.getByTestId('expense-delete').click();
  await page.evaluate(() => {
    const fail = () => { throw new DOMException('disk full', 'QuotaExceededError'); };
    IDBObjectStore.prototype.add = fail;
    IDBObjectStore.prototype.put = fail;
  });
  await page.getByTestId('confirm-modal-confirm').click();
};
const FAVORITE = { id: 8001, poiId: 1, poiName: '首里城', poiAddress: '沖繩縣那霸市首里金城町 1-2', poiType: 'attraction', favoritedAt: '2026-10-01T00:00:00Z', note: null, poiLat: 26.217, poiLng: 127.719 };
// 真實契約（functions/api/poi-favorites/[id]/add-to-trip.ts）：時段重疊回 409，body 是 { error: 'CONFLICT', conflictWith }。
const stubFavoriteConflict = async (page) => {
  await page.route(/\/api\/poi-favorites$/, (r) => r.fulfill(json([FAVORITE])));
  await page.route(/\/api\/poi-favorites\/8001\/add-to-trip$/, (r) =>
    r.fulfill(json({ error: 'CONFLICT', conflictWith: { entryId: 101, time: '09:00-10:30', title: '國際通', dayNum: 1 } }, 409)));
};
const submitFavoriteToTrip = async (page) => {
  await page.getByTestId('favorites-add-to-trip-trip').locator('button').first().click();
  await page.getByRole('option').first().click();
  // 收藏快速路徑的後端要求 startTime／endTime 必填，沒填時送出鈕停用
  for (const field of ['start', 'end']) {
    const trigger = page.getByTestId(`favorites-add-to-trip-${field}`).locator('button').first();
    await trigger.click();
    await page.locator('[data-h="10"]').click();
    await trigger.click();
    await page.locator('[data-m="00"]').click();
  }
  const submit = page.getByTestId('favorites-add-to-trip-submit');
  await expect(submit).toBeEnabled();
  await Promise.all([page.waitForResponse(/\/add-to-trip$/), submit.click()]);
};
const openRegionInput = async (page) => {
  await page.getByTestId('explore-region-pill').click();
  await page.getByTestId('explore-region-option-custom').click();
};
const DEV_APP = {
  client_id: 'tp_app', app_name: 'Travel App', client_type: 'public', app_description: '把行程同步到行事曆', app_logo_url: null, homepage_url: 'https://example.com',
  redirect_uris: ['https://example.com/auth/callback', 'http://localhost:8787/callback'], allowed_scopes: ['openid', 'profile'], status: 'active',
  created_at: '2026-09-26T00:00:00Z', updated_at: '2026-09-26T00:00:00Z',
};
const DEV_APP_EDIT = { path: '/developer/apps/tp_app/edit', scope: '[data-testid="dev-app-edit"]' };
const stubDevApp = (over = {}, write) => (page) =>
  page.route(/\/api\/dev\/apps\/tp_app$/, (r) => r.fulfill(r.request().method() === 'GET' ? json({ ...DEV_APP, ...over }) : write));
const saveDevApp = async (page, uris) => {
  await page.getByTestId('dev-app-edit-uris').fill(uris);
  await page.getByTestId('dev-app-edit-submit').click();
};
const SESSION_IPHONE = '/account/sessions/iphone';
const stubSessionRevoke = (response) => (page) =>
  page.route(/\/api\/account\/sessions\/iphone$/, (r) =>
    r.request().method() === 'DELETE' ? r.fulfill(response) : r.fallback());
const stubNoPassword = (page) =>
  page.route(/\/api\/account$/, (r) => r.fulfill(json({ hasPassword: false, tripsOwned: 2, collaboratorsAffected: 1 })));
const openSessionRevoke = (page) => page.getByTestId('session-detail-revoke').click();
const submitSessionRevoke = async (page) => {
  await openSessionRevoke(page);
  await page.getByTestId('revoke-password').fill('mock');
  await page.getByTestId('confirm-modal-confirm').click();
};
const stubLogoutFails = (page) => page.route('**/api/oauth/logout', (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500)));
// 離線狀態由 window 的 offline 事件驅動（useOnlineStatus 同時聽這個事件）；不真的斷網，避免後續請求全失敗。
// 狀態切到離線有 3 秒 debounce，之後橫幅與（TripPage 內的）離線 Toast 才出現。
const goOffline = (page) => page.evaluate(() => window.dispatchEvent(new Event('offline')));
// 離線時全域橫幅是唯一的離線提示（#1587 14，離線 Toast 不再出現）；Toast 只剩「已恢復連線」。
// 先等橫幅出現（離線 3 秒 debounce），再送 online 事件，橫幅收掉、Toast 出現。
const goOfflineThenOnline = async (page) => {
  await goOffline(page);
  await expect(page.getByTestId('server-status-banner')).toBeVisible({ timeout: 6000 });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
};
// 少於 2 字現在是欄位自己的錯誤文字（#1587 16，不再發 Toast）；error Toast 改取證「搜尋失敗」。
// 只讓 q=ab 失敗，頁面載入時的自動搜尋不受影響，Toast 才會剛好出現在這一次操作之後。
const stubSearchFails = (page) =>
  page.route(/\/api\/poi-search\?q=ab/, (r) => r.fulfill(json(errBody('INTERNAL'), 500)));
const searchFails = async (page) => {
  await page.getByTestId('explore-search-input').fill('ab');
  await page.getByTestId('explore-search-input').press('Enter');
};

// ── 認證與帳號類（#1565）：這幾頁要真的 auth client（還原登入、token 端點），走不套穿透版的另一份建置（埠 3001，見 playwright.hig-servers.js）──
const NEWAPI_ORIGIN = process.env.HIG_NEWAPI_ORIGIN || 'http://localhost:3001';
/** 場景的完整網址：newApi 場景改走真 auth 的那份建置。 */
const sceneUrl = (scene) => (scene.newApi ? NEWAPI_ORIGIN : '') + scene.path;

// ── #1566：加入行程表單與錨定選單／下拉面板 ──
const stubFavoriteList = (page) => page.route(/\/api\/poi-favorites$/, (r) => r.fulfill(json([FAVORITE])));
const DIRECT_ADD_PATH = '/add-to-trip?place_id=ChIJ_demo_shuri&name=%E9%A6%96%E9%87%8C%E5%9F%8E&lat=26.217&lng=127.719&address=%E6%B2%96%E7%B9%A9%E7%B8%A3%E9%82%A3%E9%9C%B8%E5%B8%82%E9%A6%96%E9%87%8C%E9%87%91%E5%9F%8E%E7%94%BA%201-2&category=attraction';
// 兩個行程不會自動帶入，使用者要自己選；選完才會載入天數。
const pickTripOnly = async (page) => {
  await page.getByTestId('favorites-add-to-trip-trip').locator('button').first().click();
  await page.getByRole('option').first().click();
  await expect(page.getByTestId('favorites-add-to-trip-day')).toBeVisible();
  await settled(page);
};
const openTripCardMenu = (page) => page.getByTestId(`trip-card-menu-trigger-${TRIP}`).click();
const POI_HEALTH = {
  version: 1, closed: 2, missing: 1,
  items: [
    { poi_id: 102, poi_name: '波上宮', status: 'closed', reason: 'CLOSED_PERMANENTLY' },
    { poi_id: 201, poi_name: '首里そば', status: 'closed', reason: 'CLOSED_TEMPORARILY' },
    { poi_id: 203, poi_name: '市場二樓食堂', status: 'missing', reason: 'NO_HOURS_DATA' },
  ],
};
const stubPoiHealth = ({ viewer = false, fails = false } = {}) => async (page) => {
  await page.route(new RegExp(`/api/trips/${TRIP}/health$`), (r) =>
    r.fulfill(fails ? json(errBody('SYS_INTERNAL'), 500) : json(POI_HEALTH)));
  const day1 = { ...MOCK_DAY1_OKINAWA, timeline: MOCK_DAY1_OKINAWA.timeline.map((e) => (
    e.id === 104 ? { ...e, stopPois: [...e.stopPois, { ...MOCK_DAY1_OKINAWA.timeline[0].stopPois[1], sortOrder: 3 }] } : e)) };
  await page.route(new RegExp(`/api/trips/${TRIP}/days\\?all=1$`), (r) => r.fulfill(json([day1])));
  if (viewer) {
    await page.route(/\/api\/my-trips$/, (r) =>
      r.fulfill(json(MOCK_TRIPS_LIST.map((t) => ({ ...t, role: 'viewer', ownerUserId: 'someone-else' })))));
  }
};
const HEALTH_FINDINGS = [
  { severity: 'high', dimension: 'timing', title: 'Day 3 的水族館離下一站只有 30 分', description: '停車與步行可能不夠', suggestion: '把下一站往後移 30 分鐘', actionTarget: { day: 3, entryId: 301 } },
  { severity: 'medium', dimension: 'meals', title: 'Day 1 沒有安排午餐', description: '11:30–14:30 都在景點', actionTarget: { day: 1 } },
  { severity: 'low', dimension: 'distance', title: 'Day 4 車程約 31 km', description: '這天的距離最長', actionTarget: { day: 4 } },
];
const stubHealthReport = (findings) => async (page) => {
  await stubPoiHealth()(page);
  await page.route(new RegExp(`/api/trips/${TRIP}/health-check$`), (r) => r.fulfill(json({ report: {
    tripId: TRIP, userId: 'u1', status: 'completed', findings, sourceBotName: 'MuseBot',
    createdAt: '2026-12-10 04:00:00', completedAt: '2026-12-10 04:00:00', generatedAt: '2026-12-10 04:00:00',
  } })));
};
const showPoiHealthLinks = (count, target) => async (page) => {
  const section = page.getByTestId('ai-health-poi');
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByRole('link')).toHaveCount(count);
  if (target) await expect(section.locator(`a[href*="${target}"]`)).toHaveCount(count);
};
const openTripActionsMenu = (page) => page.getByTestId('trips-embedded-menu-trigger').click();
const downloadPdfWithoutNotes = async (page) => {
  await page.route(/\/api\/trips\/[^/]+\/notes$/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500)));
  await openTripActionsMenu(page);
  await page.getByTestId(`trip-embedded-menu-pdf-${TRIP}`).click();
  await page.locator('.tp-toast-action').waitFor({ timeout: 20_000 });
};
const openRailRowMenu = (page) => page.locator('[data-testid^="timeline-rail-menu-"]').first().click();
const holdOn = (testId, menu) => async (page) => {
  const target = page.getByTestId(testId);
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  const touch = { pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: box.x + 60, clientY: box.y + 20 };
  await target.dispatchEvent('pointerdown', touch);
  await expect(page.locator(menu)).toBeVisible();
  const { pathname, search } = new URL(page.url());
  await target.dispatchEvent('pointerup', touch);
  await target.dispatchEvent('click');
  await expect(page.locator(menu)).toBeVisible();
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(pathname + search);
};
const asViewer = (page) => page.route(/\/api\/my-trips$/, (r) =>
  r.fulfill(json(MOCK_TRIPS_LIST.map((t) => ({ ...t, role: 'viewer', ownerUserId: 'someone-else' })))));
const startSort = async (page) => {
  await openTripActionsMenu(page);
  await page.getByRole('menuitem', { name: '調整順序' }).click();
  await expect(page.locator('.tp-rail-menu:popover-open')).toHaveCount(0);
  for (const id of [101, 201]) await expect(page.getByTestId(`timeline-rail-grip-${id}`)).toBeVisible();
  await expect(page.locator('.tp-rail-menu-trigger, [data-testid="travel-pill"]')).toHaveCount(0);
};
const stubFullStop = async (page) => {
  const [first, ...rest] = MOCK_DAY1_OKINAWA.timeline;
  const [master, ...alternates] = first.stopPois;
  const location = { name: '首里城', lat: 26.217, lng: 127.7195 };
  const day1 = { ...MOCK_DAY1_OKINAWA, timeline: [
    { ...first, startTime: '09:00', endTime: '10:30', stopPois: [{ ...master, hours: '08:30-18:00', price: '¥400', reservation: '線上購票，現場換票', note: '建議早上前往避開人潮', location }, ...alternates] },
    ...rest,
  ] };
  await page.route(new RegExp(`/api/trips/${TRIP}/days\\?all=1$`), (r) => r.fulfill(json([day1])));
  await page.route(new RegExp(`/api/trips/${TRIP}/days/1$`), (r) => r.fulfill(json(day1)));
};
const showStopCard = async (page) => {
  await page.getByTestId('timeline-rail-toggle-101').click();
  const card = page.getByTestId('timeline-rail-card-101');
  await expect(card.getByTestId('timeline-rail-reservation-101')).toBeVisible();
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await settled(page);
};
const editStopTime = async (page) => {
  await page.getByTestId('timeline-rail-time-chip-101').click();
  await page.getByRole('button', { name: '10:30，結束時間' }).click();
  await page.getByTestId('timeline-rail-card-101').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(page.locator('.tp-time-cell[data-h="10"]')).toBeInViewport();
};
const failStopNote = async (page) => {
  await page.route(/\/entries\/101\/pois\/\d+$/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500)));
  await showStopCard(page);
  await page.getByTestId('timeline-rail-note-value-101').click();
  await page.getByTestId('timeline-rail-note-input-101').fill('改走小路');
  await page.getByTestId('timeline-rail-note-close-101').click();
  await settled(page);
};
const LONG_PLACE = '國營沖繩記念公園（海洋博公園）沖繩美麗海水族館黑潮之海展望區';
const replaceStopWhileNoting = (place = '玉陵') => async (page) => {
  const [first, ...rest] = MOCK_DAY1_OKINAWA.timeline;
  const master = { ...first.stopPois[0], poiId: 999, name: place, note: '參觀約 40 分鐘', version: 1 };
  const replaced = { ...first, displayTitle: place, startTime: '09:00', endTime: '10:30', note: master.note, master, stopPois: [master] };
  const day1 = { ...MOCK_DAY1_OKINAWA, timeline: [replaced, ...rest] };
  await showStopCard(page);
  await page.getByTestId('timeline-rail-note-value-101').click();
  await page.route(new RegExp(`/api/trips/${TRIP}/days\\?all=1$`), (r) => r.fulfill(json([day1])));
  await page.route(new RegExp(`/api/trips/${TRIP}/days/1$`), (r) => r.fulfill(json(day1)));
  await page.route(/\/entries\/101$/, (r) => r.fulfill(json(replaced)));
  await page.route(/\/entries\/101\/pois\/\d+$/, (r) => r.fulfill(json(errBody('DATA_NOT_FOUND'), 404)));
  await page.getByTestId('timeline-rail-note-input-101').fill('改走小路，傍晚前回到停車場');
  await page.getByTestId('timeline-rail-note-close-101').click();
  await page.getByTestId('timeline-rail-note-replaced-101').waitFor();
  await page.getByTestId('timeline-rail-card-101').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await settled(page);
};
const askToReplaceNote = async (page) => {
  await replaceStopWhileNoting()(page);
  await page.getByRole('button', { name: '存到玉陵' }).click();
  await page.getByTestId('confirm-modal').waitFor();
  await settled(page, { skipMotion: true });
};
const stubLongStop = async (page) => {
  const [first, ...rest] = MOCK_DAY1_OKINAWA.timeline;
  const [master] = first.stopPois;
  const day1 = { ...MOCK_DAY1_OKINAWA, timeline: [{ ...first, displayTitle: LONG_PLACE, startTime: '09:00', endTime: '10:30', stopPois: [{ ...master, name: LONG_PLACE, reservation: '線上購票', note: '建議早上前往避開人潮' }] }, ...rest] };
  await page.route(new RegExp(`/api/trips/${TRIP}/days\\?all=1$`), (r) => r.fulfill(json([day1])));
  await page.route(new RegExp(`/api/trips/${TRIP}/days/1$`), (r) => r.fulfill(json(day1)));
};
const failStopTime = (status, code) => async (page) => {
  await page.route(/\/entries\/101$/, (r) => (r.request().method() === 'PATCH'
    ? r.fulfill(json(errBody(code), status))
    : r.fulfill(json({ id: 101, version: 9, startTime: '09:00', endTime: '12:00' }))));
  await page.getByTestId('timeline-rail-time-chip-101').click();
  await page.getByRole('button', { name: '10:30，結束時間' }).click();
  await page.locator('.tp-time-cell[data-h="11"]').click();
};
const clashStopTime = async (page) => {
  await failStopTime(409, 'STALE_ENTRY')(page);
  await page.getByRole('group', { name: '起訖時間' }).getByRole('button', { name: '完成' }).click();
  await settled(page);
};
const leaveUnsavedStop = async (page) => {
  await failStopTime(500, 'SYS_INTERNAL')(page);
  await page.getByRole('link', { name: '分帳' }).click();
  await page.getByRole('button', { name: '回去處理' }).waitFor();
};
const failNextPageUnsaved = async (page) => {
  await page.route(/ExpensePage[^/]*\.(tsx|js)/, (r) => r.abort());
  await failStopTime(500, 'SYS_INTERNAL')(page);
  await page.route(/\/entries\/101$/, async (r) => {
    if (r.request().method() !== 'PATCH') return r.fallback();
    await page.waitForURL(/\/expense/);
    return r.fulfill(json(errBody('SYS_INTERNAL'), 500));
  });
  const showSidebar = page.getByTestId('sidebar-toggle-float');
  if (await showSidebar.isVisible()) await showSidebar.click();
  await page.getByRole('link', { name: '分帳' }).click();
  await page.getByTestId('reload-to-continue').getByRole('button', { name: '回去處理' }).waitFor();
};
const openTripSelect = (page) => page.getByTestId('favorites-add-to-trip-trip').locator('button').first().click();
// 日期面板的格子標籤帶著星期與月份，固定「今天」才能讓違規清單穩定（否則每天都變）。
const freezeToday = (page) => page.clock.setFixedTime(new Date('2026-11-06T12:00:00Z'));
const NEW_TRIP = '[data-testid="new-trip-page"]';
const EDIT_TRIP = '[data-testid="edit-trip-page"]';
const AUDIT_ROWS = [
  { id: 4, tableName: 'trip_entries', action: 'update', changedBy: '小美', createdAt: '2026-11-06T06:20:00Z', diffJson: JSON.stringify({ end_time: { old: '12:30', new: '13:00' }, note: { old: '先看正殿', new: '先看正殿，再走石板路，傍晚前回到停車場' } }) },
  { id: 3, tableName: 'trip_permissions', action: 'insert', changedBy: 'Ray', createdAt: '2026-11-06T05:05:00Z', diffJson: JSON.stringify({ role: 'member' }) },
  { id: 2, tableName: 'trip_entries', action: 'delete', changedBy: '阿哲', createdAt: '2026-11-05T09:40:00Z', snapshot: JSON.stringify({ title: '舊海軍壕', day_num: 2, start_time: '15:00' }) },
  { id: 1, tableName: 'trips', action: 'insert', changedBy: null, createdAt: '2026-11-01T03:00:00Z' },
].map((r) => ({ tripId: TRIP, recordId: 101, changedByUserId: null, diffJson: null, snapshot: null, companionFailureReason: null, ...r }));
const AUDIT = new RegExp(`/api/trips/${TRIP}/audit\\?limit=50$`);
const stubAudit = (reply) => async (page) => {
  await page.clock.setFixedTime(new Date('2026-11-06T08:00:00Z'));
  await page.route(AUDIT, (r) => r.fulfill(reply));
};
const auditKeepsLoading = async (page) => {
  await page.route(AUDIT, leaveUnanswered);
  await page.getByRole('button', { name: '重試' }).click();
};
const NO_ROLLBACK = { selector: '[data-testid="trip-history-page"] :text("還原")', why: '異動紀錄只能檢視，不該有還原' };
const HUMAN_NOTE = { origin: 'human', managedBy: 'human', botName: null, botWrittenAt: null, version: 0 };
const NOTES = {
  flights: [
    { id: 1, sortOrder: 0, airline: '全日空', flightNo: 'NH1863', cabinClass: '經濟艙', departAirport: '東京羽田', arriveAirport: '那霸', departAt: '2026-07-01T08:20', arriveAt: '2026-07-01T11:00', note: '第二航廈報到，提早 2 小時到', ...HUMAN_NOTE },
    { id: 2, sortOrder: 1, airline: '全日空', flightNo: 'NH1864', cabinClass: '', departAirport: '那霸', arriveAirport: '東京羽田', departAt: '2026-07-05T12:00', arriveAt: '2026-07-05T14:30', note: '', ...HUMAN_NOTE },
  ],
  lodgings: [{ id: 1, sortOrder: 0, name: '海之家飯店', address: '沖繩縣國頭郡恩納村 1-2-3', checkInAt: '2026-07-01T15:00', checkOutAt: '2026-07-03T11:00', bookingNo: 'BK-7281', phone: '098-000-0000', note: '', ...HUMAN_NOTE }],
  reservations: [{ id: 1, sortOrder: 0, kind: 'transport', title: '租車取車', reservedAt: '2026-07-01T10:30', partySize: 4, reservationNo: 'R-7788', phone: '', note: '那霸機場店', ...HUMAN_NOTE }],
  pretripNotes: [
    { id: 1, sortOrder: 0, section: '證件', title: '帶駕照日文譯本', content: '租車時要出示，正本和影本各一份。', ...HUMAN_NOTE, origin: 'ai', managedBy: 'ai', botName: 'MuseBot', botWrittenAt: '2026-12-10 04:00:00' },
    { id: 2, sortOrder: 1, section: '', title: '先下載離線地圖', content: '北部山區收訊不好', ...HUMAN_NOTE, origin: 'ai' },
  ],
  emergencyContacts: [
    { id: 1, sortOrder: 0, kind: 'police', name: '沖繩縣警察', relationship: '報案', phone: '110', email: '', ...HUMAN_NOTE },
    { id: 2, sortOrder: 1, kind: 'personal', name: '小美', relationship: '姊姊', phone: '0912-000-000', email: '', ...HUMAN_NOTE },
  ],
};
const NOTE_SHEET = '[data-testid="note-sheet"]';
const openNote = (id) => (page) => page.getByTestId(`note-open-${id}`).click();
const addNote = (page) => page.getByTestId('note-add').click();
const stubNotesEmpty = (page) => page.route(new RegExp(`/api/trips/${TRIP}/notes$`), (r) =>
  r.fulfill(json({ flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [] })));
const openNoteCalendar = async (page) => {
  await openNote(1)(page);
  await page.getByTestId('note-field-departAt-date').getByRole('button').first().click();
};
const openNoteClock = async (page) => {
  await openNote(1)(page);
  await page.getByTestId('note-field-departAt-time').getByRole('button').first().click();
};
const discardNote = async (page) => {
  await openNote(1)(page);
  await page.getByTestId('note-field-cabinClass').fill('商務艙');
  await page.getByTestId('note-sheet-cancel').click();
};
const deleteNoteAsk = async (page) => {
  await openNote(1)(page);
  await page.getByTestId('note-delete').click();
};
const failNoteSave = async (page) => {
  await openNote(1)(page);
  await page.getByTestId('note-field-cabinClass').fill('商務艙');
  await page.getByTestId('note-submit').click();
};
const TRAVEL_SHEET = '[data-testid="travel-pill-dialog"]';
const openTravel = (page) => page.getByTestId('travel-pill').first().click();
const openTravelManual = async (page) => {
  await openTravel(page);
  await page.getByTestId('travel-manual').click();
  await page.getByTestId('travel-min-input').fill('0');
};
const openTravelOther = async (page) => {
  await openTravel(page);
  await page.getByTestId('travel-method-other').click();
  await page.getByTestId('travel-other-name').fill('渡輪');
};
const discardTravel = async (page) => {
  await openTravelOther(page);
  await page.getByTestId('travel-pill-dialog-cancel').click();
};
const failTravel = async (page) => {
  await openTravel(page);
  await page.getByTestId('travel-method-walking').click();
  await page.getByTestId('travel-submit').click();
};

const STOP = `/trip/${TRIP}/stop/101`;
const EDIT_STOP = '[data-testid="edit-entry-page"]';
const MOVE_STOP = '[data-testid="entry-action-page"]';
const SHEET = ['mobile', 'pad-portrait', 'desktop'];
const EVERY = ['mobile', 'pad-portrait', 'pad-landscape', 'desktop'];
const typeSearch = (text) => async (page) => {
  await page.locator('[data-shortcut="search"]').first().waitFor({ state: 'attached' });
  await page.keyboard.press('Alt+Meta+f');
  await expect(page.locator('.tp-search-input:focus')).toBeVisible();
  await settled(page);
  await page.keyboard.type(text);
};
const stubManyTrips = (page) =>
  page.route(/\/api\/my-trips$/, (r) => r.fulfill(json([
    ...MOCK_TRIPS_LIST.map((t, i) => ({ ...t, startDate: i ? '2026-08-14' : '2026-07-01', endDate: i ? '2026-08-16' : '2026-07-05' })),
    ...['京都賞楓', '北海道自駕', '首爾美食', '曼谷週末', '台南小旅行', '東京跨年', '福岡家族旅行', '花蓮三日'].map((name, i) => ({ ...MOCK_TRIPS_LIST[0], tripId: `demo-trip-${i}`, name, title: name, totalDays: i + 2, startDate: `2026-${String(i + 2).padStart(2, '0')}-10`, endDate: `2026-${String(i + 2).padStart(2, '0')}-${11 + i}`, role: i % 3 === 0 ? 'member' : 'owner' })),
  ])));
const longTripTitle = (page) => page.route(/\/api\/my-trips$/, (r) => r.fulfill(json(
  MOCK_TRIPS_LIST.map((t, i) => (i === 0 ? { ...t, title: '2027 圓夢之旅～滑雪藏王樹冰與銀山溫泉八天七夜大冒險' } : t)),
)));
const collapseTripTitle = async (page) => {
  await page.evaluate(() => { window.scrollBy(0, 900); document.querySelector('.app-shell-main')?.scrollBy(0, 900); });
  await page.locator('[data-testid="titlebar"][data-collapsed="true"]').waitFor();
};
const openTripSwitcher = (page) => page.getByTestId('map-trip-title').click();
const searchTripSwitcher = async (page) => {
  await page.getByTestId('map-trip-title').click();
  await page.getByTestId('map-trip-search').hover();
  await page.getByTestId('map-trip-search').fill('東京');
};
const filterFavorites = async (page) => {
  await page.getByTestId('favorites-more-trigger').click();
  await page.getByTestId('favorites-sort-oldest').click();
  const phone = await page.getByTestId('favorites-filter-titlebar').isVisible();
  if (phone) await page.getByTestId('favorites-filter-titlebar').click();
  await page.getByTestId('favorites-type-attraction').click();
  if (phone) await page.getByTestId('favorites-filter-apply').click();
  await expect(page.getByTestId('favorites-filter-sheet')).toHaveCount(0);
  await typeSearch('首里')(page);
};
const FAVORITE_ROWS = [
  { ...FAVORITE, poiRating: 4.5, usages: [{ tripId: TRIP, tripName: '沖繩', dayNum: 1, dayDate: null, entryId: 1 }] },
  { ...FAVORITE, id: 8002, poiId: 2, poiName: '暖暮拉麵 牧志店', poiAddress: '沖繩縣那霸市牧志 2-16-10', poiType: 'restaurant', favoritedAt: '2026-10-05T00:00:00Z', note: '人多時要排隊，先抽號碼牌' },
  { ...FAVORITE, id: 8003, poiId: 3, poiName: '海之家飯店', poiAddress: '沖繩縣中頭郡北谷町', poiType: 'hotel', favoritedAt: '2026-10-04T00:00:00Z' },
  { ...FAVORITE, id: 8004, poiId: 4, poiName: '淺草寺', poiAddress: '東京都台東區淺草 2-3-1', favoritedAt: '2026-10-03T00:00:00Z' },
  { ...FAVORITE, id: 8005, poiId: 5, poiName: '第一牧志公設市場', poiAddress: null, poiType: 'shopping', favoritedAt: '2026-10-02T00:00:00Z' },
];
const stubFavorites = (page) => page.route(/\/api\/poi-favorites$/, (r) => r.fulfill(json(FAVORITE_ROWS)));
const stubManyFavorites = (page) => page.route(/\/api\/poi-favorites$/, (r) =>
  r.fulfill(json(Array.from({ length: 241 }, (_, i) => ({ ...FAVORITE_ROWS[i % 5], id: 9001 + i, poiName: `${FAVORITE_ROWS[i % 5].poiName} ${i + 1}` })))));
const lastFavoritesPage = async (page) => {
  for (let i = 0; i < 10; i++) await page.getByRole('button', { name: '下一頁' }).click();
  await expect(page.getByTestId('favorites-page-summary')).toContainText('第 11 / 11 頁');
};
const selectFavorites = async (page) => {
  await page.getByTestId('favorites-more-8001').click();
  await page.getByTestId('favorites-menu-select-8001').click();
  await page.getByTestId('favorites-check-8003').check();
  await expect(page.getByTestId('favorites-toolbar')).toContainText('已選 2 個');
};
const openFavoritesFilter = async (page) => {
  await page.getByTestId('favorites-filter-titlebar').click();
  await page.getByTestId('favorites-type-attraction').click();
};
const PAD = ['pad-portrait', 'pad-landscape'];
const pickDestination = async (page) => {
  await page.getByTestId('new-trip-destinations').click();
  await page.getByTestId('destination-search-input').fill('沖繩');
  await page.getByTestId('destination-result-ChIJPZ5hUjH65DQR_p_dD3CmCOo').click();
};
const fillNewTrip = async (page) => {
  await pickDestination(page);
  await page.getByRole('button', { name: '返回' }).click();
  await page.getByTestId('new-trip-date-mode-flexible').click();
};
const submitNewTrip = (reply) => async (page) => {
  await page.route(/\/api\/trips$/, (r) => (r.request().method() === 'POST' ? reply(r) : r.fallback()));
  await fillNewTrip(page);
  await page.getByTestId('new-trip-submit').click();
};
const expandStartDate = (page) => page.getByTestId('new-trip-start-input').getByRole('button').first().click();
const discardNewTrip = async (page) => {
  await page.getByTestId('new-trip-title-input').fill('家庭旅行');
  await page.getByTestId('new-trip-page-cancel').click();
};
const openTripCurrencies = (page) => page.getByTestId('edit-trip-currencies').click();
const draftTrip = async (page) => {
  await page.route(new RegExp(`/api/trips/${TRIP}$`), (r) => (r.request().method() === 'GET'
    ? r.fulfill(json({ id: TRIP, title: '2026 沖繩自駕五日遊', description: '', countries: 'JP,KR', destinationCountries: 'JP', published: 0, lang: 'zh-TW', destinations: [{ destOrder: 1, name: '那霸', country: 'JP' }] }))
    : r.fallback()));
};
const openTripCountries = async (page) => {
  await page.getByTestId('edit-trip-countries').click();
  await page.getByTestId('trip-country-pick').click();
};
const confirmPublish = (page) => page.getByTestId('edit-trip-published').click();
const expandStopStart = (page) => page.getByTestId('edit-entry-start-time').getByRole('button').first().click();
const openStopPlaceMenu = async (page) => {
  await page.getByTestId('edit-entry-alt-more-201').click();
  await page.locator('[role="menu"].tp-rail-menu:popover-open').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
};
const overtakeStop = (page) => {
  let overtaken = false;
  const { id, master, stopPois } = MOCK_DAY1_OKINAWA.timeline[0];
  return page.route(/\/entries\/101$/, (r) => {
    if (r.request().method() === 'PATCH') { overtaken = true; return r.fulfill(json(errBody('STALE_ENTRY'), 409)); }
    return r.fulfill(json({ id, dayId: MOCK_DAY1_OKINAWA.id, startTime: '09:00', endTime: '10:30', description: overtaken ? '旅伴剛改過的說明' : '世界遺產', master, alternates: stopPois.filter((p) => p.sortOrder > 1), version: overtaken ? 2 : 1 }));
  });
};
const overwriteStop = async (page) => {
  await page.getByTestId('edit-entry-description-input').fill('我改的說明');
  await page.getByTestId('edit-entry-submit').click();
};
const discardStopChanges = async (page) => {
  await page.getByTestId('edit-entry-description-input').fill('改到一半的說明');
  await page.getByTestId('edit-entry-page-cancel').click();
};
const pickCustomMoveTime = async (page) => {
  await page.getByTestId('entry-action-slot-custom').check({ force: true });
  await page.getByTestId('entry-action-custom-start').getByRole('button').first().click();
};
const openTimePicker = async (page) => {
  await pickTripOnly(page);
  await page.getByTestId('favorites-add-to-trip-start').locator('button').first().click();
};

/**
 * 把登入憑證種進 IndexedDB（結構照 src/lib/auth/storage.ts：db tripline-auth、store kv）。
 * 先開一頁空白文件（只為了取得同源的 IndexedDB，不載入 app，避免 app 搶先讀寫），種完再由場景自己 goto。
 */
const seedNewApiAuth = async (page) => {
  await page.route(`${NEWAPI_ORIGIN}/__seed`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>seed</title>' }));
  await page.goto(`${NEWAPI_ORIGIN}/__seed`);
  await page.evaluate(async () => {
    const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('tripline-auth', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      store.put('rt-demo', 'refreshToken');
      store.put(keyPair, 'keyPair');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
};
// refresh 換 token：只要形狀對（DPoP 綁定），proof 由頁面真的簽出來，mock 不驗。
const stubNewApiToken = (page) =>
  page.route(/\/api\/oauth\/token$/, (r) =>
    r.fulfill(json({ access_token: 'at-demo', refresh_token: 'rt-demo-next', token_type: 'DPoP' })));
const stubNewApiSession = async (page) => {
  await stubNewApiToken(page);
  await seedNewApiAuth(page);
};
// 真實契約：GET /api/account 的 hasPassword 決定變更密碼頁能不能進（進不去會被導回帳號頁）。
const stubChangePassword = (reply) => async (page) => {
  await stubNewApiSession(page);
  await page.route(/\/api\/account$/, (r) =>
    r.fulfill(json({ hasPassword: true, tripsOwned: 2, collaboratorsAffected: 1 })));
  if (reply) await page.route(/\/api\/account\/password$/, (r) => (r.request().method() === 'POST' ? r.fulfill(reply) : r.fallback()));
};
const CHANGE_PASSWORD = { path: '/account/password', newApi: true };
const AUTHORIZE = { path: '/oauth/authorize?request_id=hig-demo-request', newApi: true };
const CURRENT_PW = 'old-password-1';
const fillPasswords = async (page, current, next) => {
  await page.getByTestId('change-password-current').fill(current);
  await page.getByTestId('change-password-new').fill(next);
};
const submitPasswordChange = async (page) => {
  await fillPasswords(page, CURRENT_PW, 'new-password-123');
  await Promise.all([page.waitForResponse(/\/api\/account\/password$/), page.getByTestId('change-password-submit').click()]);
};
// 本地規則（過短、與目前相同）要離開新密碼欄位才顯示；把焦點移回目前密碼欄就是離開。
const leaveNewPassword = (page) => page.getByTestId('change-password-current').focus();
const pwError = (code, message, status, headers = {}) => ({ ...json(errBody(code, message), status), headers });
const AUTHORIZE_REQUEST = { client: { app_name: 'Tripline iOS' }, scopes: ['openid', 'profile', 'email', 'offline_access', 'trips:read', 'trips:write'] };
// signedIn=false：沒有任何本機憑證 → 還原不到登入 → 顯示登入表單；請求本身仍要讀得到（頁面先讀請求再看登入狀態是在還原之後）。
const stubAuthorizeRequest = (signedIn) => async (page) => {
  await (signedIn ? stubNewApiSession(page) : stubNewApiToken(page));
  await page.route(/\/api\/oauth\/authorize\/requests\/hig-demo-request$/, (r) => r.fulfill(json(AUTHORIZE_REQUEST)));
};
// MCP OAuth client（第三方工具，#1775）：兩步驟同意頁。回應形狀同契約 OauthMisc_AuthRequestInfo。
const MCP_AUTHORIZE_REQUEST = (localhost) => ({
  client: { client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata', app_name: 'Claude', kind: 'mcp_oauth' },
  scopes: ['trips:read', 'trips:write', 'favorites:read'],
  redirect_host: localhost ? 'localhost:6274' : 'claude.ai',
  localhost_redirect: localhost,
  mcp: { resource: 'https://api.example.test/mcp', requested_scopes: ['trips:write', 'favorites:read'], trip_range: { kind: 'all' } },
  needs_consent: true, expires_at: '2099-01-01T00:00:00.000Z', from_app: false, biometric_hint: null,
});
const stubMcpAuthorizeRequest = (localhost = false) => async (page) => {
  await stubNewApiSession(page);
  await page.route(/\/api\/oauth\/authorize\/requests\/hig-demo-request$/, (r) => r.fulfill(json(MCP_AUTHORIZE_REQUEST(localhost))));
  await page.route(/\/api\/my-trips$/, (r) => r.fulfill(json(MOCK_TRIPS_LIST)));
};
const mcpStep2Selected = async (page) => {
  await page.getByTestId('authz-next').click();
  await page.getByRole('radio', { name: /指定行程/ }).check();
  await page.getByTestId('authz-trip-list').locator('input[type=checkbox]').first().waitFor();
};
const stubAuthorizeLoginFails = async (page) => {
  await stubAuthorizeRequest(false)(page);
  await page.route(/\/api\/oauth\/login$/, (r) => r.fulfill(json(errBody('LOGIN_INVALID'), 401)));
};
const submitAuthorizeLogin = async (page) => {
  await page.getByTestId('authz-email').fill('ray@example.com');
  await page.getByTestId('authz-password').fill('wrong-password');
  await Promise.all([page.waitForResponse(/\/api\/oauth\/login$/), page.getByTestId('authz-login-submit').click()]);
};
const stubClientInfo = (page) =>
  page.route(/\/api\/oauth\/client-info\?/, (r) =>
    r.fulfill(json({ app_name: 'Travel Planner Mobile', app_description: null, app_logo_url: null, homepage_url: null })));
const CONSENT_QUERY = 'client_id=tp_app&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcb&state=demo&response_type=code&code_challenge=abc&code_challenge_method=S256';

const NEARBY_DAYS = [
  [['那霸機場', 26.2065, 127.6465], ['國際通', 26.2155, 127.6855], ['第一牧志公設市場', 26.2146, 127.6884], ['首里城公園', 26.217, 127.7195]],
  [['美國村', 26.316, 127.757], ['美國村拉麵', 26.316, 127.757], ['日落海灘', 26.3135, 127.7545], ['北谷飯店', 26.316, 127.757], ['宮城海岸', 26.3185, 127.7535]],
  [['沖繩美麗海水族館', 26.694, 127.878], ['備瀨福木林道', 26.701, 127.879]],
  [['萬座毛', 26.505, 127.85]],
  [['那霸機場', 26.2065, 127.6465]],
].map((stops, d) => ({
  ...MOCK_DAY1_OKINAWA,
  id: d + 1, dayNum: d + 1, date: `2026-07-0${d + 1}`,
  timeline: stops.map(([name, lat, lng], i) => ({
    ...MOCK_DAY1_OKINAWA.timeline[0],
    id: (d + 1) * 100 + i, dayId: d + 1, sortOrder: i, title: name, travel: null,
    stopPois: [{ poiId: (d + 1) * 1000 + i, sortOrder: 1, type: 'attraction', name, lat, lng }],
  })),
}));
const stubNearbyStops = async (page) => {
  await page.route(new RegExp(`/api/trips/${TRIP}/days(/\\d+)?(\\?.*)?$`), (r) => {
    const num = /days\/(\d+)/.exec(r.request().url())?.[1];
    return r.fulfill(json(num ? NEARBY_DAYS[Number(num) - 1] : NEARBY_DAYS));
  });
  await page.route('**/api/route?**', (r) => {
    const q = new URL(r.request().url()).searchParams;
    const at = (key) => q.get(key).split(',').map(Number).reverse();
    return r.fulfill(json({ polyline: [at('from'), at('to')], duration: 600, distance: 5000 }));
  });
  await page.route(/maps\.googleapis\.com\/maps\/api\/js/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE_MAPS_SCRIPT }));
};
const ADD_STOP = '[data-testid="add-stop-page"]';
const STOP_PLACES = [
  { place_id: 'p1', name: '淺草寺', address: '東京都台東區淺草 2-3-1', lat: 35.7148, lng: 139.7967, category: 'buddhist_temple' },
  { place_id: 'p2', name: '一蘭拉麵 新宿店', address: '東京都新宿區新宿 3-34-11', lat: 35.6917, lng: 139.7022, category: 'ramen_restaurant' },
];
const STOP_FAVORITES = [
  { id: 9, poiId: 321, poiName: '首里城', poiAddress: '那霸市首里金城町 1-2', poiLat: 26.217, poiLng: 127.719, poiType: 'attraction' },
  { id: 10, poiId: 322, poiName: '暖暮拉麵 那霸牧志店', poiAddress: '那霸市牧志 2-16-10', poiLat: 26.2155, poiLng: 127.6897, poiType: 'restaurant' },
];
const stubAddStop = async (page) => {
  await page.route(/\/api\/poi-search/, (r) => r.fulfill(json({ results: STOP_PLACES })));
  await page.route(/\/api\/poi-favorites$/, (r) => r.fulfill(json(STOP_FAVORITES)));
  await page.route(/\/api\/places\/autocomplete$/, (r) => r.fulfill(json({ predictions: [
    { placeId: 'a1', primaryText: '首里城公園', secondaryText: '那霸市首里金城町 1-2' },
    { placeId: 'a2', primaryText: '首里站', secondaryText: '那霸市首里汀良町 3 丁目' },
  ] })));
  await page.route(/\/api\/places\/resolve/, (r) => r.fulfill(json({ lat: 26.217, lng: 127.719 })));
  await page.route(/\/recompute-travel/, (r) => r.fulfill(json({})));
  await page.route(/maps\.googleapis\.com\/maps\/api\/js/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE_MAPS_SCRIPT }));
};
const ADD_STOP_SCENE = { path: `/trip/${TRIP}/add-stop?day=1`, viewports: SHEET, scope: ADD_STOP, stub: stubAddStop };
const pickStops = async (page) => {
  await page.getByTestId('add-stop-search-input').fill('東京');
  await page.keyboard.press('Enter');
  for (const { name } of STOP_PLACES) await page.getByRole('checkbox', { name }).check();
};
const changeSearchRegion = async (page) => {
  await pickStops(page);
  await page.getByRole('button', { name: /^地區/ }).click();
  await page.getByRole('option', { name: '沖繩' }).click();
};
const pickFavoriteStop = async (page) => {
  await page.getByTestId('add-stop-tab-favorites').click();
  await page.getByRole('checkbox', { name: '首里城' }).waitFor();
};
const findAddress = async (page) => {
  await page.getByTestId('add-stop-tab-custom').click();
  await page.getByTestId('add-stop-custom-name').fill('集合點');
  await page.getByTestId('add-stop-custom-address').fill('首里');
  await page.keyboard.press('Enter');
  await page.getByTestId('add-stop-address-candidates').waitFor();
  await page.locator('.tp-location-frame .gm-style').waitFor();
};
const fillCustomStop = async (page) => {
  await findAddress(page);
  await page.getByRole('button', { name: /首里城公園/ }).click();
  await expect(page.getByText(/已選定：首里城公園/)).toBeVisible();
};
const addCustomAndPlaces = async (page) => {
  await fillCustomStop(page);
  await page.getByTestId('add-stop-tab-search').click();
  await pickStops(page);
};
const failSecondStop = async (page) => {
  await page.route(/\/days\/1\/entries$/, (r) => (r.request().postDataJSON().name === STOP_PLACES[1].name ? r.fulfill(json(errBody('SYS_INTERNAL'), 500)) : r.fallback()));
  await pickStops(page);
  await page.getByTestId('add-stop-confirm').click();
  await page.getByTestId('add-stop-error').waitFor();
};
const leaveCustomIncomplete = async (page) => {
  await page.getByTestId('add-stop-tab-custom').click();
  await page.getByTestId('add-stop-custom-name').fill('集合點');
  await page.getByTestId('add-stop-tab-search').click();
  await pickStops(page);
};
const discardStops = async (page) => {
  await pickStops(page);
  await page.getByRole('button', { name: '取消' }).click();
};
const PLACE_INFO = { path: `${STOP}/place-info?poi=201`, viewports: SHEET, scope: EDIT_STOP };
const CHANGE_PLACE = { path: `${STOP}/change-poi`, viewports: SHEET, scope: EDIT_STOP, stub: stubAddStop };
const fillPlaceInfo = async (page) => {
  await page.getByTestId('place-info-reservation').fill('已訂 11:30，4 位');
  await page.getByTestId('place-info-note').fill('招牌先點，賣完就沒有。');
};
const failPlaceInfo = async (page) => {
  await page.route(/\/entries\/101\/pois\/201$/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500)));
  await fillPlaceInfo(page);
  await page.getByTestId('place-info-submit').click();
  await page.getByTestId('place-info-error').waitFor();
};
const overtakePlace = async (page) => {
  let overtaken = false;
  const { id, master, stopPois } = MOCK_DAY1_OKINAWA.timeline[0];
  await page.route(/\/entries\/101$/, (r) => r.fulfill(json({
    id, dayId: MOCK_DAY1_OKINAWA.id, startTime: '09:00', endTime: '10:30', master,
    alternates: stopPois.filter((p) => p.sortOrder > 1).map((p) => ({ ...p, ...(overtaken && { note: '旅伴剛改過的備註' }), version: overtaken ? 2 : 1 })),
  })));
  await page.route(/\/entries\/101\/pois\/201$/, (r) => { overtaken = true; return r.fulfill(json(errBody('STALE_ENTRY'), 409)); });
};
const clashPlaceInfo = async (page) => {
  await fillPlaceInfo(page);
  await page.getByTestId('place-info-submit').click();
  await page.getByTestId('place-info-error').waitFor();
};
const discardPlaceInfo = async (page) => {
  await fillPlaceInfo(page);
  await page.getByTestId('place-info-step-back').click();
};
const pickOnePlace = async (page) => {
  await page.getByTestId('change-poi-search-input').fill('東京');
  await page.keyboard.press('Enter');
  await page.getByRole('radio', { name: STOP_PLACES[0].name }).check();
  await expect(page.getByTestId('change-poi-submit')).toBeEnabled();
};
const pickOneFavorite = async (page) => {
  await page.getByTestId('change-poi-tab-favorites').click();
  await page.getByRole('radio', { name: '首里城' }).check();
};
const fillCustomPlace = async (page) => {
  await page.getByTestId('change-poi-tab-custom').click();
  await page.getByTestId('add-stop-custom-name').fill('集合點');
  await page.getByTestId('add-stop-custom-address').fill('首里');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /首里城公園/ }).click();
  await expect(page.getByText(/已選定：首里城公園/)).toBeVisible();
};
const stalePlace = async (page) => {
  await page.route(/\/entries\/101\/poi-id$/, (r) => r.fulfill(json(errBody('STALE_ENTRY'), 409)));
  await pickOnePlace(page);
  await page.getByTestId('change-poi-submit').click();
  await page.getByTestId('change-poi-error').waitFor();
};
const marker = (page, name) => page.locator('.gm-style').getByRole('button', { name, exact: true });
const expectNoOverlap = async (page) => {
  const overlaps = await page.locator('.gm-style [role=button]').evaluateAll((els) => {
    const c = els.map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.getAttribute('aria-label'), x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 };
    });
    return c.flatMap((a, i) => c.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 1).map((b) => `${a.name}×${b.name}`));
  });
  expect(overlaps, '地圖標記疊在一起').toEqual([]);
};
const expectTapHitsMarker = async (page) => {
  await expect.poll(() => page.evaluate(() => {
    const root = document.querySelector('.gm-style');
    const discs = [...root.querySelectorAll('[role=button]')].map((el) => {
      const r = el.querySelector('.tp-marker').getBoundingClientRect();
      return { name: el.getAttribute('aria-label'), x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 };
    });
    const wrong = new Set();
    let halo = 0;
    for (const disc of discs) {
      for (let dx = -21; dx <= 21; dx += 1.5) {
        for (let dy = -21; dy <= 21; dy += 1.5) {
          const x = disc.x + dx;
          const y = disc.y + dy;
          const top = document.elementFromPoint(x, y);
          if (!top || !root.contains(top)) continue;
          const hit = top.closest('[role=button]')?.getAttribute('aria-label') ?? '地圖';
          const from = (d) => Math.hypot(d.x - x, d.y - y);
          const inside = discs.filter((d) => from(d) < d.r - 1).map((d) => d.name);
          const near = discs.filter((d) => Math.abs(d.x - x) <= 25 && Math.abs(d.y - y) <= 25).map((d) => d.name);
          if (inside.length ? !inside.includes(hit) : from(disc) <= 21 && !near.includes(hit)) wrong.add(`${(inside.length ? inside : near).join('／')} 點到 ${hit}`);
          if (!inside.length && hit === disc.name && from(disc) > disc.r + 4) halo++;
        }
      }
    }
    return { wrong: [...wrong], halo: halo > 0 };
  }), { message: '標記 44px 內點得到，且不搶鄰近標記的圓點' }).toEqual({ wrong: [], halo: true });
};
const expectMergedMarkers = async (page) => {
  await expect(marker(page, '5 個停留點')).toHaveText('5');
  await expect(page.locator('.gm-style polyline')).toHaveCount(8);
  await expectNoOverlap(page);
  await expectTapHitsMarker(page);
};
const splitMergedMarker = async (page) => {
  await marker(page, '5 個停留點').click();
  await expect(marker(page, '第 3 站：日落海灘')).toBeVisible();
  await marker(page, '3 個停留點').click();
  for (const name of ['第 1 站：美國村', '第 2 站：美國村拉麵', '第 4 站：北谷飯店']) await expect(marker(page, name)).toBeVisible();
  await expectNoOverlap(page);
  await expectTapHitsMarker(page);
};
const expectSameSpotSelectable = async (page) => {
  await expect(marker(page, '第 1 站：美國村')).toBeVisible();
  await marker(page, '第 4 站：北谷飯店').click();
  await expect(marker(page, '第 4 站：北谷飯店').locator('.tp-marker')).toHaveCSS('background-color', 'rgb(138, 96, 56)');
  await expect(marker(page, '第 2 站：美國村拉麵')).toBeVisible();
  await expectNoOverlap(page);
  await expectTapHitsMarker(page);
};

/**
 * @typedef {{ name: string, path: string, loggedIn?: boolean, proof?: string, proofText?: string | RegExp, stub?: (page: any) => Promise<void>, act?: (page: any) => Promise<void>, scope?: string, noTargets?: boolean, viewports?: ('mobile' | 'pad-portrait' | 'pad-landscape' | 'desktop')[], newApi?: boolean, intended?: string, fleeting?: boolean, proofAbsent?: { selector: string, why: string }, proofPath?: string }} Scene
 * proof：頁面渲染完成時一定存在的 data-testid；proofText 是畫面上一定要出現的文字（錯誤態、空狀態用，
 * 證明拍到的是想取證的那一種狀態，不是任意一種）；沒有時退而求其次檢查沒有錯誤頁。
 * stub：進頁前追加的 API 覆寫（後註冊的 route 優先）；act：進頁後的互動（例如送出表單）。
 * scope（彈出層場景）：彈出層根元素的 CSS selector。必須可見；proof／proofText 只在它裡面找
 *   （「只有彈出層內才會出現」才算數，背景頁面有同樣的字不行）；觸控目標也只量它裡面，
 *   且必須至少量到一個元素（量不到代表量測沒涵蓋彈出層）。
 * fleeting：畫面停留幾秒就自己消失（Toast），不能在同一次載入裡換主題重量，每個主題要各載入一次。
 * noTargets：彈出層本來就沒有可點擊元素（橫幅、Toast），不要求量到元素。
 * viewports：只在這些寬度取證（桌機寬才有的表面，例如 TripSheet 右欄；預設兩種寬度都跑）。
 * newApi：走真 auth（不套穿透版）的那份建置（埠 3001）；憑證由 stub 種進 IndexedDB。
 * proofPath：頁面最後所在的 pathname（不含 query）。兩個場景共用同一個 proof testid 時（複製／移動、direct／收藏加入行程是同一元件的不同模式，DOM 幾乎相同），
 *   用它證明各自真的停在自己的路由，沒有被轉址到另一個。
 * proofAbsent：證明「看不到」也是取證結果（已知缺口）：selector 在 proof 之後必須量到 0 個；用一次性的 count，不用會自動重試的 toHaveCount（Toast 會自己消失，重試會誤綠）。
 * intended：這個場景刻意讓某端點回 4xx／5xx（`狀態碼 路徑`），不算「沒有 mock」。
 */
/** @type {Scene[]} */
const SHARE_SCENE = { path: `/trip/${TRIP}/share`, viewports: SHEET, stub: stubShares() };
const SCENES = [
  { name: 'landing', path: '/', loggedIn: false },
  { name: 'login', path: '/login', loggedIn: false },
  { name: 'signup', path: '/signup', loggedIn: false },
  { name: 'forgot-password', path: '/login/forgot', loggedIn: false },
  { name: 'privacy', path: '/privacy', loggedIn: false },
  { name: 'trips-list', path: '/trips', proof: 'trips-list-page' },
  { name: 'trips-new', path: '/trips/new', viewports: SHEET, scope: NEW_TRIP, proof: 'new-trip-submit' },
  { name: 'trips-new-filled', path: '/trips/new', viewports: SHEET, scope: NEW_TRIP, act: fillNewTrip, proof: 'new-trip-flex-block', proofText: '沖繩美麗海水族館' },
  { name: 'trips-new-destinations', path: '/trips/new', viewports: SHEET, scope: NEW_TRIP, act: pickDestination, proof: 'destination-selected' },
  { name: 'trips-new-date', path: '/trips/new', viewports: SHEET, scope: NEW_TRIP, stub: freezeToday, act: expandStartDate, proofText: '2026 年 11 月' },
  { name: 'trips-new-discard', path: '/trips/new', scope: NEW_TRIP, act: discardNewTrip, proof: 'new-trip-page-discard' },
  { name: 'trips-new-saving', path: '/trips/new', scope: NEW_TRIP, act: submitNewTrip(leaveUnanswered), proofAbsent: { selector: '[data-testid="new-trip-submit"]:not([aria-busy="true"]):not(:disabled)', why: '送出中不該還能按「建立」' } },
  { name: 'trips-new-error', path: '/trips/new', scope: NEW_TRIP, act: submitNewTrip((r) => r.fulfill(json({ error: { code: 'DATA_VALIDATION', message: '資料格式不正確', detail: '行程數已達上限（1000）' } }, 400))), proof: 'new-trip-error', proofText: '行程數已達上限（1000）', intended: '400 /api/trips' },
  { name: 'explore', path: '/explore' },
  { name: 'favorites', path: '/favorites' },
  { name: 'bot', path: '/bot', stub: stubAccessTokens, proof: 'my-bot-token-at-2' },
  { name: 'bot-empty', path: '/bot', stub: stubMyBotsEmpty, proof: 'my-bots-empty' },
  { name: 'bot-logged-out', path: '/bot', loggedIn: false, proof: 'bot-intro' },
  { name: 'bot-token-detail', path: '/bot/token/at-1', stub: stubAccessTokens, proof: 'my-bot-recreate' },
  { name: 'bot-token-expiring', path: '/bot/token/at-2', stub: stubAccessTokens, proof: 'my-bot-expiring' },
  { name: 'bot-oauth-detail', path: CLAUDE_BOT_PATH, proof: 'my-bot-revoke', proofText: '帳號登入' },
  { name: 'map', path: '/map' },
  { name: 'expense', path: EXPENSE_PATH, proof: 'expense-empty', proofText: '先確認旅行幣別' },
  { name: 'expense-blank', path: EXPENSE_PATH, viewports: EVERY, stub: stubLedgerBlank, proof: 'expense-empty-add', proofText: '還沒有支出' },
  { name: 'expense-no-trips', path: '/expense', stub: stubTripsEmpty, proof: 'expense-no-trips' },
  { name: 'expense-ledger', path: EXPENSE_PATH, stub: stubLedgerWithExpenses, proofText: '海鮮丼' },
  { name: 'expense-viewer', path: EXPENSE_PATH, viewports: SHEET, stub: async (page) => { await asViewer(page); await stubLedger({ canWrite: false, expenses: [expenseRow(EXPENSE_ID, { amount: 4800, title: '海鮮丼', date: '2026-07-02' })] })(page); }, proofText: '你是檢視成員，只能看', proofAbsent: { selector: '[data-testid="expense-add"]', why: '檢視成員不能記支出' } },
  { name: 'expense-detail', path: `${EXPENSE_PATH}?op=detail&sel=${EXPENSE_ID}`, stub: stubLedgerWithExpenses, proof: 'expense-detail', proofText: '海鮮丼' },
  { name: 'expense-delete-failed', path: `${EXPENSE_PATH}?op=detail&sel=${EXPENSE_ID}`, viewports: SHEET, stub: stubLedgerWithExpenses, act: failExpenseDelete, proof: 'expense-save-error', proofText: '沒有刪除「海鮮丼」' },
  { name: 'expense-settle', path: `${EXPENSE_PATH}?op=settle`, viewports: EVERY, stub: stubLedgerForSettlement, proof: 'settle-card-JPY', proofText: '建議轉帳' },
  { name: 'expense-settle-done', path: `${EXPENSE_PATH}?op=settle`, viewports: SHEET, stub: stubLedgerSettled, proof: 'settle-view', proofText: '已結清' },
  { name: 'expense-settle-combined', path: `${EXPENSE_PATH}?op=settle`, stub: stubLedgerForSettlement, act: (page) => page.getByTestId('settle-mode-combined').click(), proof: 'settle-view', proofText: '還缺日圓的匯率' },
  { name: 'expense-currencies', path: `${EXPENSE_PATH}?op=currencies`, viewports: SHEET, stub: stubCurrencySettings, proof: 'trip-currency-field', proofText: '日圓 JPY' },
  { name: 'expense-members', path: `${EXPENSE_PATH}?op=members`, viewports: SHEET, stub: stubLedgerWithExpenses, proof: 'expense-members', proofText: '阿明的媽媽' },
  { name: 'expense-member-edit', path: `${EXPENSE_PATH}?op=members&sel=6a2f1c3e-0000-5000-8000-000000000004`, viewports: SHEET, stub: stubLedgerWithExpenses, proof: 'expense-member-editor' },
  { name: 'expense-member-viewer', path: `${EXPENSE_PATH}?op=members&sel=${MOCK_LEDGER_MEMBERS[1].id}`, viewports: SHEET, stub: async (page) => { await asViewer(page); await stubLedger({ canWrite: false })(page); }, proof: 'expense-member-editor', proofAbsent: { selector: '[data-testid="expense-member-save"], [data-testid="expense-member-delete"]', why: '檢視成員只能看' } },
  { name: 'account', path: '/account' },
  { name: 'account-appearance', path: '/account/appearance' },
  { name: 'account-sessions', path: '/account/sessions' },
  { name: 'account-session-detail', path: SESSION_IPHONE, viewports: SHEET, proof: 'session-detail-revoke', proofText: '登出此裝置' },
  { name: 'account-session-current', path: '/account/sessions/current', viewports: SHEET, proof: 'session-detail-card', proofText: '目前裝置', proofAbsent: { selector: '[data-testid="session-detail-revoke"]', why: '目前這台不提供登出此裝置' } },
  { name: 'account-session-gone', path: '/account/sessions/gone', viewports: SHEET, proof: 'session-detail-gone', proofText: '這台裝置已經登出' },
  { name: 'account-session-error', path: SESSION_IPHONE, viewports: SHEET, stub: (page) => page.route(/\/api\/account\/sessions$/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500))), proof: 'session-detail-error', intended: '500 /api/account/sessions' },
  { name: 'bot-connect-mode', ...BOT_CONNECT, act: connectThrough('mode'), proof: 'connect-bot-mode-token', proofText: '選擇連線方式' },
  { name: 'bot-connect-oauth', ...BOT_CONNECT, act: connectThrough('oauth', { mode: 'oauth' }), proof: 'connect-bot-url', proofText: '把這個網址交給 Bot' },
  { name: 'bot-connect-scopes', ...BOT_CONNECT, act: connectThrough('scopes'), proof: 'connect-bot-progress', proofText: '第 1 步，共 4 步' },
  { name: 'bot-connect-scopes-write', ...BOT_CONNECT, act: connectThrough('scopes-write'), proof: 'access-token-scope-trips:write' },
  { name: 'bot-connect-trips', ...BOT_CONNECT, act: connectThrough('trips'), proof: `access-token-trip-${TRIP}` },
  { name: 'bot-connect-details', ...BOT_CONNECT, act: connectThrough('details'), proof: 'access-token-expiry-info' },
  { name: 'bot-connect-done', ...BOT_CONNECT, act: connectThrough('done'), proof: 'access-token-plaintext' },
  { name: 'bot-connect-recreate', ...BOT_RECREATE, proof: 'access-token-recreate-note' },
  { name: 'bot-connect-recreate-done', ...BOT_RECREATE, act: connectThrough('done', { mode: null }), proof: 'connect-bot-revoke-old' },
  { name: 'developer-apps', path: '/developer/apps' },
  { name: 'developer-apps-new', path: '/developer/apps/new' },
  { name: 'developer-app-edit', ...DEV_APP_EDIT, viewports: EVERY, stub: stubDevApp(), proof: 'dev-app-edit-name' },
  { name: 'developer-app-edit-bottom', ...DEV_APP_EDIT, viewports: SHEET, stub: stubDevApp(), act: (page) => page.getByTestId('dev-app-edit-suspend').scrollIntoViewIfNeeded(), proof: 'dev-app-edit-suspend' },
  { name: 'developer-app-edit-invalid', ...DEV_APP_EDIT, viewports: SHEET, stub: stubDevApp({}, json({ error: { code: 'DATA_VALIDATION', message: 'redirect_uris[1] 必須是 HTTPS（localhost 例外）' } }, 400)), act: (page) => saveDevApp(page, 'https://example.com/auth/callback\nhttp://example.com/callback'), proofText: '第 2 行不正確：必須是 HTTPS', intended: '400 /api/dev/apps' },
  { name: 'developer-app-edit-failed', ...DEV_APP_EDIT, stub: stubDevApp({}, json(errBody('SYS_INTERNAL'), 500)), act: (page) => saveDevApp(page, 'https://example.com/new'), proof: 'dev-app-edit-error', proofText: '儲存應用程式失敗', intended: '500 /api/dev/apps' },
  { name: 'developer-app-edit-load-error', ...DEV_APP_EDIT, stub: (page) => page.route(/\/api\/dev\/apps\/tp_app$/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500))), proof: 'dev-app-edit-load-error', intended: '500 /api/dev/apps' },
  { name: 'developer-app-edit-suspended', ...DEV_APP_EDIT, stub: stubDevApp({ status: 'suspended' }), act: (page) => page.getByText('已停用').last().scrollIntoViewIfNeeded(), proofText: '已停用', proofAbsent: { selector: '[data-testid="dev-app-edit-suspend"]', why: '已停用的應用不該還能停用' } },
  { name: 'popup-developer-app-suspend', path: DEV_APP_EDIT.path, viewports: SHEET, stub: stubDevApp(), act: (page) => page.getByTestId('dev-app-edit-suspend').click(), scope: '[data-testid="confirm-modal"]', proof: 'confirm-modal-confirm', proofText: '使用這個應用的人會無法再登入' },
  // ── 認證與帳號類補強（#1565）：變更密碼的各狀態、OAuth 授權與同意 ──
  { name: 'change-password', ...CHANGE_PASSWORD, stub: stubChangePassword(), proof: 'change-password-page' },
  { name: 'change-password-current-invalid', ...CHANGE_PASSWORD, stub: stubChangePassword(pwError('CHANGE_PASSWORD_CURRENT_INVALID', '目前密碼不正確', 403)), act: submitPasswordChange, proofText: '目前密碼不正確', intended: '403 /api/account/password' },
  { name: 'change-password-too-short', ...CHANGE_PASSWORD, stub: stubChangePassword(), act: async (page) => { await fillPasswords(page, CURRENT_PW, 'abc12'); await leaveNewPassword(page); }, proofText: /^新密碼至少 8 字元$/ },
  { name: 'change-password-same', ...CHANGE_PASSWORD, stub: stubChangePassword(), act: async (page) => { await fillPasswords(page, CURRENT_PW, CURRENT_PW); await leaveNewPassword(page); }, proofText: '新密碼不能和目前密碼相同' },
  { name: 'change-password-rate-limited', ...CHANGE_PASSWORD, stub: stubChangePassword(pwError('CHANGE_PASSWORD_RATE_LIMITED', '嘗試次數過多，請稍後再試', 429, { 'Retry-After': '900' })), act: submitPasswordChange, proofText: '嘗試次數過多，請在 15 分鐘後再試', intended: '429 /api/account/password' },
  // 成功後導回帳號頁；頁面程式碼有呼叫 showToast，但 ChangePasswordPage 與 AccountPage 都沒有掛 ToastContainer，
  // 所以使用者看不到任何成功回饋（review 發現 26）。這裡把「看不到」釘成斷言（用一次性的 count，不用會自動重試的 toHaveCount——Toast 3 秒後自己消失，重試會讓斷言誤綠）；修好後請改成取證 Toast 本身。
  { name: 'change-password-success', fleeting: true, ...CHANGE_PASSWORD, stub: stubChangePassword(json({ ok: true })), act: async (page) => { await submitPasswordChange(page); await page.getByTestId('account-page').waitFor(); await settled(page); }, proof: 'account-page', proofText: '密碼已更新，其他裝置已登出' },
  { name: 'oauth-authorize', ...AUTHORIZE, stub: stubAuthorizeRequest(true), proof: 'authz-continue' },
  { name: 'oauth-authorize-scopes', ...AUTHORIZE, stub: stubAuthorizeRequest(true), act: (page) => page.locator('.tp-authz-disc summary').click(), proof: 'authz-scopes' },
  { name: 'oauth-authorize-mcp', ...AUTHORIZE, stub: stubMcpAuthorizeRequest(), proof: 'authz-mcp-step1' },
  { name: 'oauth-authorize-mcp-localhost', ...AUTHORIZE, stub: stubMcpAuthorizeRequest(true), proof: 'authz-localhost-warning' },
  { name: 'oauth-authorize-mcp-step2', ...AUTHORIZE, stub: stubMcpAuthorizeRequest(), act: mcpStep2Selected, proof: 'authz-mcp-summary' },
  { name: 'oauth-authorize-login', ...AUTHORIZE, stub: stubAuthorizeRequest(false), proof: 'authz-login-form' },
  { name: 'oauth-authorize-login-error', ...AUTHORIZE, stub: stubAuthorizeLoginFails, act: submitAuthorizeLogin, proof: 'authz-login-error', intended: '401 /api/oauth/login' },
  { name: 'oauth-authorize-error', path: '/oauth/authorize?request_id=%21%21', newApi: true, proof: 'authz-error' },
  { name: 'oauth-consent', path: `/oauth/consent?${CONSENT_QUERY}&scope=openid%20profile%20email%20trips%3Aread`, stub: stubClientInfo, proof: 'consent-allow' },
  { name: 'oauth-consent-unknown-scope', path: `/oauth/consent?${CONSENT_QUERY}&scope=openid%20admin%3Aall`, stub: stubClientInfo, proof: 'consent-scope-admin:all' },
  { name: 'oauth-consent-error', path: '/oauth/consent?scope=openid', proof: 'consent-error' },
  { name: 'trip-detail', path: `/trip/${TRIP}` },
  { name: 'trip-detail-conflicts', path: `/trip/${TRIP}`, viewports: SHEET, act: showStopConflictsBanner, proof: 'expense-conflicts-entry', proofText: '2 筆同步衝突' },
  { name: 'trip-stop-expanded', path: `/trip/${TRIP}`, viewports: SHEET, stub: stubFullStop, act: showStopCard, proof: 'timeline-rail-set-master-101-201' },
  { name: 'trip-stop-expanded-viewer', path: `/trip/${TRIP}`, viewports: SHEET, stub: async (page) => { await stubFullStop(page); await asViewer(page); }, act: showStopCard, proof: 'timeline-rail-alternates-101', proofAbsent: { selector: '[data-testid^="timeline-rail-time-chip-"], [data-testid^="timeline-rail-set-master-"], [data-testid^="timeline-rail-note-value-"][role="button"], button[data-testid="travel-pill"]', why: '檢視成員不該有編輯入口' } },
  { name: 'trip-stop-time-edit', path: `/trip/${TRIP}`, viewports: SHEET, stub: stubFullStop, act: editStopTime, proof: 'timeline-rail-time-edit-101' },
  { name: 'trip-stop-note-failed', path: `/trip/${TRIP}`, viewports: SHEET, stub: stubFullStop, act: failStopNote, proof: 'timeline-rail-note-error-101', intended: '500 /api/trips/' },
  { name: 'trip-stop-time-conflict', path: `/trip/${TRIP}`, viewports: SHEET, stub: stubFullStop, act: clashStopTime, proof: 'timeline-rail-time-error-101', proofText: '協作者也修改了結束時間', intended: '409 /api/trips/' },
  { name: 'trip-stop-unsaved-notice', path: `/trip/${TRIP}`, viewports: ['mobile', 'desktop'], stub: stubFullStop, act: leaveUnsavedStop, scope: '.tp-toast-region', proofText: '輸入的內容還在', intended: '500 /api/trips/' },
  { name: 'trip-stop-note-replaced', path: `/trip/${TRIP}`, viewports: SHEET, stub: stubFullStop, act: replaceStopWhileNoting(), proof: 'timeline-rail-note-replaced-101', proofText: '這個停留點已換成「玉陵」', intended: '404 /api/trips/' },
  { name: 'trip-stop-note-replaced-long', path: `/trip/${TRIP}`, viewports: EVERY, stub: stubLongStop, act: replaceStopWhileNoting(`${LONG_PLACE}二號館`), proof: 'timeline-rail-note-replaced-101', proofText: '二號館」。你寫給「國營沖繩', intended: '404 /api/trips/' },
  { name: 'trip-stop-note-replace-ask', path: `/trip/${TRIP}`, viewports: SHEET, stub: stubFullStop, act: askToReplaceNote, proof: 'confirm-modal', proofText: '參觀約 40 分鐘', intended: '404 /api/trips/' },
  { name: 'trip-reload-unsaved', path: `/trip/${TRIP}`, viewports: EVERY, stub: stubFullStop, act: failNextPageUnsaved, proof: 'reload-to-continue', proofText: '的時間還沒有存到', intended: '500 /api/trips/' },
  { name: 'trip-reload-unsaved-long', path: `/trip/${TRIP}`, viewports: EVERY, stub: stubLongStop, act: failNextPageUnsaved, proof: 'reload-to-continue', proofText: '黑潮之海展望區」的時間還沒有存到', intended: '500 /api/trips/' },
  { name: 'trip-map', path: `/trip/${TRIP}/map` },
  { name: 'trip-map-merged', path: `/trip/${TRIP}/map?day=all`, viewports: EVERY, stub: stubNearbyStops, act: expectMergedMarkers, proof: 'map-fabs' },
  { name: 'trip-map-merged-split', path: `/trip/${TRIP}/map?day=all`, stub: stubNearbyStops, act: splitMergedMarker, proof: 'map-fabs' },
  { name: 'trip-map-merged-selected', path: `/trip/${TRIP}/map?day=2`, stub: stubNearbyStops, act: expectSameSpotSelectable, proof: 'map-fabs' },
  { name: 'trip-notes', path: `/trip/${TRIP}/notes`, viewports: SHEET, proof: 'trip-notes-tile-emergency', proofText: '沖繩縣警察' },
  { name: 'trip-notes-viewer', path: `/trip/${TRIP}/notes/reservations`, viewports: SHEET, stub: asViewer, proof: 'note-row-1', proofText: '預約編號：R-7788', proofAbsent: { selector: '[data-testid="note-add"], [data-testid="note-add-row"], [data-testid^="note-open-"], .tp-note-grip', why: '檢視成員不該有編輯入口' } },
  { name: 'trip-notes-empty', path: `/trip/${TRIP}/notes/lodgings`, viewports: SHEET, stub: stubNotesEmpty, proof: 'trip-notes-empty', proofText: '還沒有資料' },
  { name: 'trip-notes-flights', path: `/trip/${TRIP}/notes/flights`, viewports: SHEET, proof: 'note-row-1', proofText: '7/1 08:20 出發 · 經濟艙' },
  { name: 'trip-notes-pretrip', path: `/trip/${TRIP}/notes/pretrip`, viewports: SHEET, proof: 'note-row-1', proofText: '由 MuseBot 產生於 2026/12/10' },
  { name: 'trip-notes-emergency', path: `/trip/${TRIP}/notes/emergency`, viewports: SHEET, proof: 'note-row-1', proofText: '沖繩縣警察' },
  { name: 'trip-print', path: `/trip/${TRIP}/print` },
  { name: 'trip-notes-reorder-failed', path: `/trip/${TRIP}/notes/emergency`, viewports: SHEET, act: failNoteReorder, proof: 'note-order-error', proofText: '順序沒有存到，已還原。', intended: '500 /api/trips/' },
  { name: 'trip-collab', path: `/trip/${TRIP}/collab`, viewports: EVERY, proof: 'collab-share' },
  { name: 'trip-share-links', ...SHARE_SCENE, viewports: EVERY, proof: 'share-row-1', proofText: '已撤銷' },
  { name: 'trip-share-links-empty', ...SHARE_SCENE, stub: stubShares([]), proof: 'share-create' },
  { name: 'trip-share-new', ...SHARE_SCENE, act: newShare, proof: 'share-submit' },
  { name: 'trip-share-date', ...SHARE_SCENE, act: pickShareDate, proofText: '2026 年 11 月' },
  { name: 'trip-share-done', ...SHARE_SCENE, act: createShareLink, proof: 'share-url' },
  { name: 'trip-share-action-failed', ...SHARE_SCENE, act: failShareRevoke, proof: 'share-action-error', proofText: '撤銷失敗，原連結已保留', intended: '500 /api/trips/' },
  { name: 'popup-share-link-menu', ...SHARE_SCENE, act: openShareMenu, scope: '[data-testid="share-menu-1"]', proof: 'share-revoke-1' },
  { name: 'trip-health', path: `/trip/${TRIP}/health`, proof: 'ai-health-poi', proofText: '景點狀態看起來正常' },
  { name: 'trip-health-report', path: `/trip/${TRIP}/health`, stub: stubHealthReport(HEALTH_FINDINGS), proof: 'ai-health-summary', proofText: '3 件事可以調整' },
  { name: 'trip-health-no-findings', path: `/trip/${TRIP}/health`, stub: stubHealthReport([]), proof: 'ai-health-hero', proofText: '個景點要留意' },
  { name: 'pad-trip-health-report', path: `/trip/${TRIP}/health`, viewports: PAD, stub: stubHealthReport(HEALTH_FINDINGS), proof: 'ai-health-summary', proofText: '3 件事可以調整' },
  { name: 'trip-health-issues', path: `/trip/${TRIP}/health`, stub: stubPoiHealth(), act: showPoiHealthLinks(4, '/edit'), proof: 'ai-health-poi', proofText: '已永久歇業' },
  { name: 'trip-health-issues-viewer', path: `/trip/${TRIP}/health`, stub: stubPoiHealth({ viewer: true }), act: showPoiHealthLinks(4, 'focus='), proof: 'ai-health-poi', proofText: '尚未有健檢報告', proofAbsent: { selector: 'a[href*="/edit"], [data-testid="ai-health-ask-bot"]', why: '檢視成員不該有編輯入口' } },
  { name: 'trip-health-error', path: `/trip/${TRIP}/health`, stub: stubPoiHealth({ fails: true }), act: showPoiHealthLinks(0), proof: 'ai-health-poi', proofText: '無法讀取景點狀態', intended: `500 /api/trips/${TRIP}/health` },
  { name: 'trip-history', path: `/trip/${TRIP}/history`, viewports: EVERY, stub: stubAudit(json(AUDIT_ROWS)), proof: 'trip-history-row-4', proofText: '結束時間: 12:30 → 13:00', proofAbsent: NO_ROLLBACK },
  { name: 'trip-history-empty', path: `/trip/${TRIP}/history`, viewports: SHEET, stub: stubAudit(json([])), proof: 'trip-history-empty', proofText: '尚無異動紀錄' },
  { name: 'trip-history-loading', path: `/trip/${TRIP}/history`, viewports: SHEET, stub: stubAudit(json(errBody('SYS_INTERNAL'), 500)), act: auditKeepsLoading, proof: 'trip-history-loading', intended: `500 /api/trips/${TRIP}/audit` },
  { name: 'trip-history-error', path: `/trip/${TRIP}/history`, viewports: SHEET, stub: stubAudit(json(errBody('SYS_INTERNAL'), 500)), proof: 'trip-history-error', proofText: '重試', intended: `500 /api/trips/${TRIP}/audit` },
  { name: 'trip-history-forbidden', path: `/trip/${TRIP}/history`, viewports: SHEET, stub: async (page) => { await asViewer(page); await stubAudit(json(errBody('PERM_DENIED'), 403))(page); }, proof: 'trip-history-forbidden', proofText: '沒有權限查看異動紀錄', intended: `403 /api/trips/${TRIP}/audit` },
  { name: 'trip-edit-viewer', path: `/trip/${TRIP}/edit`, viewports: SHEET, scope: EDIT_TRIP, stub: asViewer, proofText: '你是檢視成員，只能看', proofAbsent: { selector: '[data-testid="edit-trip-title-input"], [data-testid="edit-trip-day-append"]', why: '檢視成員不能編輯行程' } },
  { name: 'trip-edit', path: `/trip/${TRIP}/edit`, viewports: SHEET, scope: EDIT_TRIP, proof: 'edit-trip-done' },
  { name: 'trip-edit-countries', path: `/trip/${TRIP}/edit`, viewports: SHEET, scope: EDIT_TRIP, stub: draftTrip, act: openTripCountries, proof: 'trip-country-field', proofText: '依目的地帶入' },
  { name: 'trip-edit-publish', path: `/trip/${TRIP}/edit`, viewports: SHEET, scope: '.tp-confirm-modal', stub: draftTrip, act: confirmPublish, proofText: '公開這個行程？' },
  { name: 'trip-edit-currencies', path: `/trip/${TRIP}/edit`, viewports: SHEET, scope: EDIT_TRIP, act: openTripCurrencies, proof: 'trip-currency-options' },
  { name: 'trip-add-stop', ...ADD_STOP_SCENE, proof: 'add-stop-search-input' },
  { name: 'trip-add-stop-viewer', ...ADD_STOP_SCENE, stub: asViewer, proofText: '你是檢視成員，只能看', proofAbsent: { selector: '[data-testid="add-stop-search-input"], [data-testid="add-stop-confirm"]', why: '檢視成員不能搜尋或加入' } },
  { name: 'trip-add-stop-search', ...ADD_STOP_SCENE, act: pickStops, proofText: '新增 2 個停留點' },
  { name: 'trip-add-stop-unsent', ...ADD_STOP_SCENE, act: changeSearchRegion, proof: 'add-stop-search-submit', proofText: '在「沖繩」搜尋「東京」' },
  { name: 'trip-add-stop-favorites', ...ADD_STOP_SCENE, act: pickFavoriteStop, proofText: '收藏的地點' },
  { name: 'trip-add-stop-with-custom', ...ADD_STOP_SCENE, act: addCustomAndPlaces, proofText: '也會一起加入' },
  { name: 'trip-add-stop-partly-failed', ...ADD_STOP_SCENE, act: failSecondStop, proofText: '沒有加入。', intended: '500 /api/trips/' },
  { name: 'trip-add-stop-custom', ...ADD_STOP_SCENE, act: fillCustomStop, proofText: '北緯 26.21700' },
  { name: 'trip-add-stop-address', ...ADD_STOP_SCENE, act: findAddress, proof: 'add-stop-address-candidates' },
  { name: 'trip-add-stop-incomplete', ...ADD_STOP_SCENE, act: leaveCustomIncomplete, proofText: '還沒填完' },
  { name: 'popup-add-stop-discard', ...ADD_STOP_SCENE, act: discardStops, scope: '.tp-form-discard', proofText: '捨棄變更' },
  // ── 認證流程的各狀態、邀請與清單的空／錯誤態（取證補強）──
  { name: 'login-error', path: '/login', newApi: true, loggedIn: false, stub: stubLogin(401, 'LOGIN_INVALID'), act: submitLogin, proofText: '電子郵件或密碼錯誤', intended: '401 /api/oauth/login' },
  { name: 'login-rate-limited', path: '/login', newApi: true, loggedIn: false, stub: stubLogin(429, 'LOGIN_RATE_LIMITED', { 'Retry-After': '900' }), act: submitLogin, proof: 'login-page-locked', intended: '429 /api/oauth/login' },
  { name: 'signup-check-email', path: '/signup/check-email?email=ray%40example.com', loggedIn: false, proofText: /ray@example\.com/ },
  { name: 'reset-password', path: '/auth/password/reset?token=demo-token', loggedIn: false, proofText: '設定新密碼' },
  { name: 'verify-email', path: '/auth/verify-email?token=demo-token', loggedIn: false, proofText: '點此完成驗證' },
  { name: 'invite', path: '/invite?token=demo-invite', loggedIn: false, stub: stubInvite, proofText: '沖繩家族之旅' },
  { name: 'invite-invalid', path: '/invite?token=bad-token', loggedIn: false, stub: stubInviteInvalid, proof: 'invite-error', proofText: '請聯絡邀請者重寄', intended: '410 /api/invitations' },
  { name: 'trips-list-empty', path: '/trips', stub: stubTripsEmpty, proof: 'trips-list-empty' },
  { name: 'trips-list-error', path: '/trips', stub: stubTripsError, proofText: '無法載入你的行程清單', intended: '500 /api/my-trips' },
  // ── #1567：行程詳情與編輯流程的新增場景（entry 讀取沿用 api-mocks 的 /entries/:id）──
  { name: 'trip-share', path: '/s/demo-share', loggedIn: false, stub: stubShareRead, proof: 'share-title' },
  { name: 'trip-stop-copy', path: `${STOP}/copy`, viewports: SHEET, scope: MOVE_STOP, proof: 'entry-action-confirm', proofText: '要複製到', proofPath: `${STOP}/copy` },
  { name: 'trip-stop-move', path: `${STOP}/move`, viewports: SHEET, scope: MOVE_STOP, proof: 'entry-action-confirm', proofText: '要移動到', proofPath: `${STOP}/move` },
  { name: 'trip-stop-move-viewer', path: `${STOP}/move`, viewports: SHEET, scope: MOVE_STOP, stub: asViewer, proofText: '你是檢視成員，只能看', proofAbsent: { selector: '[data-testid="entry-action-day-1"], [data-testid="entry-action-confirm"]', why: '檢視成員不能移動停留點' } },
  { name: 'trip-stop-move-custom-time', path: `${STOP}/move`, viewports: SHEET, scope: MOVE_STOP, act: pickCustomMoveTime, proof: 'entry-action-custom-start', proofText: '23' },
  { name: 'trip-stop-change-poi', ...CHANGE_PLACE, proof: 'change-poi-search-input', proofText: '時間不變' },
  { name: 'trip-stop-change-poi-search', ...CHANGE_PLACE, act: pickOnePlace, proofText: '淺草寺' },
  { name: 'trip-stop-change-poi-favorites', ...CHANGE_PLACE, act: pickOneFavorite, proofText: '收藏的地點' },
  { name: 'trip-stop-change-poi-custom', ...CHANGE_PLACE, act: fillCustomPlace, proofText: '北緯 26.21700' },
  { name: 'trip-stop-change-poi-stale', ...CHANGE_PLACE, act: stalePlace, proofText: '你的選擇還在', intended: `409 /api/trips/${TRIP}/entries/101/poi-id` },
  { name: 'trip-stop-add-alternate', ...CHANGE_PLACE, path: `${STOP}/change-poi?mode=alternate`, act: pickOnePlace, proofText: '加入備選', proofAbsent: { selector: '[data-testid="change-poi-current"]', why: '加入備選不會換掉目前的地點' } },
  { name: 'trip-stop-place-info', ...PLACE_INFO, proof: 'place-info-note', proofText: '訂位資訊' },
  { name: 'trip-stop-place-info-failed', ...PLACE_INFO, act: failPlaceInfo, proofText: '輸入內容已保留', intended: `500 /api/trips/${TRIP}/entries/101/pois/201` },
  { name: 'trip-stop-place-info-conflict', ...PLACE_INFO, stub: overtakePlace, act: clashPlaceInfo, proof: 'place-info-error', proofText: '協作者也修改了備註', intended: `409 /api/trips/${TRIP}/entries/101/pois/201` },
  { name: 'popup-place-info-discard', ...PLACE_INFO, act: discardPlaceInfo, scope: '.tp-form-discard', proofText: '捨棄變更' },
  { name: 'trip-stop-places-viewer', path: `${STOP}/places`, viewports: SHEET, scope: EDIT_STOP, stub: asViewer, proofText: '你是檢視成員，只能看', proofAbsent: { selector: '[data-testid="edit-entry-place-info"], [data-testid="edit-entry-change-poi"], [data-testid="edit-entry-alt-add"]', why: '檢視成員不能編輯地點' } },
  { name: 'trip-stop-edit', path: `${STOP}/edit`, viewports: SHEET, scope: EDIT_STOP, proof: 'edit-entry-manage-places', proofText: '備選 2' },
  { name: 'trip-stop-edit-time', path: `${STOP}/edit`, viewports: SHEET, scope: EDIT_STOP, act: expandStopStart, proof: 'edit-entry-start-time', proofText: '清除時間' },
  { name: 'trip-stop-edit-discard', path: `${STOP}/edit`, viewports: SHEET, scope: EDIT_STOP, act: discardStopChanges, proof: 'edit-entry-page-discard' },
  { name: 'trip-stop-edit-conflict', path: `${STOP}/edit`, viewports: SHEET, scope: EDIT_STOP, stub: overtakeStop, act: overwriteStop, proof: 'edit-entry-error', proofText: '協作者也修改了說明', intended: `409 /api/trips/${TRIP}/entries/101` },
  { name: 'trip-stop-places', path: `${STOP}/places`, viewports: SHEET, scope: EDIT_STOP, proof: 'edit-entry-alt-row-202' },
  { name: 'trip-stop-places-failed', path: `${STOP}/edit`, viewports: SHEET, scope: EDIT_STOP, stub: (page) => page.route(new RegExp(`/api/trips/${TRIP}/days/1$`), (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500))), proof: 'edit-entry-places-reload', proofText: '地點資料讀取失敗', intended: '500 /api/trips/' },
  { name: 'popup-stop-place-menu', path: `${STOP}/places`, viewports: SHEET, act: openStopPlaceMenu, scope: '[role="menu"].tp-rail-menu:popover-open', proofText: '移除備選' },
  // ── 彈出層（Sheet／Modal／Dialog／Banner／Toast）──
  { name: 'popup-account-sheet', path: '/trips', act: openAccountSheet, scope: '[role="dialog"][aria-label="帳號"]', proof: 'account-page' },
  { name: 'popup-expense-sheet', path: EXPENSE_PATH, viewports: EVERY, stub: stubLedgerWithExpenses, act: (page) => page.getByTestId('expense-add').click(), scope: EXPENSE_SHEET, proof: 'expense-split-rows', proofText: '記支出' },
  { name: 'popup-expense-sheet-exact', path: `${EXPENSE_PATH}?op=expense`, viewports: SHEET, stub: stubLedgerBlank, act: fillExpense('金額', ['2000', '1600', '1500']), scope: EXPENSE_SHEET, proof: 'expense-split-rows', proofText: '超出 NT$300' },
  { name: 'popup-expense-sheet-percent', path: `${EXPENSE_PATH}?op=expense`, viewports: SHEET, stub: stubLedgerBlank, act: fillExpense('比例', ['50', '30', '20']), scope: EXPENSE_SHEET, proof: 'expense-split-rows', proofText: '100%' },
  { name: 'popup-expense-sheet-shares', path: `${EXPENSE_PATH}?op=expense`, viewports: SHEET, stub: stubLedgerBlank, act: fillExpense('份數', []), scope: EXPENSE_SHEET, proof: 'expense-split-rows', proofText: '共 3 份' },
  { name: 'popup-expense-category', path: `${EXPENSE_PATH}?op=expense`, viewports: SHEET, stub: stubLedgerBlank, act: openExpenseCategory, scope: '.tp-select-list', proofText: '餐飲' },
  { name: 'popup-expense-discard', path: `${EXPENSE_PATH}?op=expense`, viewports: SHEET, stub: stubLedgerBlank, act: discardExpense, scope: '.tp-form-discard', proofText: '捨棄變更' },
  { name: 'popup-expense-edit', path: `${EXPENSE_PATH}?op=edit&sel=${EXPENSE_ID}`, viewports: EVERY, stub: stubLedgerWithExpenses, scope: EXPENSE_SHEET, proof: 'expense-split-rows', proofText: '編輯支出' },
  { name: 'popup-expense-delete', path: `${EXPENSE_PATH}?op=detail&sel=${EXPENSE_ID}`, viewports: SHEET, stub: stubLedgerWithExpenses, act: (page) => page.getByTestId('expense-delete').click(), scope: '[data-testid="confirm-modal"]', proofText: '結算也會跟著更新' },
  { name: 'popup-stop-conflicts', path: `/trip/${TRIP}`, viewports: SHEET, act: openStopConflicts, scope: '[data-testid="expense-conflicts"]', proof: 'expense-conflicts-done', proofText: '這個停留點已被刪除' },
  { name: 'popup-expense-conflicts', path: EXPENSE_PATH, viewports: EVERY, stub: stubLedgerWithExpenses, act: openConflicts, scope: '[data-testid="expense-conflicts"]', proof: 'expense-conflicts-done', proofText: '藥妝店 · 被拒絕、請修正' },
  { name: 'popup-repayment-sheet', path: EXPENSE_PATH, viewports: EVERY, stub: stubLedgerForSettlement, act: (page) => page.getByTestId('expense-transfer-repay').first().click(), scope: REPAYMENT_SHEET, proof: 'repayment-amount', proofText: '記還款' },
  { name: 'popup-repayment-fix', path: `${EXPENSE_PATH}?op=settle&repay=${REPAYMENT_ID}`, viewports: SHEET, stub: stubLedgerForSettlement, scope: REPAYMENT_SHEET, proof: 'repayment-amount', proofText: '修正還款' },
  { name: 'popup-expense-menu', path: EXPENSE_PATH, stub: stubLedgerWithExpenses, act: (page) => page.getByTestId('expense-more').click(), scope: '[data-testid="expense-menu"]', proofText: '分帳成員' },
  { name: 'popup-bot-revoke-confirm', path: '/bot/token/at-1', stub: stubAccessTokens, act: (page) => page.getByTestId('my-bot-revoke').click(), scope: '[data-testid="confirm-modal"]', proof: 'confirm-modal-confirm', proofText: '貼在 Bot 設定裡的這組存取權杖會失效' },
  { name: 'popup-bot-connect-leave', ...BOT_CONNECT, act: leaveConnect, scope: '[data-testid="confirm-modal"]', proofText: '放棄這次設定？' },
  { name: 'popup-bot-connect-revoke-old', ...BOT_RECREATE, act: connectThrough('revoke-old', { mode: null }), scope: '[data-testid="confirm-modal"]', proofText: '會立即失去存取權，已經貼在 Bot 裡的設定會失效，無法復原' },
  { name: 'popup-confirm-modal', path: '/account/sessions', act: (page) => page.getByTestId('sessions-revoke-all').click(), scope: '[data-testid="confirm-modal"]', proof: 'revoke-password' },
  { name: 'popup-session-revoke', path: SESSION_IPHONE, viewports: SHEET, act: openSessionRevoke, scope: '[data-testid="confirm-modal"]', proof: 'revoke-password' },
  { name: 'popup-session-revoke-wrong', path: SESSION_IPHONE, viewports: SHEET, stub: stubSessionRevoke(json(errBody('SESSION_REVOKE_PASSWORD_INVALID'), 403)), act: submitSessionRevoke, scope: '[data-testid="confirm-modal"]', proofText: '密碼不正確', intended: '403 /api/account/sessions' },
  { name: 'popup-session-revoke-limited', path: SESSION_IPHONE, stub: stubSessionRevoke({ ...json(errBody('SESSION_REVOKE_RATE_LIMITED'), 429), headers: { 'Retry-After': '600' } }), act: submitSessionRevoke, scope: '[data-testid="confirm-modal"]', proofText: '嘗試次數過多，請在 10 分鐘後再試', intended: '429 /api/account/sessions' },
  { name: 'popup-session-revoke-failed', path: SESSION_IPHONE, stub: stubSessionRevoke(json(errBody('SYS_INTERNAL'), 500)), act: submitSessionRevoke, scope: '[data-testid="confirm-modal"]', proofText: '登出此裝置失敗', intended: '500 /api/account/sessions' },
  { name: 'popup-session-revoke-no-password', path: SESSION_IPHONE, viewports: SHEET, stub: stubNoPassword, act: openSessionRevoke, scope: '[data-testid="confirm-modal"]', proofText: '要先設定密碼' },
  { name: 'popup-conflict-modal', path: '/favorites/8001/add-to-trip', stub: stubFavoriteConflict, act: submitFavoriteToTrip, scope: '[data-testid="conflict-modal"]', proof: 'conflict-modal-summary', intended: '409 /api/poi-favorites' },
  { name: 'popup-input-modal', path: '/explore', act: openRegionInput, scope: '[data-testid="input-modal"]', proof: 'input-modal-field' },
  { name: 'popup-travel-pill-dialog', path: `/trip/${TRIP}`, viewports: SHEET, act: openTravel, scope: TRAVEL_SHEET, proof: 'travel-summary', proofText: '13 分' },
  { name: 'popup-travel-manual', path: `/trip/${TRIP}`, viewports: SHEET, act: openTravelManual, scope: TRAVEL_SHEET, proofText: '請填 1 到 1440 的整數。' },
  { name: 'popup-travel-other', path: `/trip/${TRIP}`, viewports: SHEET, act: openTravelOther, scope: TRAVEL_SHEET, proof: 'travel-min-input' },
  { name: 'popup-travel-discard', path: `/trip/${TRIP}`, viewports: SHEET, act: discardTravel, scope: '.tp-form-discard', proofText: '捨棄變更' },
  { name: 'popup-travel-error', path: `/trip/${TRIP}`, stub: (page) => page.route(/\/segments\/\d+$/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500))), act: failTravel, scope: TRAVEL_SHEET, proof: 'travel-error', proofText: '交通方式沒有存到', intended: `500 /api/trips/${TRIP}/segments` },
  { name: 'popup-note-flight', path: `/trip/${TRIP}/notes/flights`, viewports: EVERY, act: openNote(1), scope: NOTE_SHEET, proof: 'note-field-cabinClass', proofText: '編輯航班' },
  { name: 'popup-note-flight-new', path: `/trip/${TRIP}/notes/flights`, viewports: SHEET, act: addNote, scope: NOTE_SHEET, proof: 'note-submit', proofText: '新增航班', proofAbsent: { selector: '[data-testid="note-delete"]', why: '新增時沒有可刪的東西' } },
  { name: 'popup-note-date', path: `/trip/${TRIP}/notes/flights`, viewports: SHEET, act: openNoteCalendar, scope: NOTE_SHEET, proofText: '2026 年 7 月' },
  { name: 'popup-note-time', path: `/trip/${TRIP}/notes/flights`, viewports: SHEET, act: openNoteClock, scope: NOTE_SHEET, proof: 'note-field-departAt-time' },
  { name: 'popup-note-discard', path: `/trip/${TRIP}/notes/flights`, viewports: SHEET, act: discardNote, scope: '.tp-form-discard', proofText: '捨棄變更' },
  { name: 'popup-note-delete', path: `/trip/${TRIP}/notes/flights`, viewports: SHEET, act: deleteNoteAsk, scope: '[data-testid="confirm-modal"]', proofText: '刪除「NH1863」？' },
  { name: 'popup-note-error', path: `/trip/${TRIP}/notes/flights`, stub: (page) => page.route(/\/notes\/flights\/1$/, (r) => r.fulfill(json(errBody('SYS_INTERNAL'), 500))), act: failNoteSave, scope: NOTE_SHEET, proof: 'note-sheet-error', proofText: '輸入的內容還在', intended: `500 /api/trips/${TRIP}/notes` },
  { name: 'popup-note-lodging', path: `/trip/${TRIP}/notes/lodgings`, viewports: SHEET, act: openNote(1), scope: NOTE_SHEET, proof: 'note-field-bookingNo', proofText: '編輯住宿' },
  { name: 'popup-note-reservation', path: `/trip/${TRIP}/notes/reservations`, viewports: SHEET, act: openNote(1), scope: NOTE_SHEET, proof: 'note-field-kind', proofText: '編輯預訂' },
  { name: 'popup-note-pretrip', path: `/trip/${TRIP}/notes/pretrip`, viewports: SHEET, act: openNote(2), scope: NOTE_SHEET, proof: 'note-return-to-bot', proofText: '交還 Bot 維護' },
  { name: 'popup-note-emergency', path: `/trip/${TRIP}/notes/emergency`, viewports: SHEET, act: openNote(1), scope: NOTE_SHEET, proof: 'note-field-relationship', proofText: '編輯緊急聯絡' },
  { name: 'popup-trip-sheet', path: `/trips?selected=${TRIP}&sheet=map`, viewports: ['desktop'], scope: '[data-testid="trip-sheet"]', proof: 'trip-sheet-tab-map' },
  { name: 'popup-error-banner', path: '/account/sessions', stub: stubLogoutFails, act: (page) => page.getByTestId('sessions-logout').click(), scope: '[data-testid="sessions-error"]', proofText: '登出失敗', noTargets: true, intended: '500 /api/oauth/logout' },
  { name: 'popup-server-status-banner', path: '/favorites', act: goOffline, scope: '[data-testid="server-status-banner"]', proofText: '目前離線', noTargets: true },
  { name: 'popup-toast-error', fleeting: true, path: '/explore', stub: stubSearchFails, act: searchFails, scope: '.tp-toast', proofText: '搜尋失敗', noTargets: true, intended: '500 /api/poi-search' },
  { name: 'popup-toast-online', fleeting: true, path: `/trips?selected=${TRIP}`, act: goOfflineThenOnline, scope: '.tp-toast', proofText: '已恢復連線', noTargets: true },
  // ── #1566：加入行程表單（direct／favorite 兩種模式的獨立畫面）與錨定選單、下拉面板 ──
  { name: 'add-to-trip', path: DIRECT_ADD_PATH, act: pickTripOnly, proof: 'favorites-add-to-trip-submit', proofText: '首里城', proofPath: '/add-to-trip' },
  { name: 'favorite-add-to-trip', path: '/favorites/8001/add-to-trip', stub: stubFavoriteList, act: pickTripOnly, proof: 'favorites-add-to-trip-submit', proofText: '首里城', proofPath: '/favorites/8001/add-to-trip' },
  // 收藏頁有資料的樣子（既有 favorites 場景只拍到空狀態）。
  { name: 'favorites-list', path: '/favorites', viewports: EVERY, stub: stubFavorites, proof: 'favorites-more-8001', proofText: '首里城' },
  { name: 'favorites-pages', path: '/favorites', viewports: SHEET, stub: stubManyFavorites, act: lastFavoritesPage, proof: 'favorites-pagination' },
  { name: 'favorites-selecting', path: '/favorites', viewports: SHEET, stub: stubFavorites, act: selectFavorites, proof: 'favorites-delete-selected', proofAbsent: { selector: '.app-shell-bottom-nav, [data-testid^="favorites-more-"]', why: '多選時底部分頁與每列的「…」都讓位' } },
  { name: 'popup-favorites-filter', path: '/favorites', viewports: ['mobile'], stub: stubFavorites, act: openFavoritesFilter, scope: '[data-testid="favorites-filter-sheet"]', proof: 'favorites-region-東京' },
  { name: 'popup-favorites-sort-menu', path: '/favorites', viewports: SHEET, stub: stubFavorites, act: (page) => page.getByTestId('favorites-more-trigger').click(), scope: '#favorites-more-menu', proof: 'favorites-sort-region' },
  { name: 'popup-favorite-row-menu', path: '/favorites', viewports: SHEET, stub: stubFavorites, act: (page) => page.getByTestId('favorites-more-8001').click(), scope: '#fav-menu-8001', proof: 'favorites-menu-remove-8001' },
  { name: 'trips-list-search', path: '/trips', viewports: EVERY, act: typeSearch('釜山'), proof: 'trips-list-card-busan-trip-2026-Demo', proofAbsent: { selector: `[data-testid="trips-list-card-${TRIP}"]`, why: '邊打邊篩，不符合的行程不該還在' } },
  { name: 'favorites-search', path: '/favorites', viewports: SHEET, stub: stubFavorites, act: filterFavorites, proof: 'favorites-filter-summary', proofText: '景點' },
  { name: 'explore-search', path: '/explore', viewports: SHEET, act: async (page) => { await typeSearch('沖繩')(page); await page.keyboard.press('Enter'); }, proof: 'explore-results', proofText: '搜尋結果' },
  { name: 'explore-region-changed', path: '/explore', viewports: SHEET, act: async (page) => { await typeSearch('沖繩')(page); await page.keyboard.press('Enter'); await page.getByRole('heading', { name: '搜尋結果' }).waitFor(); await page.getByTestId('explore-region-pill').click(); await page.getByTestId('explore-region-option-京都').click(); }, proof: 'explore-search-region', proofText: '在「京都」搜尋「沖繩」' },
  { name: 'trip-detail-long-title', path: `/trips?selected=${TRIP}`, stub: longTripTitle, act: collapseTripTitle, viewports: ['mobile'], proof: 'trips-trip-title', proofText: '圓夢之旅' },
  { name: 'trip-switcher', path: '/map', viewports: EVERY, stub: stubManyTrips, act: openTripSwitcher, scope: '[data-testid="map-trip-picker"]', proofText: '最近的行程' },
  { name: 'trip-switcher-search', path: '/map', stub: stubManyTrips, act: searchTripSwitcher, scope: '[data-testid="map-trip-picker"]', proof: 'map-trip-pick-demo-trip-5' },
  { name: 'popup-trip-card-menu', path: '/trips', viewports: SHEET, act: openTripCardMenu, scope: `[data-testid="trip-card-menu-${TRIP}"]`, proof: `trip-card-menu-delete-${TRIP}` },
  { name: 'popup-trip-card-hold', path: '/trips', viewports: ['mobile', 'pad-portrait'], act: holdOn(`trips-list-card-${TRIP}`, `[data-testid="trip-card-menu-${TRIP}"]`), scope: `[data-testid="trip-card-menu-${TRIP}"]`, proof: `trip-card-menu-delete-${TRIP}` },
  { name: 'popup-trip-actions-menu', path: `/trip/${TRIP}`, viewports: SHEET, act: openTripActionsMenu, scope: `[data-testid="trip-embedded-menu-${TRIP}"]`, proof: `trip-embedded-menu-edit-${TRIP}` },
  { name: 'popup-pdf-without-notes', fleeting: true, path: `/trip/${TRIP}`, viewports: SHEET, act: downloadPdfWithoutNotes, scope: '.tp-toast-region', proofText: '這份 PDF 沒有筆記', intended: '500 /api/trips/' },
  { name: 'popup-trip-actions-menu-viewer', path: `/trip/${TRIP}`, stub: asViewer, act: openTripActionsMenu, scope: `[data-testid="trip-embedded-menu-${TRIP}"]`, proof: `trip-embedded-menu-print-${TRIP}`, proofAbsent: { selector: `[data-testid="trip-embedded-menu-edit-${TRIP}"], [data-testid="trip-embedded-menu-share-${TRIP}"], [data-testid="trip-embedded-menu-archive-${TRIP}"]`, why: '檢視成員不能編輯、分享、歸檔' } },
  { name: 'popup-rail-row-menu', path: `/trip/${TRIP}`, viewports: SHEET, act: openRailRowMenu, scope: '[role="menu"].tp-rail-menu:popover-open', proofText: '調整順序' },
  { name: 'popup-rail-row-hold', path: `/trip/${TRIP}`, viewports: ['mobile', 'pad-portrait'], act: holdOn('timeline-rail-row-102', '#rail-menu-102'), scope: '[role="menu"].tp-rail-menu:popover-open', proofText: '移到其他天' },
  { name: 'trip-sort', path: `/trip/${TRIP}`, viewports: SHEET, act: startSort, proof: 'trip-sort-done' },
  { name: 'popup-trip-select', path: DIRECT_ADD_PATH, act: openTripSelect, scope: '.tp-select-list', proofText: '沖繩' },
  { name: 'popup-trip-time-picker', path: DIRECT_ADD_PATH, act: openTimePicker, scope: '.tp-time-popover', proofText: '23' },
  { name: 'pad-trips-list', path: '/trips', viewports: PAD, act: showTripsList, proof: 'trips-list-page' },
  { name: 'pad-timeline', path: `/trips?selected=${TRIP}`, viewports: PAD, proof: 'trip-hero-trip-title' },
  { name: 'pad-pane-edit', path: `/trip/${TRIP}/stop/101/edit`, viewports: PAD, scope: '[data-testid="app-shell-sheet"]', proof: 'edit-entry-manage-places' },
  { name: 'pad-pane-move', path: `/trip/${TRIP}/stop/101/move`, viewports: PAD, scope: '[data-testid="app-shell-sheet"]', proof: 'entry-action-confirm' },
  { name: 'pad-sidebar', path: `/trips?selected=${TRIP}`, viewports: PAD, act: openSidebar, scope: '[data-testid="app-shell-sidebar"]', proof: `sidebar-trip-${TRIP}` },
  { name: 'pad-map', path: `/trip/${TRIP}/map`, stub: stubNearbyStops, viewports: PAD, proofText: '全部' },
  { name: 'pad-explore', path: '/explore', viewports: PAD, proof: 'explore-search-input' },
  { name: 'pad-expense', path: EXPENSE_PATH, stub: stubLedgerWithExpenses, viewports: PAD, proofText: '海鮮丼' },
  { name: 'pad-expense-detail', path: `${EXPENSE_PATH}?op=detail&sel=${EXPENSE_ID}`, stub: stubLedgerWithExpenses, viewports: PAD, scope: '[data-testid="app-shell-sheet"]', proof: 'expense-detail', proofText: '海鮮丼' },
];

/**
 * 證明畫面是想取證的那一種狀態（兩支 spec 共用）。有 scope 時，彈出層必須可見，
 * proof／proofText 只在彈出層內找。
 * @param {import('@playwright/test').Page} page
 * @param {Scene} scene
 */
async function proveScene(page, scene) {
  const root = scene.scope ? page.locator(scene.scope).first() : page;
  if (scene.scope) await expect(root, `${scene.name} 彈出層沒有開啟`).toBeVisible();
  if (scene.proof) await expect(root.getByTestId(scene.proof)).toBeVisible();
  if (scene.proofText) await expect(root.getByText(scene.proofText).first(), `${scene.name} 沒有出現預期的文字`).toBeVisible();
  if (scene.proofPath) expect(new URL(page.url()).pathname, `${scene.name} 不在預期的路由`).toBe(scene.proofPath);
  if (scene.proofAbsent) expect(await page.locator(scene.proofAbsent.selector).count(), scene.proofAbsent.why).toBe(0);
}

/**
 * 開啟場景到可以操作的狀態（兩支 spec 共用）：進頁、等閒置、跑 act；彈出層再等進場動畫。
 * 呼叫前由各 spec 自己處理 viewport／色彩模式／api mock 與 scene.stub 之前的事件監聽。
 * @param {import('@playwright/test').Page} page
 * @param {Scene} scene
 */
async function openScene(page, scene) {
  if (scene.stub) await scene.stub(page);
  await openPage(page, sceneUrl(scene), { skipMotion: true });
  if (scene.act) await scene.act(page);
  // 彈出層有 150～260ms 的進場動畫（淡入、上滑）；不等它跑完會拍到半透明的過場畫面。
  if (scene.scope) await settled(page, { skipMotion: true });
}

async function openSidebar(page) {
  const open = page.getByTestId('sidebar-toggle-float');
  if (await open.count()) await open.click();
}
async function showTripsList(page) {
  await page.goto(`/trips?selected=${TRIP}`);
  await page.getByRole('button', { name: '返回行程列表' }).click();
  await settled(page);
}

/** 預設 api-mocks 沒涵蓋、但場景頁面會打的端點。沒有它們頁面會落到錯誤態，取證的就不是想看的那一頁。
 * 形狀照 design-review-guard.spec.js 與各 spec 的既有 fixture。 */
async function setupSceneExtras(page) {
  await page.route(new RegExp(`/api/trips/${TRIP}/notes$`), (r) =>
    r.fulfill(json(NOTES)));
  await page.route(new RegExp(`/api/trips/${TRIP}/segments$`), (r) =>
    r.fulfill(json([{ id: 1, tripId: TRIP, fromEntryId: 101, toEntryId: 102, mode: 'driving', submode: null, min: 13, distanceM: 6600, source: 'google', computedAt: 1, updatedAt: 1, noTravel: null }])));
  await page.route(new RegExp(`/api/trips/${TRIP}/health-check$`), (r) => r.fulfill(json({ report: null })));
  await page.route('**/api/dev/apps', (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    return r.fulfill(json({ apps: [{ client_id: 'tp_app', app_name: 'Travel App', client_type: 'public', redirect_uris: [], allowed_scopes: ['openid'], status: 'active', created_at: '2026-09-26T00:00:00Z' }] }));
  });
  // 擋外部地圖服務，避免畫面隨外部狀態飄；路線 API 回空。
  await page.route(/maps\.googleapis\.com/, (r) => r.abort());
  await page.route('**/api/maps/load', (r) => r.fulfill(json({ allowed: true })));
  await page.route('**/api/route**', (r) => r.fulfill(json({ polyline: [], duration: null, distance: 0, approx: true })));
}

module.exports = { TRIP, SCENES, setupSceneExtras, openScene, proveScene, json };
