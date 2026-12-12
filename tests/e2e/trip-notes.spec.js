// @ts-check
/**
 * Trip Notes E2E happy path — v2.34.x 行程筆記 PR17
 *
 * Verify:
 *   - /trip/:id/notes renders 5 sections with TitleBar + trip name
 *   - Each section has correct meta count
 *   - 沒有 AI 生成按鈕、不查 AI 狀態；「請你的 Bot 處理」與 Bot 來源標示
 *   - Click section head → expand/collapse
 *   - Empty trip → empty hero with 5 dot progress
 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP_ID = 'okinawa-trip-2026-Ray';

async function ensureSectionOpen(page, key) {
  const head = page.getByTestId(`trip-notes-section-head-${key}`);
  await expect(head).toBeVisible();
  if ((await head.getAttribute('aria-expanded')) !== 'true') {
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
  }
}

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

test.describe('TripNotesPage E2E happy path', () => {
  test('render header + 5 section accordion', async ({ page }) => {
    await page.goto(`/trip/${TRIP_ID}/notes`);
    await expect(page.getByTestId('trip-notes-page')).toBeVisible({ timeout: 10000 });

    // v2.57.x：外殼從 TitleBar 換成 OperationShell 的共用 StackPanelHeader（‹/✕）。
    await expect(page.getByTestId('stack-panel-header')).toContainText('行程筆記');

    // 5 section render
    await expect(page.getByTestId('trip-notes-section-flights')).toBeVisible();
    await expect(page.getByTestId('trip-notes-section-lodgings')).toBeVisible();
    await expect(page.getByTestId('trip-notes-section-reservations')).toBeVisible();
    await expect(page.getByTestId('trip-notes-section-pretrip')).toBeVisible();
    await expect(page.getByTestId('trip-notes-section-emergency')).toBeVisible();
  });

  test('section meta counts correct (per fixture)', async ({ page }) => {
    await page.goto(`/trip/${TRIP_ID}/notes`);
    await expect(page.getByTestId('trip-notes-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('trip-notes-section-flights')).toContainText('1 個航段');
    await expect(page.getByTestId('trip-notes-section-lodgings')).toContainText('1 間');
    await expect(page.getByTestId('trip-notes-section-reservations')).toContainText('1 筆');
    await expect(page.getByTestId('trip-notes-section-pretrip')).toContainText('2 項');
    await expect(page.getByTestId('trip-notes-section-emergency')).toContainText('2 個聯絡人');
  });

  test('沒有 AI 生成按鈕也不查 AI 狀態；請你的 Bot 處理與 Bot 來源標示', async ({ page }) => {
    const aiCalls = [];
    page.on('request', (req) => { if (/\/notes\/(ai-state|[^/]+\/generate)$/.test(req.url())) aiCalls.push(req.url()); });
    await page.goto(`/trip/${TRIP_ID}/notes`);
    await expect(page.getByTestId('trip-notes-page')).toBeVisible({ timeout: 10000 });
    await ensureSectionOpen(page, 'pretrip');
    await ensureSectionOpen(page, 'emergency');
    await expect(page.getByTestId('trip-notes-ai-btn-pretrip')).toHaveCount(0);
    await expect(page.getByTestId('trip-notes-ai-btn-emergency')).toHaveCount(0);
    await expect(page.getByTestId('pretrip-row-2').getByTestId('note-bot-source')).toHaveText('由 MuseBot 產生於 2026/12/10');
    await expect(page.getByTestId('pretrip-row-1').getByTestId('note-bot-source')).toHaveCount(0);

    await page.getByRole('button', { name: '請你的 Bot 處理' }).click();
    await expect(page.getByTestId('ask-bot-command')).toContainText('的行程筆記');
    await expect(page.getByRole('link', { name: '還沒接 Bot？' })).toHaveAttribute('href', '/bot');
    expect(aiCalls).toEqual([]);
  });

  test('Bot 維護的項目標「Bot 維護」，沒有已排除項目入口；刪除只提示已刪除、不查排除清單', async ({ page }) => {
    const exclusionCalls = [];
    page.on('request', (req) => { if (/\/exclusions/.test(req.url())) exclusionCalls.push(req.url()); });
    await page.route(new RegExp(`/api/trips/${TRIP_ID}/notes/pretrip/2$`), (route) => {
      if (route.request().method() !== 'DELETE') return route.fallback();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });
    await page.goto(`/trip/${TRIP_ID}/notes`);
    await expect(page.getByTestId('trip-notes-page')).toBeVisible({ timeout: 10000 });
    await ensureSectionOpen(page, 'pretrip');
    await ensureSectionOpen(page, 'emergency');
    await expect(page.getByTestId('pretrip-row-2').getByText('Bot 維護', { exact: true })).toBeVisible();
    await expect(page.getByTestId('emergency-row-2').getByText('Bot 維護', { exact: true })).toBeVisible();
    await expect(page.getByTestId('pretrip-row-1').getByText('Bot 維護', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/AI 產生|已排除/)).toHaveCount(0);

    await page.getByTestId('pretrip-delete-2').click();
    await expect(page.getByTestId('confirm-modal')).toContainText('將被刪除，此操作無法復原。');
    await page.getByTestId('confirm-modal-confirm').click();
    await expect(page.getByTestId('pretrip-row-2')).toHaveCount(0);
    await expect(page.locator('.tp-toast-region')).toContainText('已刪除');
    expect(exclusionCalls).toEqual([]);
  });

  test('empty trip → empty hero with 5 dot progress', async ({ page }) => {
    await page.route(new RegExp(`/api/trips/${TRIP_ID}/notes$`), (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [] }),
      });
    });
    await page.goto(`/trip/${TRIP_ID}/notes`);
    await expect(page.getByTestId('trip-notes-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('trip-notes-empty-hero')).toBeVisible();
    await expect(page.getByTestId('trip-notes-empty-hero')).toContainText('建立行程筆記');
  });
});
