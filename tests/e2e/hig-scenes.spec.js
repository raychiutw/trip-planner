// @ts-check
/**
 * HIG 取證場景（flutter#531 / trip-planner#1563）。
 *
 * 用既有的 api-mocks 把每個頁面開出來（不碰 prod、不需真實登入），在
 * 手機（390×844）、iPad 直向（834×1194）與桌機（1280×800），部分場景再加 iPad 橫向（1194×834），淺色與深色各截一張圖。
 * 同一個場景與尺寸只載入一次，就地從淺色切到深色；停留幾秒就消失的場景（scene.fleeting）每個主題各載入一次。
 * 每張都量共用外觀（hig-look-rules.js）、標題列與搜尋欄（hig-chrome-rules.js），再套提高對比、降低透明度與 200% 字級各量一次。
 *
 * 執行：
 *   HIG_SHOT_DIR=/path npx playwright test -c playwright.hig.config.js hig-scenes --project=chromium
 *   HIG_SHOT_SETTINGS=1 …   三種顯示設定也各截一張圖
 *   HIG_COLLECT=1 …   只印出各場景的違規（HIGWEB 行），不下斷言，用來更新 KNOWN_TAP_VIOLATIONS
 *
 * 量測只做「手機寬下可點擊元素最短邊 ≥ 44px」（檢查表 A1）；桌機寬不量（指標裝置不適用 44pt）。
 * 已知違規是棘輪：新增會紅，已知的被修好卻沒移除也會紅。
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const { setupApiMocks } = require('./api-mocks');
const { SCENES, setupSceneExtras, openScene, proveScene } = require('./hig-scene-fixtures');
const { KNOWN_TAP_VIOLATIONS, LABEL_MAX, diffViolations } = require('./hig-known-violations');
const { lookViolations } = require('./hig-look-rules');
const { chromeViolations, displaySettingViolations } = require('./hig-chrome-rules');
const { settled } = require('./_helpers/page-ready');

// 量測的尺寸與字型度量依瀏覽器引擎而異；已知違規清單只以 chromium 為準，其他 project 不跑，避免棘輪在 webkit 誤紅。
test.beforeEach(async ({}, testInfo) => {
  // 棘輪只以 chromium 為準；webkit 只在 HIG_COLLECT 模式下截圖（不下棘輪斷言），用來看跨瀏覽器的畫面差異。
  const name = testInfo.project.name;
  test.skip(!(name === 'chromium' || (name === 'webkit' && !!process.env.HIG_COLLECT)), 'HIG 場景只在 chromium 專案跑（webkit 需 HIG_COLLECT）');
});
const SHOT_DIR = process.env.HIG_SHOT_DIR || 'test-results/hig';
const COLLECT = !!process.env.HIG_COLLECT;
const MIN = 44;

const VIEWPORTS = [
  { key: 'mobile', width: 390, height: 844 },
  { key: 'desktop', width: 1280, height: 800 },
  { key: 'pad-portrait', width: 834, height: 1194 },
  { key: 'pad-landscape', width: 1194, height: 834 },
];
const SCHEMES = ['light', 'dark'];

const INTERACTIVE =
  'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=link], [role=menuitem], [role=option], [role=switch], [role=checkbox], [role=radio]';

/**
 * 手機寬下，可見且可點擊、最短邊小於 44px 的元素（回傳 `標籤 寬x高`）。
 * 不剔除視窗外的元素（#1638：長頁面第一屏之外的列同樣是真實的點擊目標，只量視窗內會漏掉）。
 * scope（彈出層場景）：只量該 selector 內的元素；回傳 measured＝實際量到幾個可見元素，用來確認量測真的涵蓋彈出層。
 */
async function tapViolations(page, scope) {
  return page.evaluate(
    ({ selector, min, labelMax, scope }) => {
      const out = new Set();
      let measured = 0;
      const roots = scope ? [...document.querySelectorAll(scope)] : [document];
      for (const el of roots.flatMap((root) => [...root.querySelectorAll(selector)])) {
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none' || style.pointerEvents === 'none') continue;
        if (el.closest('[aria-hidden="true"], [hidden], [inert]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        // 行內文字連結（段落內）不適用 44px 規則
        if (el.tagName === 'A' && style.display === 'inline') continue;
        measured++;
        let growX = 0;
        let growY = 0;
        for (const pseudo of ['::before', '::after']) {
          const ps = getComputedStyle(el, pseudo);
          if (ps.content === 'none' || ps.position !== 'absolute' || ps.pointerEvents === 'none') continue;
          growX = Math.max(growX, -(parseFloat(ps.left) || 0) - (parseFloat(ps.right) || 0));
          growY = Math.max(growY, -(parseFloat(ps.top) || 0) - (parseFloat(ps.bottom) || 0));
        }
        const markerTap = el.querySelector('.tp-marker-tap')?.getBoundingClientRect();
        if (markerTap) {
          growX = Math.max(growX, markerTap.width - r.width);
          growY = Math.max(growY, markerTap.height - r.height);
        }
        for (const label of el instanceof HTMLInputElement && ['checkbox', 'radio'].includes(el.type) ? el.labels ?? [] : []) {
          const l = label.getBoundingClientRect();
          const ps = getComputedStyle(label, '::before');
          const grow = (side) => (ps.content !== 'none' && ps.position === 'absolute' ? Math.max(0, -parseFloat(ps[side]) || 0) : 0);
          if (l.left - grow('left') <= r.left && l.right + grow('right') >= r.right && l.top - grow('top') <= r.top && l.bottom + grow('bottom') >= r.bottom) {
            growX = Math.max(growX, l.width + grow('left') + grow('right') - r.width);
            growY = Math.max(growY, l.height + grow('top') + grow('bottom') - r.height);
          }
        }
        if (Math.min(r.width + growX, r.height + growY) < min) {
          const label = (
            el.getAttribute('aria-label') ||
            el.getAttribute('title') ||
            el.textContent ||
            el.getAttribute('placeholder') ||
            el.getAttribute('data-testid') ||
            ''
          )
            .trim()
            .replace(/\s+/g, ' ')
            .slice(0, labelMax);
          out.add(`${label || '(無標籤)'} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      }
      return { found: [...out].sort(), measured };
    },
    { selector: INTERACTIVE, min: MIN, labelMax: LABEL_MAX, scope },
  );
}

async function checkTapTargets(page, scene) {
  const { found, measured } = await tapViolations(page, scene.scope);
  console.log(`HIGWEB\t${scene.name}\t${JSON.stringify(found)}`);
  if (scene.scope && !scene.noTargets) expect(measured, `${scene.name}：量測沒有涵蓋彈出層內的任何可點擊元素`).toBeGreaterThan(0);
  if (COLLECT) return;
  const { fresh, fixed } = diffViolations(found, KNOWN_TAP_VIOLATIONS[scene.name] ?? []);
  expect(fresh, `新增的觸控目標違規（HIG 檢查表 A1）：${scene.name}`).toEqual([]);
  expect(fixed, `已知違規已被修好，請從 hig-known-violations.js 移除：${scene.name}`).toEqual([]);
}

/** 目前畫面在 scheme 下的截圖、共用外觀與標題列規則。 */
async function checkLooks(page, scene, vp, scheme) {
  const file = path.join(SHOT_DIR, vp.key, scheme, `${scene.name}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage: false });

  const look = await lookViolations(page);
  console.log(`HIGLOOK\t${scene.name}\t${vp.key}\t${scheme}\t${JSON.stringify(look)}`);
  if (!COLLECT) expect.soft(look, `共用外觀規則（#1925）：${scene.name} · ${scheme}`).toEqual({ buttons: [], colors: [], shapes: [], reds: [] });
  const chrome = await chromeViolations(page);
  console.log(`HIGCHROME\t${scene.name}\t${vp.key}\t${scheme}\t${JSON.stringify(chrome)}`);
  if (!COLLECT) expect.soft(chrome, `標題列與搜尋欄（#1923）：${scene.name} · ${scheme}`).toEqual([]);
}

/** 提高對比、降低透明度，淺色再加 200% 字級。 */
async function checkDisplaySettings(page, scene, vp, scheme) {
  const settings = await displaySettingViolations(page, process.env.HIG_SHOT_SETTINGS
    ? { shot: (key) => page.screenshot({ path: path.join(SHOT_DIR, vp.key, `${scheme}-${key}`, `${scene.name}.png`) }) }
    : {});
  console.log(`HIGSET\t${scene.name}\t${vp.key}\t${scheme}\t${JSON.stringify(settings)}`);
  if (!COLLECT) expect.soft(settings, `顯示設定（#1923）：${scene.name} · ${scheme}`).toEqual({});
}

/** 證明渲染的是該頁面：有 proof 就必須出現；否則至少要有內容、沒有未捕捉的頁面錯誤。 */
async function proveContent(page, scene) {
  await proveScene(page, scene);
  const textLength = await page.evaluate(() => document.body.innerText.trim().length);
  // 有 proof／proofText 就已經證明內容是對的；錯誤頁（如邀請無效）本來就只有幾個字，不套用空白頁檢查。
  if (!scene.proof && !scene.proofText) expect(textLength, `${scene.name} 幾乎沒有內容（空白頁？）`).toBeGreaterThan(20);
}

/**
 * 開啟場景，並證明畫面就是要取證的那一種狀態。
 * @returns 還要再確認一次「沒有未捕捉的錯誤、也沒有漏 mock 的 api」的函式，換主題之後也適用。
 */
async function openProven(page, scene, vp, scheme) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await setupApiMocks(page);
  await setupSceneExtras(page);
  if (scene.loggedIn === false) {
    await page.route(/\/api\/oauth\/userinfo$/, (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' }),
    );
  }
  const apiFailures = [];
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 400) apiFailures.push(`${res.status()} ${new URL(res.url()).pathname}`);
  });
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await openScene(page, scene);

  await proveContent(page, scene);

  return () => {
    expect(consoleErrors, `${scene.name} 有未捕捉的頁面錯誤`).toEqual([]);
    // 場景用的 API 都該有 mock；回 4xx/5xx 代表畫面其實是錯誤態，不是想取證的那一頁
    // （未登入場景的 userinfo 401 是刻意的）。
    // /public-config 讀不到＝功能關閉（LoginPage 定義為「不強制」），不是錯誤態。
    const BENIGN = ['/public-config'];
    // 這些場景（scene.intended）刻意讓某個端點回 4xx/5xx（登入失敗、限流、邀請無效、清單載入失敗），那正是要取證的狀態。
    // 連狀態碼一起比對（`狀態碼 路徑`），其他狀態碼或其他端點的失敗仍然算「沒有 mock」。
    const unexpected = apiFailures.filter(
      (f) => !BENIGN.some((b) => f.includes(b)) && !(scene.loggedIn === false && f.includes('/oauth/userinfo')) && !(scene.intended && f.includes(scene.intended)),
    );
    expect(unexpected, `${scene.name}：場景用的 API 沒有 mock，畫面可能是錯誤態`).toEqual([]);
  };
}

for (const scene of SCENES) {
  for (const vp of VIEWPORTS.filter((v) => (scene.viewports ?? ['mobile', 'pad-portrait', 'desktop']).includes(v.key))) {
    // 量測只在手機寬淺色做一次（尺寸與主題無關）；只有桌機寬的表面（viewports 不含 mobile）改在它的第一種寬度量。
    const measuresTaps = vp.key === (scene.viewports && !scene.viewports.includes('mobile') ? scene.viewports[0] : 'mobile');

    if (scene.fleeting) {
      for (const scheme of SCHEMES) {
        test(`${scene.name} · ${vp.key} · ${scheme}`, async ({ page }) => {
          const stayedHealthy = await openProven(page, scene, vp, scheme);
          stayedHealthy();
          await checkLooks(page, scene, vp, scheme);
          if (measuresTaps && scheme === 'light') await checkTapTargets(page, scene);
          await checkDisplaySettings(page, scene, vp, scheme);
          stayedHealthy();
        });
      }
      continue;
    }

    test(`${scene.name} · ${vp.key}`, async ({ page }) => {
      const stayedHealthy = await openProven(page, scene, vp, 'light');
      stayedHealthy();
      await checkLooks(page, scene, vp, 'light');
      if (measuresTaps) await checkTapTargets(page, scene);

      await page.emulateMedia({ colorScheme: 'dark' });
      await expect(page.locator('body')).toHaveClass(/\bdark\b/);
      await settled(page, { skipMotion: true });
      await proveContent(page, scene);
      await checkLooks(page, scene, vp, 'dark');
      await checkDisplaySettings(page, scene, vp, 'dark');

      await page.emulateMedia({ colorScheme: 'light' });
      await expect(page.locator('body')).not.toHaveClass(/\bdark\b/);
      await settled(page, { skipMotion: true });
      await checkDisplaySettings(page, scene, vp, 'light');
      stayedHealthy();
    });
  }
}
