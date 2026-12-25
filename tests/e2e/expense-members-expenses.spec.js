// @ts-check
import { test, expect } from '@playwright/test';
import { pickMenu } from './_helpers/pickMenu.js';
const { setupApiMocks, stubViewerTrip, MOCK_TRIPS_LIST, MOCK_VIEWER_TRIP, MOCK_LEDGER_MEMBERS } = require('./api-mocks');
const { layoutWidth } = require('./_helpers/layout-width');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const [ME, MEI, XIONG] = MOCK_LEDGER_MEMBERS;
const expensePut = (path) => /\/api\/trips\/[^/]+\/expenses\/[^/]+$/.test(path);

function capturePuts(page) {
  const bodies = [];
  page.on('requestfinished', (req) => {
    if (req.method() === 'PUT' && expensePut(new URL(req.url()).pathname)) bodies.push(req.postDataJSON());
  });
  return bodies;
}

test.describe('手機', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await setupApiMocks(page);
  });

  test('記一筆均分支出：付款人是自己、所有預設包含的成員均分', async ({ page }) => {
    const puts = capturePuts(page);
    await page.goto(`/trip/${TRIP}/expense`);
    await page.getByTestId('expense-add').click();
    const sheet = page.getByRole('dialog', { name: '記支出' });
    await expect(sheet.getByTestId('expense-payer').getByRole('button')).toHaveAccessibleName(`付款人 ${ME.name}（你）`);
    await pickMenu(sheet, 'expense-category', '交通');
    await sheet.getByRole('textbox', { name: '金額' }).fill('900');
    await sheet.getByRole('textbox', { name: '名稱' }).fill('計程車');
    await expect(sheet.getByTestId('expense-split-summary')).toHaveText('3 人均分，每人 NT$300');
    await sheet.getByRole('button', { name: '加入' }).click();
    await expect(sheet).toHaveCount(0);

    const row = page.getByTestId('expense-row').filter({ hasText: '計程車' });
    await expect(row).toContainText('NT$900');
    await expect(row).toContainText('你借出 NT$600');
    await expect(row).not.toContainText('尚未同步');
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({ currency: 'TWD', amount: 900, category: 'transport', payerId: ME.id, splitMethod: 'equal' });
    expect(puts[0].splits).toEqual([{ memberId: ME.id }, { memberId: MEI.id }, { memberId: XIONG.id }]);
  });

  test('記一筆只有部分人參與的支出', async ({ page }) => {
    const puts = capturePuts(page);
    await page.goto(`/trip/${TRIP}/expense`);
    await page.getByTestId('expense-add').click();
    const sheet = page.getByRole('dialog', { name: '記支出' });
    await sheet.getByRole('textbox', { name: '金額' }).fill('1000');
    await sheet.getByRole('textbox', { name: '名稱' }).fill('居酒屋');
    await sheet.getByRole('checkbox', { name: new RegExp(XIONG.name) }).uncheck();
    await expect(sheet.getByTestId('expense-split-summary')).toHaveText('2 人均分，每人 NT$500');
    await sheet.getByRole('button', { name: '加入' }).click();

    const row = page.getByTestId('expense-row').filter({ hasText: '居酒屋' });
    await expect(row).toContainText('2 人均分');
    await expect(row).not.toContainText('尚未同步');
    expect(puts[0].splits).toEqual([{ memberId: ME.id }, { memberId: MEI.id }]);
  });

  test('頁面開著時斷網記帳，恢復連線後同步', async ({ page, context }) => {
    const puts = capturePuts(page);
    await page.goto(`/trip/${TRIP}/expense`);
    await expect(page.getByTestId('expense-empty')).toBeVisible();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('tripline-currencies')), '離線記帳要先下載過幣別清單').not.toBeNull();

    const cutOff = (route) => route.abort('internetdisconnected');
    await page.route(/\/api\/trips\/[^/]+\/(expenses|ledger)/, cutOff);
    await context.setOffline(true);
    await page.getByTestId('expense-add').click();
    const sheet = page.getByRole('dialog', { name: '記支出' });
    await sheet.getByRole('textbox', { name: '金額' }).fill('450');
    await sheet.getByRole('textbox', { name: '名稱' }).fill('便利商店');
    await sheet.getByRole('button', { name: '加入' }).click();

    const row = page.getByTestId('expense-row').filter({ hasText: '便利商店' });
    await expect(row).toContainText('尚未同步');
    expect(puts).toHaveLength(0);

    await page.unroute(/\/api\/trips\/[^/]+\/(expenses|ledger)/, cutOff);
    await context.setOffline(false);
    await expect(row).not.toContainText('尚未同步', { timeout: 15000 });
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({ amount: 450, title: '便利商店' });
  });

  test('明細可以編輯金額與刪除', async ({ page }) => {
    await page.goto(`/trip/${TRIP}/expense`);
    await page.getByTestId('expense-add').click();
    const sheet = page.getByRole('dialog', { name: '記支出' });
    await sheet.getByRole('textbox', { name: '金額' }).fill('300');
    await sheet.getByRole('textbox', { name: '名稱' }).fill('咖啡');
    await sheet.getByRole('button', { name: '加入' }).click();
    const row = page.getByTestId('expense-row').filter({ hasText: '咖啡' });
    await expect(row).not.toContainText('尚未同步');

    await row.click();
    await page.getByTestId('expense-edit').click();
    const edit = page.getByRole('dialog', { name: '編輯支出' });
    await edit.getByRole('textbox', { name: '金額' }).fill('360');
    const done = edit.getByRole('button', { name: '儲存' });
    const m = await done.evaluate((el) => {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), radius: parseFloat(cs.borderTopLeftRadius), bg: cs.backgroundColor, text: el.innerText.trim() };
    });
    expect(m.text).toBe('');
    expect(m.w).toBe(m.h);
    expect(m.w).toBeGreaterThanOrEqual(44);
    expect(m.radius).toBeGreaterThanOrEqual(m.w / 2);
    expect(m.bg, '主色實心底').not.toBe('rgba(0, 0, 0, 0)');
    await done.click();
    await expect(page.getByTestId('expense-detail')).toContainText('NT$360');

    await page.getByTestId('expense-delete').click();
    await page.getByRole('alertdialog').getByRole('button', { name: '刪除支出' }).click();
    await expect(page.getByTestId('expense-empty')).toBeVisible();
  });

  test('新增只有名字的分帳成員，之後記支出可以選他', async ({ page }) => {
    await page.goto(`/trip/${TRIP}/expense`);
    await page.getByTestId('expense-more').click();
    await page.getByRole('menuitem', { name: '分帳成員' }).click();
    await page.getByRole('button', { name: '新增成員' }).click();
    await page.getByRole('textbox', { name: '名字' }).fill('阿明的媽媽');
    await page.getByRole('button', { name: '加入' }).click();
    await expect(page.getByTestId('expense-member-row').filter({ hasText: '阿明的媽媽' })).toContainText('沒有帳號');
  });
});

test.describe('viewer', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('看不到任何編輯入口', async ({ page }) => {
    await setupApiMocks(page);
    await stubViewerTrip(page);
    await page.goto(`/trip/${MOCK_VIEWER_TRIP.tripId}/expense`);
    await expect(page.getByTestId('expense-empty')).toBeVisible();
    await expect(page.getByTestId('expense-add')).toHaveCount(0);
    await expect(page.getByTestId('expense-empty-add')).toHaveCount(0);
    await page.getByTestId('expense-more').click();
    await page.getByRole('menuitem', { name: '分帳成員' }).click();
    await expect(page.getByTestId('expense-members')).toBeVisible();
    await expect(page.getByRole('button', { name: '新增成員' })).toHaveCount(0);
  });
});

test.describe('桌機', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.skip(({ isMobile }) => isMobile, '行動裝置模擬會把版面算成手機寬');

  test('新增用 sheet、單擊選取在右欄看明細、Esc 關閉右欄', async ({ page }) => {
    await setupApiMocks(page);
    await page.goto(`/trip/${TRIP}/expense`);
    await page.getByTestId('expense-add').click();
    const sheet = page.getByRole('dialog', { name: '記支出' });
    await sheet.getByRole('textbox', { name: '金額' }).fill('1200');
    await sheet.getByRole('textbox', { name: '名稱' }).fill('晚餐');
    await sheet.getByRole('button', { name: '加入' }).click();

    const row = page.getByTestId('expense-ledger-table').getByTestId('expense-row').filter({ hasText: '晚餐' });
    await row.click();
    await expect(row).toHaveAttribute('aria-selected', 'true');
    const pane = page.getByTestId('expense-op-detail');
    await expect(pane).toContainText('晚餐');
    await expect(pane).toContainText('NT$1,200');

    await page.keyboard.press('Escape');
    await expect(pane).toHaveCount(0);

    await row.click({ button: 'right' });
    await expect(page.getByRole('menu', { name: '支出動作' })).toBeVisible();
    await page.getByRole('menuitem', { name: '複製一筆' }).click();
    await expect(page.getByRole('dialog', { name: '記支出' }).getByRole('textbox', { name: '金額' })).toHaveValue('1200');
  });
});

for (const [name, viewport, bottom] of [['手機', { width: 390, height: 844 }, true], ['iPad', { width: 834, height: 1194 }, false], ['桌機', { width: 1280, height: 800 }, false]]) {
  test.describe(`記支出視窗的外形：${name}`, () => {
    test.use({ viewport });
    test.skip(({ isMobile }) => isMobile, '行動裝置模擬會改變版面寬度');

    test(`${bottom ? '貼著底部的圓角視窗' : '置中視窗'}，左 ✕ 右 ✓，金額在最上面；填過再按 ✕ 會問`, async ({ page }) => {
      await setupApiMocks(page);
      await page.goto(`/trip/${TRIP}/expense?op=expense`);
      const sheet = page.getByRole('dialog', { name: '記支出' });
      await expect(sheet).toBeVisible();
      await expect.poll(async () => {
        const b = await sheet.boundingBox();
        return bottom ? Math.round(b.y + b.height) : Math.round(Math.abs(b.x + b.width / 2 - await layoutWidth(page) / 2));
      }).toBe(bottom ? viewport.height : 0);
      const radius = await sheet.evaluate((el) => { const cs = getComputedStyle(el); return [cs.borderTopLeftRadius, cs.borderBottomLeftRadius].map(parseFloat); });
      expect(radius[0]).toBeGreaterThan(12);
      if (!bottom) expect(radius[1]).toBeGreaterThan(12);

      const x = async (l) => (await l.boundingBox()).x;
      const close = sheet.getByRole('button', { name: '取消' });
      const add = sheet.getByRole('button', { name: '加入' });
      expect(await x(close)).toBeLessThan(await x(add));
      const y = async (l) => (await l.boundingBox()).y;
      const amount = sheet.getByRole('textbox', { name: '金額' });
      expect(await y(amount)).toBeLessThan(await y(sheet.getByRole('textbox', { name: '名稱' })));

      await amount.fill('900');
      await close.click();
      await page.getByRole('button', { name: '捨棄變更' }).click();
      await expect(sheet).toHaveCount(0);
      await expect(page.getByTestId('expense-row')).toHaveCount(0);
    });
  });
}
