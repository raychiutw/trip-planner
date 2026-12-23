// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP = 'okinawa-trip-2026-Ray';
const LONG = '特急'.repeat(50) + 'A'.repeat(100);
const DAYS = [{
  id: 1, dayNum: 1, date: '2026-07-01', dayOfWeek: '三', label: '那霸市區',
  timeline: [
    { id: 101, sortOrder: 0, startTime: '09:00', stopPois: [{ poiId: 1, sortOrder: 1, name: '首里城' }], travel: { type: 'transit', min: 30, desc: LONG } },
    { id: 102, sortOrder: 1, startTime: '11:00', stopPois: [{ poiId: 2, sortOrder: 1, name: '國際通' }], travel: { type: 'car', sameplace: true, desc: '10:05 特急' } },
    { id: 103, sortOrder: 2, startTime: '13:00', stopPois: [{ poiId: 3, sortOrder: 1, name: '牧志公設市場' }], travel: null },
  ],
}];
const SEGMENT = { tripId: TRIP, mode: 'transit', submode: 'train', source: 'manual', min: 30, distanceM: null, computedAt: 1, updatedAt: 1, noTravel: null };
const SEGMENTS = [
  { ...SEGMENT, id: 1, fromEntryId: 101, toEntryId: 102, description: LONG },
  { ...SEGMENT, id: 2, fromEntryId: 102, toEntryId: 103, noTravel: 1, min: null, description: '10:05 特急' },
];
const NOTES = { flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [] };

const SURFACES = [
  { name: '時間軸', url: `/trips?selected=${TRIP}`, testId: 'travel-desc' },
  { name: '列印', url: `/trip/${TRIP}/print`, testId: 'print-travel-desc' },
  { name: '分享頁', url: '/s/share-token', testId: 'print-travel-desc' },
];

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '只在 chromium 專案跑');
  await setupApiMocks(page);
  await page.route(new RegExp(`/api/trips/${TRIP}/segments$`), (route) => route.fulfill({ json: SEGMENTS }));
  await page.route(new RegExp(`/api/trips/${TRIP}/days\\?all=1$`), (route) => route.fulfill({ json: DAYS }));
  await page.route(new RegExp(`/api/trips/${TRIP}/notes$`), (route) => route.fulfill({ json: NOTES }));
  await page.route(/\/api\/share\/share-token$/, (route) => route.fulfill({
    json: { meta: { name: '沖繩' }, days: DAYS, notes: NOTES, sharedBy: 'Ray' },
  }));
});

for (const { name, url, testId } of SURFACES) {
  for (const width of [390, 1280]) {
    test(`${name}顯示完整交通說明，長字串折行不溢出：${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(url);
      const descs = page.getByTestId(testId);
      await expect(descs).toHaveCount(2);
      await expect(descs.first()).toContainText(LONG);
      await expect(descs.last()).toContainText('10:05 特急');
      const m = await descs.first().evaluate((el) => {
        const row = /** @type {HTMLElement} */ (el.closest('.tp-rail-row-wrap, .tp-print-entry'));
        return {
          right: el.getBoundingClientRect().right,
          rowRight: row.getBoundingClientRect().right,
          clipped: el.scrollWidth > el.clientWidth && getComputedStyle(el).overflow !== 'visible',
          height: el.getBoundingClientRect().height,
          line: parseFloat(getComputedStyle(el).fontSize),
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(m.right).toBeLessThanOrEqual(m.rowRight + 0.5);
      expect(m.clipped).toBe(false);
      expect(m.height).toBeGreaterThan(m.line * 2);
      expect(m.pageOverflow).toBeLessThanOrEqual(0);
    });
  }
}
