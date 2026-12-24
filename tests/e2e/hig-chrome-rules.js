// @ts-check
/**
 * 標題列、搜尋欄與顯示設定的規則（#1923，DESIGN.md「標題列按鈕」「搜尋」），比照 App 的 look_audit.dart。
 *   - 標題列左右各最多一顆主要按鈕，‹、✕、✓ 不三顆並存，按鈕至少 44，標題不出界、不和按鈕重疊。
 *   - 搜尋欄是高 44 的灰底膠囊，有放大鏡，有文字才有清除鈕。
 *   - 文字對比至少 4.5（大字 3）。
 *   - 降低透明度時沒有模糊與半透明的玻璃；最大字級時沒有橫向捲動，按鈕文字不被切掉。
 */

const HEADERS = '.tp-titlebar, .tp-stack-head, .tp-form-bar, .trip-sheet-header';

async function chromeViolations(page, { largeText = false, reducedTransparency = false } = {}) {
  await page.evaluate(async () => {
    const running = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.race([Promise.allSettled(running.map((a) => a.finished)), new Promise((r) => setTimeout(r, 1500))]);
  });
  return page.evaluate(
    ({ headerSelector, largeText, reducedTransparency }) => {
      const found = new Set();
      const ctx = /** @type {CanvasRenderingContext2D} */ (document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
      const cache = new Map();
      const rgba = (c) => {
        if (!cache.has(c)) {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = c;
          ctx.fillRect(0, 0, 1, 1);
          cache.set(c, [...ctx.getImageData(0, 0, 1, 1).data]);
        }
        return cache.get(c);
      };
      const shown = (el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 1 && r.height > 1 && !el.closest('[inert], [aria-hidden="true"], .sr-only');
      };
      const text = (el) => (el.getAttribute('aria-label') || el.textContent || el.className || '').trim().replace(/\s+/g, ' ').slice(0, 24);
      const overlaps = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
      const width = document.documentElement.clientWidth;
      /** 每段文字看得到的範圍：扣掉被 overflow 裁掉的部分（刻意的「…」截斷不算超出）。 */
      const textRects = (root, stop) => {
        const out = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = /** @type {HTMLElement} */ (node.parentElement);
          if (!node.textContent?.trim() || parent.closest('.sr-only, [role=menu]')) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const raw of range.getClientRects()) {
            const rect = { left: raw.left, right: raw.right, top: raw.top, bottom: raw.bottom, full: raw.height };
            for (let p = parent; p && p !== stop; p = /** @type {HTMLElement} */ (p.parentElement)) {
              if (getComputedStyle(p).overflow === 'visible') continue;
              const clip = p.getBoundingClientRect();
              rect.left = Math.max(rect.left, clip.left);
              rect.right = Math.min(rect.right, clip.right);
              rect.top = Math.max(rect.top, clip.top);
              rect.bottom = Math.min(rect.bottom, clip.bottom);
            }
            if (rect.right - rect.left >= 1) out.push(rect);
          }
        }
        return out;
      };

      for (const header of document.querySelectorAll(headerSelector)) {
        if (!shown(header)) continue;
        const box = header.getBoundingClientRect();
        const title = header.querySelector('[data-titlebar-title], .tp-stack-head-title, .tp-form-bar-title, [role=tablist]');
        const name = `「${title ? text(title) : text(header)}」`;
        const buttons = [...header.querySelectorAll('button, a[href]')].filter((el) => shown(el) && !el.closest('.tp-form-discard, [role=menu]'));
        const primaries = buttons.filter((el) => el.matches('.tp-btn-primary')).map((el) => {
          const r = el.getBoundingClientRect();
          return r.left + r.width / 2 < box.left + box.width / 2;
        });
        for (const [left, side] of [[true, '左'], [false, '右']]) {
          const count = primaries.filter((p) => p === left).length;
          if (count > 1) found.add(`標題列${side}側有 ${count} 顆主要按鈕：${name}`);
        }
        const icons = new Set(buttons.map((el) => el.querySelector('[data-icon]')?.getAttribute('data-icon')));
        if (['chevron-left', 'x-mark', 'check'].every((icon) => icons.has(icon))) found.add(`‹、✕、✓ 並存：${name}`);
        for (const button of buttons) {
          if (button.matches('[role=tab]')) continue;
          const r = button.getBoundingClientRect();
          if (r.width < 43.5 || r.height < 43.5) found.add(`標題列按鈕不足 44：「${text(button)}」 ${Math.round(r.width)}x${Math.round(r.height)}`);
          if (r.left < -0.5 || r.right > width + 0.5) found.add(`標題列按鈕超出畫面：「${text(button)}」`);
        }
        if (!title || !shown(title) || getComputedStyle(title).opacity === '0') continue;
        for (const rect of textRects(title, header)) {
          if (rect.bottom - rect.top < rect.full * 0.8) found.add(`標題上下被切掉：${name}`);
          if (rect.left < -0.5 || rect.right > width + 0.5) found.add(`標題超出畫面：${name}`);
          if (buttons.some((b) => !title.contains(b) && !b.contains(title) && overlaps(rect, b.getBoundingClientRect()))) found.add(`標題與按鈕重疊：${name}`);
        }
      }

      for (const input of document.querySelectorAll('input[type=search], [role=search] input')) {
        if (!shown(input)) continue;
        const name = `「${text(input)}」`;
        const pill = input.closest('.tp-search-pill');
        if (!pill) {
          found.add(`搜尋欄不是共用的 SearchField：${name}`);
          continue;
        }
        const s = getComputedStyle(pill);
        const h = pill.getBoundingClientRect().height;
        if (h < 43.5 || (!largeText && h > 44.5)) found.add(`搜尋欄高 ${Math.round(h)}：${name}`);
        if (parseFloat(s.borderTopLeftRadius) < h / 2 - 1) found.add(`搜尋欄不是膠囊：${name}`);
        const probe = document.createElement('i');
        probe.style.backgroundColor = 'var(--color-tertiary)';
        document.body.append(probe);
        if (String(rgba(s.backgroundColor)) !== String(rgba(getComputedStyle(probe).backgroundColor))) found.add(`搜尋欄不是灰底：${name}`);
        probe.remove();
        if (!pill.querySelector(':scope > .svg-icon')) found.add(`搜尋欄沒有放大鏡：${name}`);
        if (!!pill.querySelector('.tp-search-clear') !== !!input.value) found.add(`清除鈕和文字不一致：${name}`);
      }

      const composite = (el) => {
        const layers = [];
        for (let p = el; p; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (s.backgroundImage !== 'none' || (p !== el && p.matches('.gm-style, .tp-map, [data-testid*="map-canvas"]'))) return null;
          const c = rgba(s.backgroundColor);
          if (c[3] > 0) layers.push(c);
          if (c[3] === 255) break;
          if (s.position === 'fixed' || s.position === 'sticky' || s.position === 'absolute') return null;
        }
        if (!layers.length || layers[layers.length - 1][3] !== 255) return null;
        return layers.reduceRight((under, c) => under.map((u, i) => c[i] * (c[3] / 255) + u * (1 - c[3] / 255)), [0, 0, 0]);
      };
      const lum = (c) => {
        const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('svg, script, style, .gm-style, [data-print-paper], .tp-print-doc, [disabled], [aria-disabled="true"], .rdp-disabled, .rdp-outside') || !shown(el)) continue;
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const s = getComputedStyle(el);
        const bg = composite(el);
        let opacity = 1;
        for (let p = el; p; p = p.parentElement) opacity *= parseFloat(getComputedStyle(p).opacity);
        if (!bg || opacity < 1) continue;
        const c = rgba(s.color);
        const fg = bg.map((u, i) => c[i] * (c[3] / 255) + u * (1 - c[3] / 255));
        const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
        const size = parseFloat(s.fontSize);
        const need = size >= 24 || (size >= 18.66 && parseInt(s.fontWeight, 10) >= 700) ? 3 : 4.5;
        const ratio = (hi + 0.05) / (lo + 0.05);
        if (ratio < need - 0.01) found.add(`文字對比 ${ratio.toFixed(2)}：.${el.classList[0] || el.tagName}「${text(el)}」`);
      }

      if (reducedTransparency) {
        for (const el of document.querySelectorAll('body *')) {
          if (!shown(el) || el.closest('.gm-style')) continue;
          for (const pseudo of [null, '::before', '::after']) {
            const s = getComputedStyle(el, pseudo);
            if (pseudo && s.content === 'none') continue;
            if (s.backdropFilter && s.backdropFilter !== 'none') found.add(`降低透明度仍有模糊：.${el.classList[0] || el.tagName}`);
          }
        }
        for (const el of document.querySelectorAll('.tp-glass')) {
          const s = getComputedStyle(el);
          if (s.display !== 'none' && rgba(s.backgroundColor)[3] < 255) found.add(`降低透明度仍半透明：.${el.classList[0]}`);
        }
      }

      if (largeText) {
        const root = document.documentElement;
        if (root.scrollWidth > window.innerWidth + 1) found.add(`最大字級橫向捲動：${root.scrollWidth}`);
        for (const el of document.querySelectorAll('.tp-btn, .tp-titlebar-action')) {
          if (!shown(el) || !el.textContent.trim()) continue;
          const box = el.getBoundingClientRect();
          const cut = textRects(el, el).some((r) => r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 4 || r.bottom > box.bottom + 4);
          if (cut) found.add(`最大字級按鈕文字超出按鈕：「${text(el)}」`);
        }
      }
      return [...found].sort();
    },
    { headerSelector: HEADERS, largeText, reducedTransparency },
  );
}

/** 顯示設定：提高對比、降低透明度、最大字級（瀏覽器字級 200%，尺寸與深淺色無關，只量淺色）。逐一套用在已開好的畫面上，最後還原。 */
async function displaySettingViolations(page, { shot } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const scheme = await page.evaluate(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const media = (extra) => cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }, ...extra] });
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const out = {};

  await media([{ name: 'prefers-contrast', value: 'more' }]);
  await settle();
  out['提高對比'] = await chromeViolations(page);
  if (shot) await shot('contrast');

  await media([{ name: 'prefers-reduced-transparency', value: 'reduce' }]);
  await settle();
  out['降低透明度'] = await chromeViolations(page, { reducedTransparency: true });
  if (shot) await shot('opaque');

  await media([]);
  if (scheme === 'dark') {
    await cdp.detach();
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v.length));
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await settle();
  await page.waitForTimeout(100);
  out['最大字級'] = await chromeViolations(page, { largeText: true });
  if (shot) await shot('large-text');
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await cdp.detach();
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v.length));
}

module.exports = { chromeViolations, displaySettingViolations };
