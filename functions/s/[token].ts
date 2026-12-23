/**
 * Pages Function: /s/:token — 公開分享頁的動態 OG meta 注入（v2.42.0 B1）。
 *
 * 取 SPA index.html，用 HTMLRewriter 把該分享連結的行程名 / 日期 / 目的地注入 og/twitter meta，
 * 讓貼到 LINE/Messenger/Slack 時有像樣的連結預覽（crawler 不跑 JS，純靠 server 注入的
 * <head> meta）。瀏覽器照常載入 SPA → TripSharePage。
 *
 * 資料來自 api 的公開端點 GET /api/share/:token。該端點每打一次就算一次瀏覽、且有限流，所以
 * 瀏覽器開頁（Sec-Fetch-Dest: document）不打：SPA 自己會打同一支端點，也會自己改 document.title。
 *
 * 安全：只取行程名/日期/目的地。token 無效/已關閉/已過期、api 失敗或逾時 → 直接回原始 shell
 * （通用 OG），由 React 顯示對應狀態；絕不讓 /s/:token 整頁壞掉。
 */
import { fetchPublic, isValidShareToken, type Env } from '../_shared/og';

/** GET /api/share/:token 回應裡 OG 用得到的欄位。 */
interface SharePayload {
  meta: { name: string | null; title: string | null; countries: string | null; destinations: { name: string }[] };
  days: { date: string | null }[];
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { token } = context.params as { token: string };
  const shell = await context.env.ASSETS.fetch(new Request('https://placeholder/index.html'));

  if (context.request.headers.get('Sec-Fetch-Dest') === 'document' || !isValidShareToken(token)) return shell;

  const data = (await fetchPublic<SharePayload>(context.env, `/api/share/${token}`))?.data;
  if (!data?.meta) return shell;

  const { meta, days } = data;
  const name = (meta.title || meta.name || '行程').trim();
  const destStr = (meta.destinations ?? []).slice(0, 3).map((d) => d.name).filter(Boolean).join('、') || (meta.countries ?? '');
  const dates = (days ?? []).map((d) => d.date).filter((d): d is string => !!d).sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  const dateStr = first ? (first === last ? first : `${first} – ${last}`) : '';
  const ogTitle = `${name} · Tripline 行程分享`;
  const ogDesc = [dateStr, destStr].filter(Boolean).join(' · ') || '不用登入即可查看這份行程';

  const url = new URL(context.request.url);
  const shareUrl = `${url.origin}/s/${token}`;
  const set = (content: string) => ({ element(el: { setAttribute(n: string, v: string): void }) { el.setAttribute('content', content); } });
  return new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(ogTitle); } })
    .on('meta[property="og:title"]', set(ogTitle))
    .on('meta[property="og:description"]', set(ogDesc))
    .on('meta[property="og:url"]', set(shareUrl))
    .on('meta[name="twitter:title"]', set(ogTitle))
    .on('meta[name="twitter:description"]', set(ogDesc))
    .transform(shell);
};
