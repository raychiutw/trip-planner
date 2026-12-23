/**
 * `public/_headers` 的 CSP connect-src 要隨環境變（#1825）：原始檔寫佔位符，build 時換成該 mode 的 api origin。
 * 單一來源：vite.config.ts 的 build 外掛與單元測試都用這支，不各自取代。
 */
export const API_ORIGIN_PLACEHOLDER = '__API_ORIGIN__';

/**
 * @param {string} text `_headers` 原文
 * @param {string} apiBaseUrl 該 mode 的 VITE_API_BASE_URL（只取 origin；必須是 https，本機 e2e 的 http://localhost 例外）
 */
export function renderHeaders(text, apiBaseUrl, environment) {
  let origin;
  try {
    const url = new URL(apiBaseUrl);
    const local = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if (url.protocol !== 'https:' && !local) throw new Error('not https');
    origin = url.origin;
  } catch {
    throw new Error(`VITE_API_BASE_URL 必須是 https 網址（本機 e2e 的 localhost 例外），才能寫進 CSP connect-src：${JSON.stringify(apiBaseUrl)}`);
  }
  const out = text.split(API_ORIGIN_PLACEHOLDER).join(origin);
  if (environment !== 'staging') return out;
  return out.replace(/^[ \t]*Report-To:.*\n/gim, '').replace(/; *report-to [^;\s]*/g, '');
}
