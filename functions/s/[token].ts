import { fetchOgPreview, isBrowserNavigation, isValidShareToken, type Env } from '../_shared/og';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { token } = context.params as { token: string };
  const shell = await context.env.ASSETS.fetch(new Request('https://placeholder/index.html'));

  if (isBrowserNavigation(context.request) || !isValidShareToken(token)) return shell;

  const preview = await fetchOgPreview(context.env, `/api/og/share/${token}`);
  if (!preview) return shell;

  const { startDate, endDate } = preview;
  const name = preview.name.trim() || '行程';
  const destStr = preview.destinations.slice(0, 3).join('、') || (preview.countries ?? '');
  const dateStr = startDate ? (!endDate || startDate === endDate ? startDate : `${startDate} – ${endDate}`) : '';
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
