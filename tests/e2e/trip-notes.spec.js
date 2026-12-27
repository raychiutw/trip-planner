// @ts-check
/**
 * 行程筆記：總覽 → 單類清單 → 在視窗裡編輯、刪除（#1919）。
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { settled } = require('./_helpers/page-ready');

const TRIP_ID = 'okinawa-trip-2026-Ray';

const NOTES_FIXTURE = {
  flights: [
    { id: 1, sortOrder: 0, airline: '中華航空', flightNo: 'CI 120', cabinClass: '', departAirport: 'TPE', arriveAirport: 'OKA', departAt: '2026-07-26T09:35', arriveAt: '2026-07-26T12:00', note: '', version: 0 },
  ],
  lodgings: [
    { id: 1, sortOrder: 0, name: 'Naha Hotel', address: '沖繩縣那霸市', checkInAt: '2026-07-26T15:00', checkOutAt: '2026-07-28T11:00', bookingNo: 'BK-7281', phone: '', note: '', version: 0 },
  ],
  reservations: [
    { id: 1, sortOrder: 0, kind: 'restaurant', title: 'そば処 鶴亀庵', reservedAt: '2026-07-28T12:00', partySize: 4, reservationNo: 'R-9182', phone: '', note: '', version: 0 },
  ],
  pretripNotes: [
    { id: 1, sortOrder: 0, section: '貨幣', title: '貨幣 — 1 TWD ≈ 4.8 JPY', content: '- ATM 手續費低於市區', aiGenerated: 0, aiSource: null, origin: 'human', managedBy: 'human', semanticKey: null, version: 0 },
    { id: 2, sortOrder: 1, section: '電子設備', title: '插頭 — A 型 110V', content: '與台灣相同免轉接頭', aiGenerated: 1, aiSource: 'general-tips', origin: 'ai', managedBy: 'ai', semanticKey: 'tips:power', version: 0, botName: 'MuseBot', botWrittenAt: '2026-12-10 04:00:00' },
  ],
  emergencyContacts: [
    { id: 1, sortOrder: 0, name: '日本警察', relationship: '報案', phone: '110', email: '', kind: 'police', aiGenerated: 0, origin: 'human', managedBy: 'human', semanticKey: null, version: 0 },
    { id: 2, sortOrder: 1, name: '駐那霸辦事處', relationship: '駐外館處', phone: '+81988628603', email: '', kind: 'embassy', aiGenerated: 1, origin: 'ai', managedBy: 'ai', semanticKey: 'emergency:embassy:駐那霸辦事處', version: 0 },
  ],
};

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
  await page.route(new RegExp(`/api/trips/${TRIP_ID}/notes$`), (route) => {
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTES_FIXTURE) });
  });
});

test('五類總覽有數量，點進去是該類清單，瀏覽器返回回到總覽', async ({ page }) => {
  const aiCalls = [];
  page.on('request', (req) => { if (/\/notes\/(ai-state|[^/]+\/generate)$|\/exclusions/.test(req.url())) aiCalls.push(req.url()); });
  await page.goto(`/trip/${TRIP_ID}/notes`);
  await expect(page.getByTestId('trip-notes-tile-flights')).toHaveAccessibleName('航班，1 筆', { timeout: 10000 });
  await expect(page.getByTestId('trip-notes-tile-pretrip')).toHaveAccessibleName('行前須知，2 筆');
  await expect(page.getByTestId('ask-bot-command')).toContainText('的行程筆記');
  await expect(page.getByRole('link', { name: '還沒接 Bot？' })).toHaveAttribute('href', '/bot');

  await page.getByTestId('trip-notes-tile-pretrip').click();
  await expect(page).toHaveURL(new RegExp(`/trip/${TRIP_ID}/notes/pretrip$`));
  await expect(page.getByTestId('note-row-2')).toContainText('Bot 維護');
  await expect(page.getByTestId('note-row-2').getByTestId('note-bot-source')).toHaveText('由 MuseBot 產生於 2026/12/10');
  await expect(page.getByTestId('note-row-1').getByText('Bot 維護', { exact: true })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId('trip-notes-tile-flights')).toBeVisible();
  expect(aiCalls).toEqual([]);
});

test('航班填艙等：日期在欄位下方展開，按 ✓ 才存，清單馬上顯示', async ({ page }) => {
  const patches = [];
  await page.route(new RegExp(`/api/trips/${TRIP_ID}/notes/flights/1$`), (route) => {
    const body = route.request().postDataJSON();
    patches.push(body);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...NOTES_FIXTURE.flights[0], cabinClass: body.cabin_class, departAt: body.depart_at, version: 1 }) });
  });
  await page.goto(`/trip/${TRIP_ID}/notes/flights`);
  await page.getByTestId('note-open-1').click();
  await expect(page.getByRole('dialog', { name: '編輯航班' })).toBeVisible();
  await page.getByTestId('note-field-cabinClass').fill('經濟艙');
  const date = page.getByTestId('note-field-departAt-date');
  const before = (await date.boundingBox())?.height ?? 0;
  await date.getByRole('button').first().click();
  await expect.poll(async () => (await date.boundingBox())?.height ?? 0).toBeGreaterThan(before + 100);
  await date.getByRole('button', { name: /27/ }).first().click();
  expect(patches).toEqual([]);
  await page.getByTestId('note-submit').click();
  await expect(page.getByTestId('note-sheet')).toHaveCount(0);
  expect(patches).toEqual([{ cabin_class: '經濟艙', depart_at: '2026-07-27T09:35', expectedVersion: 0 }]);
  await expect(page.getByTestId('note-row-1')).toContainText('7/27 09:35 出發 · 經濟艙');
});

test('改過按 ✕ 先問；瀏覽器返回也會問，不會離開筆記頁', async ({ page }) => {
  await page.goto(`/trip/${TRIP_ID}/notes`);
  await page.getByTestId('trip-notes-tile-lodgings').click();
  await page.getByTestId('note-open-1').click();
  await page.getByTestId('note-field-note').fill('晚到');
  await page.goBack();
  await expect(page.getByTestId('note-sheet-discard')).toBeVisible();
  await expect(page).toHaveURL(new RegExp('/notes/lodgings$'));
  await page.getByTestId('note-sheet-discard').click();
  await expect(page.getByTestId('note-sheet')).toHaveCount(0);
  await expect(page.getByTestId('note-row-1')).toBeVisible();
});

test('刪除要確認，刪完提示已刪除', async ({ page }) => {
  await page.route(new RegExp(`/api/trips/${TRIP_ID}/notes/pretrip/2\\?expectedVersion=0$`), (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  await page.goto(`/trip/${TRIP_ID}/notes/pretrip`);
  await page.getByTestId('note-open-2').click();
  await page.getByTestId('note-delete').click();
  await expect(page.getByTestId('confirm-modal')).toContainText('會永久刪除，無法復原。');
  await page.getByTestId('confirm-modal-confirm').click();
  await expect(page.getByTestId('note-row-2')).toHaveCount(0);
  await expect(page.locator('.tp-toast-region')).toContainText('已刪除');
});

test('鍵盤拖曳排序後，用新的版本繼續編輯', async ({ page }) => {
  const rows = NOTES_FIXTURE.pretripNotes.map((row) => ({ ...row }));
  const patches = [];
  await page.route(new RegExp(`/api/trips/${TRIP_ID}/notes(/pretrip/.*)?$`), (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...NOTES_FIXTURE, pretripNotes: rows }) });
    patches.push(req.postDataJSON());
    if (req.url().endsWith('/reorder')) {
      rows.reverse().forEach((row) => { row.version += 1; });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...rows[1], title: '換錢', version: 2 }) });
  });
  await page.goto(`/trip/${TRIP_ID}/notes/pretrip`);
  await page.getByRole('button', { name: /^拖移排序：貨幣/ }).focus();
  await page.keyboard.press('Space');
  await settled(page);
  await page.keyboard.press('ArrowDown');
  await settled(page);
  const reread = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().endsWith('/notes'));
  await page.keyboard.press('Space');
  await reread;
  await expect(page.locator('[data-testid^="note-row-"]').first()).toHaveAttribute('data-testid', 'note-row-2');
  await page.getByTestId('note-open-1').click();
  await page.getByTestId('note-field-title').fill('換錢');
  await page.getByTestId('note-submit').click();
  await expect(page.getByTestId('note-sheet')).toHaveCount(0);
  expect(patches).toEqual([
    { items: [{ id: 2, sortOrder: 0 }, { id: 1, sortOrder: 1 }] },
    { title: '換錢', expectedVersion: 1 },
  ]);
});
