// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_DAY1_OKINAWA } = require('./api-mocks');

const TRIP = 'okinawa-trip-2026-Ray';
const template = MOCK_DAY1_OKINAWA.timeline[1];
const stop = (id, dayId, sortOrder, title) => ({
  ...template, id, dayId, sortOrder, title, time: null, startTime: null, endTime: null,
  master: { ...template.master, poiId: id, name: title }, stopPois: [{ ...template.stopPois[0], poiId: id, name: title }],
});

/** 行為和 API 相同的行程：batch 只改收到的欄位，讀取時依 sort_order、id 排序。 */
async function setup(page, stops) {
  await setupApiMocks(page);
  const batches = [];
  const day = (n) => ({
    id: n, dayNum: n, date: `2026-07-0${n}`, dayOfWeek: '三', label: `第${n}天`,
    timeline: stops.filter((s) => s.dayId === n).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
  });
  await page.route(/\/api\/trips\/[^/]+\/days(\/\d+)?(\?.*)?$/, (r) => {
    const one = /\/days\/(\d+)/.exec(new URL(r.request().url()).pathname);
    return r.fulfill({ json: one ? day(Number(one[1])) : [1, 2, 3].map(day) });
  });
  await page.route('**/api/trips/*/entries/batch', (r) => {
    const { updates } = r.request().postDataJSON();
    batches.push(updates);
    for (const u of updates) {
      const s = stops.find((x) => x.id === u.id);
      if (u.sort_order !== undefined) s.sortOrder = u.sort_order;
      if (u.day_id != null) s.dayId = u.day_id;
    }
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto(`/trips?selected=${TRIP}&sort=1`);
  await expect(page.getByRole('button', { name: /拖拉排序/ })).toHaveCount(stops.length);
  return { batches, order: (n) => day(n).timeline.map((s) => s.id) };
}

const row = (page, id) => page.getByTestId(`timeline-rail-row-${id}`);
const center = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

async function drag(page, id, target) {
  await page.evaluate(() => document.fonts.ready);
  const from = await center(row(page, id).getByRole('button', { name: /拖拉排序/ }));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 12, { steps: 3 });
  const to = await target();
  await page.mouse.move(from.x, to.y, { steps: 12 });
  await page.waitForTimeout(100);
  const settled = await target();
  await page.mouse.move(from.x, settled.y, { steps: 3 });
  await page.mouse.up();
}

const railOf = (page, day) => page.locator('.tp-rail-body').nth(day - 1);
const GAPPED = () => [
  stop(11, 1, 0, '首里城'), stop(12, 1, 1, '波上宮'),
  stop(21, 2, 0, '美國村'), stop(22, 2, 5, '殘波岬'), stop(23, 2, 9, '萬座毛'),
];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
});

test('目標日的順序有空號時，仍放在拖曳的位置', async ({ page }) => {
  const trip = await setup(page, GAPPED());
  await drag(page, 12, () => center(row(page, 23)));
  await expect.poll(() => trip.batches.length).toBe(1);
  expect(trip.order(2)).toEqual([21, 22, 12, 23]);
  expect(trip.order(1)).toEqual([11]);
  await expect(railOf(page, 2).getByTestId(/^timeline-rail-row-\d+$/)).toHaveCount(4);
  await expect(railOf(page, 2).getByTestId(/^timeline-rail-row-\d+$/).nth(2)).toContainText('波上宮');
  expect(trip.batches[0].map((/** @type {any} */ u) => u.sort_order), '整天重編').toEqual([0, 1, 2, 3]);
});

test('拖到目標日的空白處會排在最後', async ({ page }) => {
  const trip = await setup(page, GAPPED());
  await drag(page, 12, async () => {
    const b = await railOf(page, 2).boundingBox();
    const last = await row(page, 23).boundingBox();
    return { x: b.x + 20, y: (last.y + last.height + b.y + b.height) / 2 + 2 };
  });
  await expect.poll(() => trip.batches.length).toBe(1);
  expect(trip.order(2)).toEqual([21, 22, 23, 12]);
});

test('拖到還沒有停留點的那天', async ({ page }) => {
  const trip = await setup(page, GAPPED());
  await drag(page, 23, () => center(railOf(page, 3)));
  await expect.poll(() => trip.batches.length).toBe(1);
  expect(trip.order(3)).toEqual([23]);
  expect(trip.order(2)).toEqual([21, 22]);
});

test('同一天拖到最後一個下方的空白處，仍排在最後', async ({ page }) => {
  const trip = await setup(page, GAPPED());
  await drag(page, 21, async () => {
    const b = await railOf(page, 2).boundingBox();
    return { x: b.x + 20, y: b.y + b.height - 2 };
  });
  await expect.poll(() => trip.batches.length).toBe(1);
  expect(trip.order(2)).toEqual([22, 23, 21]);
});
