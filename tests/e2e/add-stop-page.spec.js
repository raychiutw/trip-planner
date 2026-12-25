// @ts-check
/** 新增停留點視窗（#1916）：真瀏覽器裡的一次加入、請求次數、地圖拖動與舊網址。 */
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { FAKE_GOOGLE_MAPS_SCRIPT } = require('./fake-google-maps');
const { nothingHappensFor } = require('./_helpers/page-ready');

const TRIP = 'okinawa-trip-2026-Ray';
const URL_ = `/trip/${TRIP}/add-stop`;
/** @type {import('@playwright/test').Page} */
let page;
/** @type {{ method: string, path: string, body: any }[]} */
let calls;
const json = (/** @type {unknown} */ body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const of = (/** @type {RegExp} */ path) => calls.filter((c) => path.test(c.path));

test.beforeEach(async ({ page: p }) => {
  page = p;
  calls = [];
  await setupApiMocks(page);
  await page.route(/maps\.googleapis\.com\/maps\/api\/js/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE_MAPS_SCRIPT }));
  await page.route(/\/recompute-travel/, (r) => r.fulfill(json({})));
  await page.route(/\/api\/maps\/load$/, (r) => r.fulfill(json({ allowed: true })));
  await page.route(/\/api\/places\/autocomplete$/, (r) => r.fulfill(json({ predictions: [{ placeId: 'a1', primaryText: '首里城公園', secondaryText: '那霸市首里金城町 1-2' }] })));
  await page.route(/\/api\/places\/resolve/, (r) => r.fulfill(json({ lat: 26.217, lng: 127.719 })));
  page.on('request', (r) => calls.push({ method: r.method(), path: new URL(r.url()).pathname, body: r.method() === 'POST' ? r.postDataJSON() : null }));
});

const submit = () => page.getByTestId('add-stop-confirm');
const heading = () => page.getByTestId('add-stop-page').getByRole('heading', { level: 2 });
const pickSearch = async () => {
  await page.getByTestId('add-stop-search-input').fill('沖繩');
  await page.keyboard.press('Enter');
  await page.getByRole('checkbox', { name: '沖繩美麗海水族館' }).check();
};
const drag = async () => {
  const box = await page.locator('.tp-location-frame').boundingBox();
  if (!box) throw new Error('沒有地圖');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 4 });
  await page.mouse.up();
};

test('搜尋選的和自訂點一次加入：依序兩筆、當天交通只重算一次、回到行程', async () => {
  await page.goto(`${URL_}?day=2`);
  await pickSearch();
  await page.getByTestId('add-stop-tab-custom').click();
  await page.getByTestId('add-stop-custom-name').fill('集合點');
  await page.locator('.tp-location-frame .gm-style').waitFor();
  await drag();
  await expect(page.getByText(/^已選定：/)).toBeVisible();
  await expect(heading()).toHaveText('新增 2 個停留點');
  await submit().click();
  await expect(page.getByTestId('add-stop-page')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP}`));
  await expect.poll(() => of(/recompute-travel$/).length).toBe(1);
  await nothingHappensFor(page, 1000);
  expect(of(/recompute-travel$/)).toHaveLength(1);
  const added = of(/\/entries$/).filter((c) => c.method === 'POST');
  expect(added.map((c) => [c.path.split('/').at(-2), c.body.name, c.body.source])).toEqual([['2', '沖繩美麗海水族館', 'google'], ['2', '集合點', 'custom']]);
});

test('地點打字與換地區都不查；按 Enter 或按鈕各查一次，查過的不重查', async () => {
  await page.goto(`${URL_}?day=1`);
  const region = async (/** @type {string} */ from, /** @type {string} */ to) => {
    await page.getByRole('button', { name: new RegExp(`^地區.*${from}`) }).click();
    await page.getByRole('option', { name: to }).click();
  };
  const result = page.getByRole('checkbox', { name: '沖繩美麗海水族館' });
  await page.getByTestId('add-stop-search-input').pressSequentially('水族館', { delay: 40 });
  await nothingHappensFor(page, 600);
  expect(of(/poi-search$/)).toHaveLength(0);
  await page.keyboard.press('Enter');
  await result.check();
  await region('全部地區', '沖繩');
  await expect(page.getByRole('group', { name: '其他已選的地點' })).toContainText('沖繩美麗海水族館');
  await nothingHappensFor(page, 600);
  expect(of(/poi-search$/)).toHaveLength(1);
  await page.getByRole('button', { name: '在「沖繩」搜尋「水族館」' }).click();
  await expect(page.getByRole('group', { name: '已選 1 個' })).toBeVisible();
  await region('沖繩', '全部地區');
  await expect(page.getByRole('group', { name: '已選 1 個' })).toBeVisible();
  expect(of(/poi-search$/)).toHaveLength(2);
});

test('地址打字時不查；按 Enter 查一次，選候選後地圖移過去，拖開後寫「附近」以外的位置', async () => {
  await page.goto(`${URL_}?day=1&tab=custom`);
  await page.getByTestId('add-stop-custom-address').pressSequentially('首里城', { delay: 40 });
  await nothingHappensFor(page, 600);
  expect(of(/autocomplete$/)).toHaveLength(0);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /首里城公園/ }).click();
  await expect(page.getByText(/已選定：首里城公園/)).toContainText('北緯 26.21700，東經 127.71900');
  expect(of(/autocomplete$/)).toHaveLength(1);
  expect(of(/\/entries$/).filter((c) => c.method === 'POST')).toHaveLength(0);
  await page.locator('.tp-location-frame .gm-style').waitFor();
  await drag();
  await expect(page.getByText(/^已選定：/)).not.toContainText('北緯 26.21700，東經 127.71900');
  const before = await page.getByText(/^已選定：/).textContent();
  await page.getByRole('button', { name: '往北' }).click();
  await expect(page.getByText(/^已選定：/)).not.toHaveText(String(before));
});

test('圖釘尖端在地圖正中央', async () => {
  await page.goto(`${URL_}?day=1&tab=custom`);
  const frame = page.locator('.tp-location-frame');
  await frame.locator('.gm-style').waitFor();
  const [box, pin] = await Promise.all([frame.boundingBox(), page.locator('.tp-location-pin').boundingBox()]);
  if (!box || !pin) throw new Error('量不到圖釘');
  expect(Math.abs(pin.x + pin.width / 2 - (box.x + box.width / 2))).toBeLessThan(1);
  expect(Math.abs(pin.y + (pin.height * 22) / 24 - (box.y + box.height / 2))).toBeLessThan(1.5);
});

for (const [from, day, tab] of [
  ['add-entry?day=2', 'Day 2', '搜尋'],
  ['add-custom-stop?day=2', 'Day 2', '自訂'],
  ['stop/0/change-poi?mode=new&day=2&tab=favorites', 'Day 2', '收藏'],
]) {
  test(`舊網址 ${from} 開新視窗並保留日期，關閉後回到行程`, async () => {
    await page.goto(`/trip/${TRIP}/${from}`);
    await expect(page.getByTestId('add-stop-day')).toContainText(day);
    await expect(page.getByRole('radio', { name: tab })).toBeChecked();
    await expect(page).toHaveURL(new RegExp(`${URL_}\\?day=2`));
    await page.getByRole('button', { name: '取消' }).click();
    await expect(page.getByTestId('add-stop-page')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP}`));
  });
}

test('從行程按「新增停留點」：瀏覽器返回先問要不要捨棄，捨棄後回到行程', async () => {
  await page.goto(`/trips?selected=${TRIP}`);
  await page.getByTestId('trip-add-stop-trigger').click();
  await pickSearch();
  await page.goBack();
  await page.getByTestId('add-stop-page-discard').click();
  await expect(page.getByTestId('add-stop-page')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP}`));
});
