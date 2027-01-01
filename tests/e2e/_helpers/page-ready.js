// @ts-check
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {{ pending: Set<import('@playwright/test').Request>, count: number, scriptAt: number, changed: () => void }} Traffic */

const STILL_FRAMES = 6;
/** React 顯示過 Suspense fallback 後，最多隔 300ms 才換上載好的內容；這段時間沒有請求、畫面也不動。 */
const REVEAL_MS = 350;
/** @type {WeakMap<Page, Traffic>} */
const trafficOf = new WeakMap();

/** @param {Page} page */
function watchTraffic(page) {
  const known = trafficOf.get(page);
  if (known) return known;
  /** @type {Traffic} */
  const traffic = { pending: new Set(), count: 0, scriptAt: 0, changed: () => {} };
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) traffic.pending.clear();
    traffic.pending.add(request);
    traffic.count++;
  });
  /** @param {import('@playwright/test').Request} request */
  const done = (request) => {
    traffic.pending.delete(request);
    if (request.resourceType() === 'script') traffic.scriptAt = Date.now();
    traffic.changed();
  };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  trafficOf.set(page, traffic);
  return traffic;
}

/**
 * @param {Page} page
 * @param {{ skipMotion: boolean, atLeast: number }} options atLeast：至少要連續靜止幾毫秒
 */
const holdsStill = (page, options) => page.evaluate(async ({ frames, revealMs, skipMotion, atLeast }) => {
  await document.fonts.ready;
  let still = 0;
  let since = performance.now();
  let last = '';
  const describe = (/** @type {Node | null | undefined} */ node) => {
    const el = node instanceof Element ? node : node?.parentElement;
    return el ? `${el.tagName.toLowerCase()}${el.getAttribute('class') ? `.${(el.getAttribute('class') ?? '').trim().split(/\s+/).join('.')}` : ''}` : 'document';
  };
  const moved = (/** @type {string} */ what) => { still = 0; since = performance.now(); last = what; };
  const scrolled = (/** @type {Event} */ e) => moved(`捲動 ${describe(/** @type {Node} */ (e.target))}`);
  const loading = () => !!document.querySelector('[aria-busy="true"]') || /載入中[…⋯]/.test(document.body.innerText);
  const mutations = new MutationObserver(([m]) => moved(`DOM ${m.type}${m.attributeName ? ` ${m.attributeName}` : ''} ${describe(m.target)}`));
  mutations.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  document.addEventListener('scroll', scrolled, { capture: true, passive: true });
  const animating = () => {
    const running = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity);
    if (skipMotion) running.forEach((a) => a.finish());
    return running.map((a) => `動畫 ${describe(/** @type {KeyframeEffect} */ (a.effect).target)}`);
  };
  try {
    for (let frame = 0; frame < 600; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const [moving] = animating();
      if (moving) moved(moving); else still++;
      if (still >= frames && performance.now() - since >= Math.max(atLeast, loading() ? revealMs : 0)) return '';
    }
    return last || '畫面更新太慢';
  } finally {
    mutations.disconnect();
    document.removeEventListener('scroll', scrolled, { capture: true });
  }
}, { frames: STILL_FRAMES, revealMs: REVEAL_MS, ...options });

/**
 * 等到畫面靜止：沒有進行中的請求、DOM 與捲動位置不再變、有限的動畫都跑完。
 * 只量靜態畫面的掃描可以用 skipMotion 讓動畫直接到終點；驗操作流程的測試照實等動畫。
 * @param {Page} page
 */
async function settled(page, { timeout = 15000, skipMotion = false } = {}) {
  const traffic = trafficOf.get(page);
  if (!traffic) throw new Error('settled() 之前要先用 openPage() 或 watchTraffic() 進頁，否則看不到已經送出的請求');
  const deadline = Date.now() + timeout;
  let why = '';
  while (Date.now() < deadline) {
    if (traffic.pending.size > 0) {
      await new Promise((/** @type {(value?: unknown) => void} */ resolve) => {
        const timer = setTimeout(resolve, deadline - Date.now());
        traffic.changed = () => { clearTimeout(timer); resolve(); };
      });
      continue;
    }
    const { count } = traffic;
    why = await holdsStill(page, { skipMotion, atLeast: traffic.scriptAt + REVEAL_MS - Date.now() }).catch((error) => {
      if (/Execution context was destroyed|navigation/i.test(String(error))) return '頁面跳轉';
      throw error;
    });
    if (!why && traffic.pending.size === 0 && traffic.count === count) return;
  }
  const waiting = [...traffic.pending].map((r) => `${r.method()} ${r.url()}`);
  throw new Error(`畫面 ${timeout}ms 內沒有靜止${waiting.length ? `，還在等：\n${waiting.join('\n')}` : `：最後在變的是 ${why || '網路請求'}`}`);
}

/**
 * Google Fonts 的樣式表回空白，瀏覽器就不會去下載字型檔，改用系統字型。
 * 不擋的話，外部網路慢的時候 settled() 會等字型等到逾時。
 * @param {Page | import('@playwright/test').BrowserContext} target
 */
const stubWebFonts = (target) => target.route(/^https:\/\/fonts\.googleapis\.com\//, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));

/**
 * 路由處理：故意不回應，讓畫面停在送出中或載入中；settled() 不等這個請求。
 * @param {import('@playwright/test').Route} route
 */
function leaveUnanswered(route) {
  const traffic = trafficOf.get(route.request().frame().page());
  traffic?.pending.delete(route.request());
  traffic?.changed();
}

/**
 * 進頁並等到畫面靜止。
 * @param {Page} page
 * @param {string} url
 * @param {{ timeout?: number, skipMotion?: boolean }} [options] 同 settled()
 */
async function openPage(page, url, options) {
  watchTraffic(page);
  await page.goto(url);
  await settled(page, options);
}

/**
 * 只用在證明「一段時間內沒有發生」；要等某件事發生，改等那個條件或用 settled()。
 * @param {Page} page
 * @param {number} ms
 */
const nothingHappensFor = (page, ms) => page.waitForTimeout(ms);

module.exports = { watchTraffic, stubWebFonts, settled, openPage, leaveUnanswered, nothingHappensFor };
