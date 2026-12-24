// @ts-check
/**
 * 共用外觀規則（#1925，DESIGN.md「對齊 Apple 內建 App（iOS 27）」）：在 HIG 場景裡量實際畫面。
 *   - 按鈕：看得到外形的短按鈕只能是規定的尺寸；36 高的點擊區要有 44。
 *   - 按鈕的底色和它所在的底色不同。
 *   - 沒有純白、純黑、漸層，卡片沒有粗的左邊框。
 *   - 紅色文字與紅色底只出現在錯誤、刪除與緊急聯絡。
 */

/** 可以是紅字的文案：刪除、撤銷、登出、停用、錯誤、緊急。 */
const RED_WORDS = /刪除|移除|撤銷|登出|停用|中斷|捨棄|取代|關閉連結|不正確|錯誤|無法|失敗|過多|過期|失效|無效|上限|要晚於|不能|至少|不可|請|緊急|報案|救護|消防|警察|大使館|還差|還缺|沒有加入|超出|多了|弱|高|必看|風險|Client Secret|放棄|離線|^[+\d][\d\s-]{2,}$|^D?\d+$/;

/** 不是按鈕家族的可點元素：表單欄位、列、分頁、選單、卡片、地圖 SDK。標題列與底部分頁列另有自己的規則。 */
const NOT_BUTTONS = [
  '[aria-haspopup=listbox]', '[aria-haspopup=dialog]', '[role=tab]', '[role=menuitem]', '[role=option]', '[role=switch]', '[role=radio]:not(.tp-segment > *)', '[role=gridcell] *',
  '.tp-global-bottom-nav *', '.tp-global-bottom-nav', '.tp-sidebar-nav-item', '.tp-trip-item', '.tp-account-card', '.tp-time-trigger', '.tp-poi-note-read', '.tp-rail-note-value', '.tp-ai-health-poi-row', '.gm-style *', '.rdp-root *', '.tp-time-cell',
].join(',');

async function lookViolations(page) {
  return page.evaluate(
    ({ notButtons, redWords }) => {
      const red = new RegExp(redWords);
      const buttons = new Set();
      const colors = new Set();
      const shapes = new Set();
      const reds = new Set();
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const cache = new Map();
      const rgba = (c) => {
        if (cache.has(c)) return cache.get(c);
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        const v = [...ctx.getImageData(0, 0, 1, 1).data];
        cache.set(c, v);
        return v;
      };
      const pure = (c) => {
        const [r, g, b, a] = rgba(c);
        return a > 0 && ((r === 255 && g === 255 && b === 255) || (r === 0 && g === 0 && b === 0));
      };
      const isRed = (c) => {
        const [r, g, b, a] = rgba(c);
        return a > 200 && r - g > 95 && r - b > 85;
      };
      const name = (el) => (el.classList[0] ? `.${el.classList[0]}` : el.tagName.toLowerCase());
      const text = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
      const hitInset = (el) => {
        for (const pseudo of ['::before', '::after']) {
          const s = getComputedStyle(el, pseudo);
          if (s.content !== 'none' && s.position === 'absolute' && s.pointerEvents !== 'none' && parseFloat(s.top) < 0) return -parseFloat(s.top) - parseFloat(s.bottom);
        }
        return 0;
      };
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('svg, .gm-style, .tp-print-doc, [data-print-paper], script, style, #vite-error-overlay')) continue;
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (pure(s.backgroundColor)) colors.add(`${name(el)} 底 ${s.backgroundColor}`);
        if (ownText && pure(s.color)) colors.add(`${name(el)} 字 ${s.color}`);
        if (/gradient/.test(s.backgroundImage)) shapes.add(`${name(el)} 漸層`);
        const left = parseFloat(s.borderLeftWidth);
        if (left >= 2 && left > parseFloat(s.borderRightWidth)) shapes.add(`${name(el)} 左邊框 ${left}px`);
        if (ownText && isRed(s.color) && !red.test(text(el)) && !red.test(text(el.parentElement))) reds.add(`${name(el)}「${text(el)}」`);

        if (!el.matches('button, a[href], summary, [role=button]') || el.matches(notButtons)) continue;
        const surface = rgba(s.backgroundColor)[3] > 0 || (parseFloat(s.borderTopWidth) > 0 && rgba(s.borderTopColor)[3] > 0);
        if (el.matches('.tp-btn') && rgba(s.backgroundColor)[3] === 255) {
          let p = el.parentElement;
          while (p && rgba(getComputedStyle(p).backgroundColor)[3] === 0) p = p.parentElement;
          if (p && String(rgba(getComputedStyle(p).backgroundColor)) === String(rgba(s.backgroundColor))) buttons.add(`${name(el)}「${text(el)}」 和底色一樣，看不出是按鈕`);
        }
        const h = Math.round(r.height);
        const w = Math.round(r.width);
        if (!el.matches('.tp-segment > *') && (!surface || h > 60 || (w > 360 && h !== 50))) continue;
        const font = Math.round(parseFloat(s.fontSize));
        const pill = Math.max(parseFloat(s.borderTopLeftRadius), 0) >= h / 2 - 1 || s.borderTopLeftRadius === '50%';
        const iconOnly = !el.textContent.trim();
        const ok = el.matches('.tp-segment > *')
          ? pill && h === 32 && font === 15 && h + hitInset(el) >= 44
          : pill &&
          ((iconOnly && ((w === 44 && h === 44) || (h === 36 && h + hitInset(el) >= 44))) ||
            (!iconOnly && ((h === 44 && font === 17) || (h === 50 && font === 17) || (h === 36 && (font === 15 || font === 17) && h + hitInset(el) >= 44))));
        if (!ok) buttons.add(`${name(el)}「${text(el)}」 ${w}x${h} 字${font}${pill ? '' : ' 非膠囊'}${h === 36 && h + hitInset(el) < 44 ? ' 點擊區不足 44' : ''}`);
      }
      const list = (set) => [...set].sort();
      return { buttons: list(buttons), colors: list(colors), shapes: list(shapes), reds: list(reds) };
    },
    { notButtons: NOT_BUTTONS, redWords: RED_WORDS.source },
  );
}

module.exports = { lookViolations };
