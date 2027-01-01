// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { SCENES, setupSceneExtras } = require('./hig-scene-fixtures');
const { openPage } = require('./_helpers/page-ready');

const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

const favorite = (id, poiName, poiAddress, poiType) => ({ id, poiId: 100 + id, poiName, poiAddress, poiType, poiRating: null, favoritedAt: '2026-12-01T00:00:00Z', note: null, usages: [] });
const FAVORITES = [
  favorite(1, '美麗海水族館', '沖縄県国頭郡本部町', 'attraction'),
  favorite(2, '通堂拉麵', '沖縄県那覇市', 'restaurant'),
  favorite(3, '景福宮', '서울 종로구', 'attraction'),
];

async function open(page, name, vp = MOBILE, scheme = 'light') {
  const scene = SCENES.find((s) => s.name === name);
  if (!scene) throw new Error(`沒有場景 ${name}`);
  await page.emulateMedia({ colorScheme: scheme });
  await page.setViewportSize(vp);
  await setupApiMocks(page);
  await setupSceneExtras(page);
  if (scene.stub) await scene.stub(page);
  if (name === 'favorites') {
    await page.route(/\/api\/poi-favorites$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FAVORITES) }));
  }
  await openPage(page, scene.path);
  if (scene.proof) await page.getByTestId(scene.proof).first().waitFor();
}

const TOOLBARS = [
  { scene: 'trips-list', add: '新增行程', more: '更多動作：行程清單' },
  { scene: 'expense-ledger', add: '記支出', more: '更多' },
  { scene: 'favorites', add: '新增收藏', filter: '篩選', more: '更多動作：收藏清單' },
];

test('E2E 不向 Google Fonts 下載字型，畫面是否靜止與外部網路無關', async ({ page }) => {
  /** @type {string[]} */
  const fonts = [];
  page.on('request', (r) => { if (new URL(r.url()).hostname === 'fonts.gstatic.com') fonts.push(r.url()); });
  await open(page, 'trips-list', MOBILE);
  expect(await page.evaluate(() => [...document.fonts].map((f) => f.family))).toEqual([]);
  expect(fonts).toEqual([]);
});

for (const { scene, add, filter, more } of TOOLBARS) {
  for (const [vpName, vp] of /** @type {const} */ ([['手機', MOBILE], ['320', { width: 320, height: 568 }], ['桌機', DESKTOP]])) {
    test(`右上是「＋｜…或篩選」一顆膠囊：${scene} · ${vpName}`, async ({ page }) => {
      await open(page, scene, vp);
      const bar = page.getByTestId('titlebar');
      const plus = bar.getByRole('button', { name: add, exact: true });
      const other = bar.getByRole('button', { name: more, exact: true });
      await expect(plus).toBeVisible();
      await expect(other).toBeVisible();
      const m = await plus.evaluate((el, otherName) => {
        const group = /** @type {HTMLElement} */ (el.parentElement);
        const buttons = [...group.children].filter((c) => c.tagName === 'BUTTON');
        const cs = getComputedStyle(group);
        const g = group.getBoundingClientRect();
        const account = document.querySelector('[data-testid="titlebar-account"]');
        const a = account?.getBoundingClientRect();
        return {
          names: buttons.map((b) => b.getAttribute('aria-label')),
          sizes: buttons.map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }),
          pill: parseFloat(cs.borderTopLeftRadius) >= g.height / 2 - 1,
          glass: cs.backdropFilter !== 'none',
          plusBg: getComputedStyle(el).backgroundColor,
          accountLeft: a && a.width > 0 ? a.left : null,
          accountInGroup: !!account && group.contains(account),
          right: g.right,
          otherName,
        };
      }, more);
      expect(m.names, '新增在左、「…」在右；手機的篩選在中間').toEqual(filter && vp.width < 720 ? [add, filter, more] : [add, more]);
      for (const s of m.sizes) expect(s, '點擊範圍').toBeGreaterThanOrEqual(44);
      expect(m.pill, '膠囊形').toBe(true);
      expect(m.glass, '玻璃底').toBe(true);
      expect(m.plusBg, '＋ 不是實心').toBe('rgba(0, 0, 0, 0)');
      if (vp.width < 720) {
        expect(m.accountInGroup).toBe(false);
        expect(m.accountLeft, '帳號鈕獨立在膠囊右側').toBeGreaterThanOrEqual(m.right);
      }
    });
  }
}

for (const { scene, title } of [
  { scene: 'trips-list', title: '我的行程' },
  { scene: 'expense-ledger', title: '分帳' },
  { scene: 'favorites', title: '收藏' },
  { scene: 'bot', title: 'Bot' },
]) {
  test(`沒有可見大標題、內容緊接標題列，讀屏仍有頁面標題：${scene}`, async ({ page }) => {
    await open(page, scene, { width: 390, height: 420 });
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toHaveCount(1);
    const visibleTitle = () => page.evaluate((t) => {
      const h = /** @type {HTMLElement} */ (document.querySelector('h1'));
      const nodes = [h, ...h.querySelectorAll('*')].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent?.includes(t)));
      return nodes.some((n) => { const r = n.getBoundingClientRect(); return r.width > 2 && r.height > 2; });
    }, title);
    expect(await visibleTitle(), '大標題不可見').toBe(false);
    const gap = await page.evaluate(() => {
      const bar = /** @type {HTMLElement} */ (document.querySelector('[data-testid="titlebar"]'));
      const barBottom = bar.getBoundingClientRect().bottom;
      const tops = [...(bar.parentElement?.querySelectorAll('input, button, section, h2') ?? [])]
        .filter((n) => !bar.contains(n)).map((n) => n.getBoundingClientRect()).filter((r) => r.width > 2 && r.height > 2).map((r) => r.top);
      return Math.min(...tops) - barBottom;
    });
    expect(gap, '標題列到第一塊內容的距離').toBeGreaterThanOrEqual(0);
    expect(gap, '標題列到第一塊內容的距離').toBeLessThanOrEqual(28);
    await page.evaluate(() => {
      for (let n = document.querySelector('[data-testid="titlebar"]')?.parentElement; n; n = n.parentElement) n.scrollTop = 300;
    });
    await expect(page.getByTestId('titlebar')).toHaveAttribute('data-scrolled', 'true');
    expect(await visibleTitle(), '捲動後也不出現標題').toBe(false);
  });
}

test('行程一覽：「…」只有匯入行程，不重複新增', async ({ page }) => {
  await open(page, 'trips-list');
  await page.getByRole('button', { name: '更多動作：行程清單' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['匯入行程 JSON']);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: '匯入行程 JSON' }).click();
  await chooser;
});

test('收藏：＋ 到探索，篩選鈕開視窗並標示已套用', async ({ page }) => {
  await open(page, 'favorites');
  const filter = page.getByTestId('titlebar').getByRole('button', { name: /^篩選/ });
  const sheet = page.getByRole('dialog', { name: '篩選收藏' });
  await filter.click();
  await sheet.getByRole('group', { name: '類型' }).getByRole('button', { name: '景點' }).click();
  await sheet.getByRole('radio', { name: /沖繩/ }).check();
  await sheet.getByRole('button', { name: '套用' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(filter).toBeFocused();
  await expect(filter).toHaveAccessibleName('篩選，已套用景點、沖繩');
  await expect(page.getByTestId('favorites-filter-summary')).toContainText('景點');
  await expect(page.getByTestId('favorites-filter-summary')).toContainText('沖繩');
  await page.getByTestId('favorites-filter-summary').getByRole('button', { name: /景點.*清除/ }).click();
  await page.getByTestId('favorites-filter-summary').getByRole('button', { name: /沖繩.*清除/ }).click();
  await expect(filter).toHaveAccessibleName('篩選');
  await page.getByRole('button', { name: '新增收藏' }).click();
  await expect(page).toHaveURL(/\/explore$/);
  await page.getByRole('button', { name: '返回收藏' }).click();
  await expect(page).toHaveURL(/\/favorites$/);
});

async function longTripName(page) {
  await page.getByTestId('expense-trip-title').locator('.tp-titlebar-trip-title-text')
    .evaluate((el) => { el.textContent = '2027 圓夢之旅～滑雪藏王樹冰與銀山溫泉八天七夜大冒險'; });
}

for (const width of [390, 320]) {
  for (const zoom of [1, 2]) {
    test(`分帳：頂部玻璃膠囊切換行程，長名稱截斷、不壓到右側按鈕（${width}px、字級 ${zoom * 100}%）`, async ({ page }) => {
      await open(page, 'expense-ledger', { width, height: 600 });
      if (zoom > 1) await page.addStyleTag({ content: 'html{font-size:200% !important}' });
      await longTripName(page);
      await page.evaluate(() => {
        for (let n = document.querySelector('[data-testid="titlebar"]')?.parentElement; n; n = n.parentElement) n.scrollTop = 300;
      });
      const trigger = page.getByTestId('expense-trip-title');
      await expect(trigger).toBeInViewport();
      const m = await trigger.evaluate((el) => {
        const cs = getComputedStyle(el);
        const text = /** @type {HTMLElement} */ (el.querySelector('.tp-titlebar-trip-title-text'));
        const bar = /** @type {HTMLElement} */ (el.closest('[data-testid="titlebar"]'));
        const r = el.getBoundingClientRect();
        const chevron = /** @type {Element} */ (el.querySelector('svg')).getBoundingClientRect();
        const others = [...bar.querySelectorAll('.tp-titlebar-group, [data-testid="titlebar-account"]')].map((n) => n.getBoundingClientRect());
        return {
          glass: cs.backdropFilter !== 'none', pill: parseFloat(cs.borderTopLeftRadius) >= r.height / 2 - 1,
          left: r.left - bar.getBoundingClientRect().left, right: r.right, height: r.height, chevronRight: chevron.right,
          truncated: text.scrollWidth > text.clientWidth, textWidth: text.clientWidth,
          others: others.map((o) => ({ left: o.left, right: o.right })), barRight: bar.getBoundingClientRect().right,
        };
      });
      expect(m.glass).toBe(true);
      expect(m.pill).toBe(true);
      expect(m.left, '在標題列左側').toBeLessThanOrEqual(20);
      expect(m.height).toBeGreaterThanOrEqual(44);
      expect(m.truncated, '長名稱截斷').toBe(true);
      expect(m.textWidth, '名稱仍看得到').toBeGreaterThan(24);
      expect(m.chevronRight).toBeLessThanOrEqual(m.right);
      expect(m.right).toBeLessThanOrEqual(m.others[0].left);
      expect(m.others[0].right).toBeLessThanOrEqual(m.others[1].left);
      expect(m.others[1].right).toBeLessThanOrEqual(m.barRight);
      await trigger.click();
      await expect(page.getByRole('dialog', { name: '切換行程' })).toBeVisible();
    });
  }
}

for (const width of [390, 320]) {
  test(`行程頁捲過大標題後，標題列的長名稱以「…」截斷、不被右側按鈕蓋住（${width}px）`, async ({ page }) => {
    await open(page, 'trip-detail', { width, height: 700 });
    const trigger = page.getByTestId('trips-trip-title');
    await trigger.locator('.tp-titlebar-trip-title-text').evaluate((el) => { el.textContent = '2027 圓夢之旅～滑雪藏王樹冰與銀山溫泉八天七夜大冒險'; });
    await page.evaluate(() => { window.scrollBy(0, 900); document.querySelector('.app-shell-main')?.scrollBy(0, 900); });
    await expect(trigger).toBeVisible();
    const m = await trigger.evaluate((el) => {
      const text = /** @type {HTMLElement} */ (el.querySelector('.tp-titlebar-trip-title-text'));
      const bar = /** @type {HTMLElement} */ (el.closest('[data-testid="titlebar"]'));
      const edge = (/** @type {string} */ sel) => /** @type {Element} */ (bar.querySelector(sel)).getBoundingClientRect();
      return {
        left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right,
        back: edge('.tp-titlebar-back').right, actions: edge('.tp-titlebar-actions').left,
        truncated: text.scrollWidth > text.clientWidth, ellipsis: getComputedStyle(text).textOverflow, textWidth: text.clientWidth,
      };
    });
    expect(m.left).toBeGreaterThanOrEqual(m.back);
    expect(m.right).toBeLessThanOrEqual(m.actions);
    expect([m.truncated, m.ellipsis]).toEqual([true, 'ellipsis']);
    expect(m.textWidth, '名稱仍看得到').toBeGreaterThan(24);
  });
}

test('地圖的行程下拉與分帳同一個玻璃膠囊；收藏沒有行程下拉', async ({ page }) => {
  const look = (/** @type {string} */ id) => page.getByTestId(id).evaluate((el) => {
    const cs = getComputedStyle(el);
    return { filter: cs.backdropFilter, radius: cs.borderRadius, border: cs.border, shadow: cs.boxShadow, height: cs.height };
  });
  await open(page, 'expense-ledger');
  const expense = await look('expense-trip-title');
  await open(page, 'trip-map');
  expect(await look('map-trip-title')).toEqual(expense);
  expect(expense.filter).not.toBe('none');
  await open(page, 'favorites');
  await expect(page.locator('.tp-titlebar-trip-title')).toHaveCount(0);
});

const luminance = (/** @type {number[]} */ rgb) => {
  const [r, g, b] = rgb.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (/** @type {number[]} */ a, /** @type {number[]} */ b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

async function pixels(page, box) {
  const png = (await page.screenshot({ clip: box })).toString('base64');
  return page.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const cx = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
    cx.drawImage(img, 0, 0);
    const d = cx.getImageData(0, 0, cv.width, cv.height).data;
    const out = [];
    for (let i = 0; i < d.length; i += 4) out.push([d[i], d[i + 1], d[i + 2]]);
    return out;
  }, png);
}

for (const scheme of ['light', 'dark']) {
  for (const [mapName, map] of [['淺色地圖', '#ffffff'], ['深色地圖', '#000000']]) {
    test(`地圖行程下拉與景點卡文字對比 ≥4.5:1：${scheme} · ${mapName}`, async ({ page }) => {
      await open(page, 'trip-map', MOBILE, scheme);
      const check = async (/** @type {string} */ state, /** @type {number} */ atLeast, scope = '') => {
        const targets = await page.evaluate((within) => {
          const all = '.tp-titlebar-trip-title-text, .tp-map-day-tab-eyebrow, .tp-map-entry-card-num, .tp-map-entry-card-day, .tp-map-entry-card-time, .tp-map-entry-card-title';
          const sel = within ? `${within} :is(${all})` : all;
          const probe = document.createElement('canvas').getContext('2d');
          if (!probe) throw new Error('canvas');
          document.querySelectorAll('style[data-hide-text]').forEach((el) => el.remove());
          const found = [...document.querySelectorAll(sel)].map((el) => {
            const r = el.getBoundingClientRect();
            const clip = (el.closest('.tp-map-day-tabs-scroll, .tp-map-entry-cards') ?? document.body).getBoundingClientRect();
            probe.clearRect(0, 0, 1, 1); probe.fillStyle = getComputedStyle(el).color; probe.fillRect(0, 0, 1, 1);
            return {
              cls: String(el.className), text: el.textContent, fg: [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3),
              box: { x: r.x + r.width * 0.2, y: r.y + r.height * 0.25, width: r.width * 0.6, height: r.height * 0.5 },
              inView: r.left >= clip.left && r.right <= clip.right,
            };
          }).filter((t) => t.inView);
          const style = document.createElement('style');
          style.textContent = `${sel} { color: transparent !important; }`;
          style.dataset.hideText = '';
          document.head.appendChild(style);
          return found;
        }, scope);
        expect(targets.length, `${state}量到的文字數`).toBeGreaterThanOrEqual(atLeast);
        for (const t of targets) {
          const worst = Math.min(...(await pixels(page, t.box)).map((bg) => ratio(t.fg, bg)));
          expect(worst, `${state} ${t.cls}「${t.text}」`).toBeGreaterThanOrEqual(4.5);
        }
      };
      const paintMap = async () => {
        await expect(page.locator('.tp-map-entry-card').first()).toBeVisible();
        await page.addStyleTag({ content: `.map-page-body { background: ${map} !important; } .map-page-body > * { visibility: hidden; } *, *::before { transition: none !important; }` });
      };
      await paintMap();
      for (let day = 1; day <= 10; day += 1) {
        await page.locator('.tp-map-entry-card').first().evaluate((el, n) => {
          /** @type {HTMLElement} */ (el.querySelector('.tp-map-entry-card-num')).style.color = `var(--day-text-${n})`;
          /** @type {HTMLElement} */ (el.querySelector('.tp-map-entry-card-day')).style.setProperty('--entry-day-color', `var(--day-text-${n})`);
        }, day);
        await check(`手機全部 Day ${day} 色`, 4, '.tp-map-entry-card:first-child');
      }
      await page.locator('.tp-map-entry-card').first().click();
      await expect(page.locator('.tp-map-entry-card.is-active')).toHaveCount(1);
      await check('單日', 6);
      await page.setViewportSize(DESKTOP);
      await page.reload();
      await page.getByTestId('map-day-overview').click();
      await expect(page.locator('.tp-map-entry-card-day').first()).toBeVisible();
      await paintMap();
      await check('全部', 19);
    });
  }
}

for (const scheme of ['light', 'dark']) {
  test(`地圖的行程下拉、景點卡、Day 列同一種加深的玻璃底：${scheme}`, async ({ page }) => {
    await open(page, 'trip-map', MOBILE, scheme);
    await expect(page.locator('.tp-map-entry-card').first()).toBeVisible();
    const s = await page.evaluate(() => {
      const probe = document.createElement('canvas').getContext('2d');
      if (!probe) throw new Error('canvas');
      return ['.tp-titlebar-trip-title', '.tp-map-entry-card', '.tp-map-day-tabs'].map((sel) => {
        probe.clearRect(0, 0, 1, 1);
        probe.fillStyle = getComputedStyle(/** @type {Element} */ (document.querySelector(sel))).backgroundColor;
        probe.fillRect(0, 0, 1, 1);
        return [...probe.getImageData(0, 0, 1, 1).data];
      });
    });
    expect(s[1]).toEqual(s[0]);
    expect(s[2]).toEqual(s[0]);
    expect(s[0][3] / 255, '不透明度').toBeGreaterThanOrEqual(0.89);
  });

  test(`地圖景點卡與底下的頁面底色分得開：${scheme}`, async ({ page }) => {
    await open(page, 'trip-map', MOBILE, scheme);
    const card = await page.locator('.tp-map-entry-card').first().boundingBox();
    if (!card) throw new Error('沒有景點卡');
    const [inside] = await pixels(page, { x: card.x + card.width / 2, y: card.y + 6, width: 1, height: 1 });
    const body = await page.locator('.map-page-wrap').evaluate((el) => (getComputedStyle(el).backgroundColor.match(/\d+/g) ?? []).map(Number));
    expect(Math.max(...inside.map((v, i) => Math.abs(v - body[i]))), `卡片 ${inside}、頁面底 ${body}`).toBeGreaterThanOrEqual(5);
  });
}
