// @ts-check
import { test, expect } from '@playwright/test';
const { setupApiMocks } = require('./api-mocks');
const { SCENES, setupSceneExtras } = require('./hig-scene-fixtures');

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '只在 chromium 專案跑');
});

const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

async function open(page, name, vp = MOBILE) {
  const scene = SCENES.find((s) => s.name === name);
  if (!scene) throw new Error(`沒有場景 ${name}`);
  await page.setViewportSize(vp);
  await setupApiMocks(page);
  await setupSceneExtras(page);
  if (scene.stub) await scene.stub(page);
  await page.goto(scene.path);
  await page.waitForLoadState('networkidle');
  if (scene.proof) await page.getByTestId(scene.proof).first().waitFor();
  await page.waitForTimeout(300);
}

const MAIN_TABS = [
  { scene: 'trips-list', title: '我的行程' },
  { scene: 'favorites', title: '收藏' },
  { scene: 'bot', title: 'Bot' },
  { scene: 'expense-ledger', title: '分帳' },
];

async function inlineTitle(page) {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="titlebar"]');
    const el = bar?.querySelector('[data-titlebar-title]');
    if (!bar || !el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const body = document.body.getBoundingClientRect();
    return {
      text: el.textContent?.trim() ?? '',
      shown: cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5 && r.width > 0,
      offCenter: Math.abs(r.left + r.width / 2 - (body.left + body.width / 2)),
    };
  });
}

async function scrollContent(page, dy) {
  await page.mouse.move(195, 300);
  await page.mouse.wheel(0, dy);
  await page.waitForTimeout(500);
}

for (const { scene, title } of MAIN_TABS) {
  test(`主分頁有大標題，捲動後標題列出現置中 inline 標題：${scene}`, async ({ page }) => {
    await open(page, scene, { width: 390, height: 420 });
    const h1 = page.getByRole('heading', { level: 1, name: title, exact: true });
    await expect(h1).toBeVisible();
    const big = await h1.evaluate((el) => ({
      inBar: !!el.closest('[data-testid="titlebar"]'),
      size: parseFloat(getComputedStyle(el).fontSize),
    }));
    expect(big.inBar, '大標題在內容裡、不在標題列裡').toBe(false);
    expect(big.size, '大標題字級（34pt 等級）').toBeGreaterThanOrEqual(32);

    const before = await inlineTitle(page);
    expect(before, '標題列要有 inline 標題元素').not.toBeNull();
    expect(before.shown, '在頂端時 inline 標題不顯示').toBe(false);

    await scrollContent(page, 400);
    const after = await inlineTitle(page);
    expect(after.shown, '捲過大標題後 inline 標題出現').toBe(true);
    expect(after.text).toBe(title);
    expect(after.offCenter, 'inline 標題水平置中').toBeLessThanOrEqual(4);
  });
}

async function scrollEdge(page) {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="titlebar"]');
    const cs = getComputedStyle(bar, '::before');
    return { scrolled: bar.getAttribute('data-scrolled'), bg: cs.backgroundColor, mask: cs.maskImage || cs.webkitMaskImage, opacity: cs.opacity };
  });
}

const anyAlpha = (c) => { const slash = c.match(/\/\s*([\d.]+)\s*\)$/); return slash ? parseFloat(slash[1]) : alpha(c); };

test('捲動後標題列底下的 scroll edge 是半透明漸層（對照）：trips-list', async ({ page }) => {
  await open(page, 'trips-list', { width: 390, height: 420 });
  await scrollContent(page, 400);
  const edge = await scrollEdge(page);
  expect(edge.scrolled).toBe('true');
  expect(edge.opacity).toBe('1');
  expect(anyAlpha(edge.bg), `一般模式 scroll edge 半透明（${edge.bg}）`).toBeLessThan(1);
});

for (const pref of [
  { name: 'reduced-transparency', feature: { name: 'prefers-reduced-transparency', value: 'reduce' } },
  { name: 'prefers-contrast', feature: { name: 'prefers-contrast', value: 'more' } },
]) {
  for (const scheme of ['light', 'dark']) {
    test(`${pref.name}：捲動後標題列的 scroll edge 改成不透明、不漸層 — ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia', { features: [pref.feature] });
      await open(page, 'trips-list', { width: 390, height: 420 });
      expect(await page.evaluate((f) => matchMedia(`(${f.name}: ${f.value})`).matches, pref.feature), '模擬沒生效').toBe(true);
      await scrollContent(page, 400);
      const edge = await scrollEdge(page);
      expect(edge.scrolled).toBe('true');
      expect(edge.opacity).toBe('1');
      expect(anyAlpha(edge.bg), `scroll edge 要不透明（${edge.bg}）`).toBe(1);
      expect(edge.mask, 'scroll edge 不再用漸層遮罩淡出').toBe('none');
    });
  }
}

async function chromeColors(page) {
  return page.evaluate(() => {
    const probe = document.createElement('span');
    document.body.appendChild(probe);
    const resolve = (v) => { probe.style.backgroundColor = v; return getComputedStyle(probe).backgroundColor; };
    const accents = ['--color-accent', '--color-accent-fill', '--color-accent-bg', '--color-accent-subtle', '--color-accent-deep']
      .map((t) => resolve(`var(${t})`));
    probe.remove();
    const surface = (el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, image: cs.backgroundImage };
    };
    const bar = document.querySelector('[data-testid="titlebar"]');
    const nav = document.querySelector('[data-testid="global-bottom-nav"]');
    return { accents, bar: bar && surface(bar), nav: nav && surface(nav) };
  });
}

const alpha = (rgb) => { const m = rgb.match(/rgba?\(([^)]+)\)/); if (!m) return 1; const p = m[1].split(',').map((x) => parseFloat(x)); return p.length > 3 ? p[3] : 1; };

for (const scene of ['trips-list', 'favorites', 'bot', 'expense-ledger', 'account', 'trip-detail', 'explore']) {
  test(`標題列透明、標題列與 tab bar 背景都不是柔褐：${scene}`, async ({ page }) => {
    await open(page, scene);
    const c = await chromeColors(page);
    expect(c.bar, '找不到標題列').not.toBeNull();
    expect(alpha(c.bar.bg), `標題列背景要透明（${c.bar.bg}）`).toBe(0);
    for (const a of c.accents) {
      expect(c.bar.bg).not.toBe(a);
      expect(c.bar.image).not.toContain(a.replace('rgb(', '').replace(')', ''));
      if (c.nav) {
        expect(c.nav.bg, 'tab bar 背景不是柔褐').not.toBe(a);
        expect(c.nav.image).not.toContain(a.replace('rgb(', '').replace(')', ''));
      }
    }
  });
}

async function titlebarSurfaces(page) {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="titlebar"]');
    const controls = [...bar.querySelectorAll('button, a')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.closest('.tp-account-circle') && !el.closest('[data-titlebar-title]');
    });
    const surfaces = new Map();
    const out = controls.map((el) => {
      let s = null;
      for (let n = el; n && n !== bar; n = n.parentElement) {
        const cs = getComputedStyle(n);
        const glass = cs.backdropFilter && cs.backdropFilter !== 'none';
        const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
        const a = m ? (m[1].split(',')[3] === undefined ? 1 : parseFloat(m[1].split(',')[3])) : 0;
        if (glass || a === 1) { s = n; break; }
      }
      if (s && !surfaces.has(s)) surfaces.set(s, surfaces.size);
      return { label: el.getAttribute('aria-label') || el.textContent.trim(), surface: s ? surfaces.get(s) : null, solid: !!s && getComputedStyle(s).backdropFilter === 'none' };
    });
    return { controls: out, groups: surfaces.size };
  });
}

for (const scene of ['trips-list', 'favorites', 'trip-detail', 'expense-ledger', 'explore']) {
  test(`標題列每顆按鈕都在自己那組玻璃上，最多三組：${scene}`, async ({ page }) => {
    await open(page, scene);
    const s = await titlebarSurfaces(page);
    expect(s.controls.length).toBeGreaterThan(0);
    for (const c of s.controls) expect(c.surface, `「${c.label}」沒有玻璃或實心底`).not.toBeNull();
    expect(s.groups, JSON.stringify(s.controls)).toBeLessThanOrEqual(3);
  });
}

test('主要動作單獨一組，不和圖示鈕共用玻璃：trips-new', async ({ page }) => {
  await open(page, 'trips-new');
  const s = await titlebarSurfaces(page);
  const primary = s.controls.find((c) => c.label === '建立');
  expect(primary, JSON.stringify(s.controls)).toBeTruthy();
  expect(primary.solid, '主要動作是實心底').toBe(true);
  const sharing = s.controls.filter((c) => c.surface === primary.surface);
  expect(sharing.length, '主要動作那組只有它自己').toBe(1);
  const onGlass = await page.getByTestId('titlebar').getByRole('button', { name: '建立' }).evaluate((el) => {
    const bar = el.closest('[data-testid="titlebar"]');
    for (let n = el.parentElement; n && n !== bar; n = n.parentElement) {
      if (getComputedStyle(n).backdropFilter !== 'none') return true;
    }
    return false;
  });
  expect(onGlass, '主要動作不放在圖示鈕那塊玻璃裡').toBe(false);
});

for (const scene of ['trip-detail', 'trips-new', 'explore', 'expense-detail', 'bot-token-detail', 'account-appearance', 'account-sessions', 'developer-apps', 'trip-map', 'bot-connect-mode']) {
  test(`返回只用 chevron、沒有文字，aria-label 寫明去哪：${scene}`, async ({ page }) => {
    await open(page, scene);
    const back = page.getByTestId('titlebar').first().getByRole('button', { name: /^返回/ }).first();
    await expect(back).toBeVisible();
    const b = await back.evaluate((el) => ({ text: el.innerText.trim(), svg: !!el.querySelector('svg'), name: el.getAttribute('aria-label') }));
    expect(b.text, '返回鈕不顯示文字').toBe('');
    expect(b.svg).toBe(true);
    expect(b.name, 'aria-label 要寫出返回到哪').toMatch(/^返回.+/);
  });
}

for (const { scene, row } of [
  { scene: 'account', row: (page) => page.getByText('外觀設定', { exact: true }) },
  { scene: 'expense-ledger', row: (page) => page.getByText('海鮮丼', { exact: true }) },
  { scene: 'bot', row: (page) => page.getByTestId('my-bot-token-at-2') },
]) {
  test(`列表是 inset grouped：圓角加大、左右內縮、列高 ≥60：${scene}`, async ({ page }) => {
    await open(page, scene);
    const m = await row(page).first().evaluate((el) => {
      const rowEl = el.closest('a, button, li');
      let group = rowEl.parentElement;
      while (group && parseFloat(getComputedStyle(group).borderTopLeftRadius) === 0) group = group.parentElement;
      const g = group.getBoundingClientRect();
      const icon = [...rowEl.querySelectorAll('*')].find((n) => n.querySelector('svg') && getComputedStyle(n).backgroundColor !== 'rgba(0, 0, 0, 0)');
      return {
        rowH: rowEl.getBoundingClientRect().height,
        radius: parseFloat(getComputedStyle(group).borderTopLeftRadius),
        left: g.left,
        right: window.innerWidth - g.right,
        icon: icon ? { radius: parseFloat(getComputedStyle(icon).borderTopLeftRadius), w: icon.getBoundingClientRect().width } : null,
      };
    });
    expect(m.rowH, '列高').toBeGreaterThanOrEqual(60);
    expect(m.radius, '群組圓角').toBeGreaterThanOrEqual(24);
    expect(m.left, '左內縮').toBeGreaterThanOrEqual(12);
    expect(m.right, '右內縮').toBeGreaterThanOrEqual(12);
    if (m.icon) expect(m.icon.radius, '類型圖示是圓底').toBeGreaterThanOrEqual(m.icon.w / 2 - 0.5);
  });
}

test('tab bar 只有選中的分頁圖示用柔褐，其他維持中性：favorites', async ({ page }) => {
  await open(page, 'favorites');
  const r = await page.evaluate(() => {
    const probe = document.createElement('span');
    document.body.appendChild(probe);
    const resolve = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
    const accents = ['--color-accent', '--color-accent-fill', '--color-accent-text', '--color-selected-fg', '--color-accent-deep'].map((t) => resolve(`var(${t})`));
    const selected = resolve('var(--color-selected-fg)');
    probe.remove();
    const tabs = [...document.querySelectorAll('[data-testid="global-bottom-nav"] a')].map((a) => ({
      current: a.getAttribute('aria-current') === 'page',
      color: getComputedStyle(a.querySelector('svg')).color,
    }));
    return { accents, selected, tabs };
  });
  const on = r.tabs.filter((t) => t.current);
  expect(on.length).toBe(1);
  expect(on[0].color).toBe(r.selected);
  for (const t of r.tabs.filter((x) => !x.current)) expect(r.accents, `未選分頁圖示 ${t.color}`).not.toContain(t.color);
});

test('行程頁：大標題就是 hero 的 h1，標題列不重複，捲過 hero 才出現行程名稱：trip-detail', async ({ page }) => {
  await open(page, 'trip-detail', { width: 390, height: 600 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  const h1InBar = await page.getByRole('heading', { level: 1 }).evaluate((el) => !!el.closest('[data-testid="titlebar"]'));
  expect(h1InBar, 'h1 不在標題列').toBe(false);
  expect((await inlineTitle(page)).shown, '頂端時標題列不顯示行程名稱').toBe(false);
  await scrollContent(page, 900);
  const after = await inlineTitle(page);
  expect(after.shown, '捲過 hero 後標題列出現行程名稱').toBe(true);
  expect(after.text).toContain('沖繩');
});
