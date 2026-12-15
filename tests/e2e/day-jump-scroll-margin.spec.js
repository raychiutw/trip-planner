// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');

const TRIP = 'okinawa-trip-2026-Ray';

test.beforeEach(async ({ page }) => {
  await setupApiMocks(page);
});

async function jumpAndMeasure(page, dayNum) {
  await page.getByTestId(`dn-day-${dayNum}`).click();
  const hero = page.locator(`#day${dayNum}`);
  let last = NaN;
  await expect.poll(async () => {
    const top = await hero.evaluate((el) => el.getBoundingClientRect().top);
    const settled = Math.abs(top - last) < 0.5;
    last = top;
    return settled;
  }, { intervals: [150], timeout: 5000 }).toBe(true);
  return page.evaluate((n) => {
    const heroEl = /** @type {HTMLElement} */ (document.getElementById(`day${n}`));
    const strip = /** @type {HTMLElement} */ (document.getElementById('navPills'));
    const probe = document.createElement('div');
    probe.style.height = 'var(--anchor-scroll-margin)';
    document.body.appendChild(probe);
    const token = probe.getBoundingClientRect().height;
    probe.remove();
    return {
      gap: heroEl.getBoundingClientRect().top - strip.getBoundingClientRect().bottom,
      scrollMargin: parseFloat(getComputedStyle(heroEl).scrollMarginTop),
      token,
    };
  }, dayNum);
}

for (const [name, size] of [['桌機 1280', { width: 1280, height: 800 }], ['手機 390', { width: 390, height: 844 }]]) {
  test.describe(name, () => {
    test.use({ viewport: size });

    test('點 Day 跳轉：標題落在 Day 條下方，各天間距一致，位移以 --anchor-scroll-margin 為準', async ({ page }) => {
      await page.goto(`/trips?selected=${TRIP}`);
      await expect(page.getByTestId('dn-day-3')).toBeVisible();
      await expect(page.locator('#day3')).toBeAttached();

      const day2 = await jumpAndMeasure(page, 2);
      const day3 = await jumpAndMeasure(page, 3);

      for (const m of [day2, day3]) {
        expect(m.scrollMargin).toBeCloseTo(m.token, 0);
        expect(m.gap).toBeGreaterThan(0);
      }
      expect(Math.abs(day2.gap - day3.gap)).toBeLessThanOrEqual(1);
    });
  });
}
