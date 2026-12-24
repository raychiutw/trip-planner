// @ts-check
/** 停留點卡片（#1933）：真實版面量測與就地編輯。規則在 DESIGN.md「Stop Card」。 */
import { test, expect } from '@playwright/test';
const { setupApiMocks, MOCK_DAY1_OKINAWA } = require('./api-mocks');

const TRIP = 'okinawa-trip-2026-Ray';
const day1 = { ...MOCK_DAY1_OKINAWA, timeline: MOCK_DAY1_OKINAWA.timeline.map((e, i) => (i ? e : { ...e, startTime: '09:00', endTime: '10:30' })) };
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

const open = async (page, width, height) => {
  await page.setViewportSize({ width, height });
  await setupApiMocks(page);
  await page.route(new RegExp(`/api/trips/${TRIP}/days\\?all=1$`), (r) => r.fulfill(json([day1])));
  await page.route(new RegExp(`/api/trips/${TRIP}/days/1$`), (r) => r.fulfill(json(day1)));
  await page.goto(`/trip/${TRIP}`);
  await expect(page.getByTestId('timeline-rail-card-101')).toBeVisible();
};

for (const [name, w, h] of /** @type {const} */ ([['手機', 390, 844], ['iPad', 834, 1194], ['桌機', 1280, 800]])) {
  test(`每張卡片：沒有邊框、序號對齊名稱、交通段對齊卡片、點擊區至少 44 而且不重疊 · ${name}`, async ({ page }) => {
    await open(page, w, h);
    await page.getByTestId('timeline-rail-toggle-101').click();
    const bad = await page.evaluate(() => {
      const out = [];
      for (const card of document.querySelectorAll('.tp-rail-card')) {
        const id = card.getAttribute('data-testid');
        const box = card.getBoundingClientRect();
        if (getComputedStyle(card).borderLeftWidth !== '0px') out.push(`${id} 有邊框`);
        const mid = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
        const name = card.querySelector('.tp-rail-name');
        const dot = card.parentElement.querySelector('.tp-rail-dot');
        if (Math.abs(mid(dot) - mid(name)) > 1.5) out.push(`${id} 序號差 ${mid(dot) - mid(name)}`);
        const pill = card.closest('.tp-rail-row-wrap').querySelector('.tp-travel-pill-wrap');
        if (pill && Math.abs(pill.getBoundingClientRect().left - box.left) > 0.5) out.push(`${id} 交通段沒有對齊`);
        const hits = [...card.querySelectorAll('button, a[href], [role="button"]')].map((el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el, '::after');
          const grow = s.content !== 'none' && s.position === 'absolute' ? -parseFloat(s.top) : 0;
          return { el, t: r.top - grow, b: r.bottom + grow, l: r.left, r: r.right };
        }).filter((r) => r.r - r.l > 0);
        for (const x of hits) {
          if (Math.min(x.r - x.l, x.b - x.t) < 43.9) out.push(`${id}「${x.el.textContent}」${x.r - x.l}x${x.b - x.t}`);
          for (const y of hits) {
            if (x === y) continue;
            if (Math.min(x.r, y.r) - Math.max(x.l, y.l) > 0.5 && Math.min(x.b, y.b) - Math.max(x.t, y.t) > 0.5) out.push(`${id}「${x.el.textContent}」和「${y.el.textContent}」重疊`);
          }
        }
      }
      return out;
    });
    expect(bad).toEqual([]);
  });
}

test('改時間：滾輪停在目前的時間，存失敗後即使重新讀取資料，輸入仍在', async ({ page }) => {
  await open(page, 390, 844);
  await page.route(/\/entries\/101$/, (r) => r.fulfill(json({ error: { code: 'SYS_INTERNAL', message: '伺服器錯誤' } }, 500)));
  await page.getByTestId('timeline-rail-time-chip-101').click();
  const editor = page.getByTestId('timeline-rail-time-edit-101');
  await editor.getByRole('button', { name: '10:30，結束時間' }).click();
  await expect.poll(() => editor.locator('[data-h="10"]').evaluate((cell) => {
    const col = cell.parentElement.getBoundingClientRect();
    const r = cell.getBoundingClientRect();
    return Math.abs(r.top + r.height / 2 - col.top - col.height / 2);
  }), '目前的時間要在滾輪中間').toBeLessThan(30);
  await editor.locator('[data-h="11"]').click();
  const reread = page.waitForResponse(/\/days\/1$/);
  await editor.getByRole('button', { name: '完成' }).click();
  await reread;
  await expect(editor.getByRole('alert')).toHaveText('時間儲存失敗，請稍後再試');
  await expect(editor.getByRole('button', { name: '11:30，結束時間' })).toBeVisible();
  await page.getByRole('link', { name: '分帳' }).click();
  await expect(page.getByTestId('confirm-modal')).toContainText('捨棄變更？');
  await expect(page).toHaveURL(new RegExp(`selected=${TRIP}`));
});

test('存好備註後卡片維持展開', async ({ page }) => {
  await open(page, 390, 844);
  await page.getByTestId('timeline-rail-toggle-101').click();
  await page.getByTestId('timeline-rail-note-value-101').click();
  await page.getByTestId('timeline-rail-note-input-101').fill('改走小路');
  await page.route(/\/entries\/101\/pois\/101$/, (r) => r.fulfill(json({})));
  const reread = page.waitForResponse(/\/days\/1$/);
  await page.getByTestId('timeline-rail-note-close-101').click();
  await reread;
  await expect(page.getByTestId('timeline-rail-note-input-101')).toHaveCount(0);
  await expect(page.getByTestId('timeline-rail-toggle-101')).toHaveAttribute('aria-expanded', 'true');
});
