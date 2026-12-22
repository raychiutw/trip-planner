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
  await hero.evaluate((el) => new Promise((resolve, reject) => {
    const started = performance.now();
    let last = el.getBoundingClientRect().top;
    let stillSince = started;
    let frames = 0;
    const tick = () => {
      const now = performance.now();
      const top = el.getBoundingClientRect().top;
      if (Math.abs(top - last) >= 0.5) { stillSince = now; frames = 0; }
      last = top;
      frames += 1;
      if (now - stillSince >= 800 && frames >= 20) return resolve(undefined);
      if (now - started > 15000) return reject(new Error('捲動 15 秒內沒有停下'));
      return requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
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
      const day1 = await jumpAndMeasure(page, 1);

      for (const m of [day1, day2]) {
        expect(m.scrollMargin).toBeCloseTo(m.token, 0);
        expect(m.gap).toBeGreaterThan(0);
      }
      expect(Math.abs(day1.gap - day2.gap)).toBeLessThanOrEqual(1);
    });
  });
}
