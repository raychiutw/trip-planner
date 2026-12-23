/**
 * Pages Function: /trip/* — 動態 meta 注入
 *
 * 從 URL 路徑取得 tripId，向 api 的公開端點 GET /api/trips/:id（匿名）取得行程 meta，
 * 用 HTMLRewriter 注入 og meta，回傳修改後的 index.html。
 * 匿名只讀得到已公開的行程：未公開（403）、api 失敗或逾時一律回原 shell，只有查無行程回 404。
 */

import { fetchPublic, type Env } from '../_shared/og';

interface TripMeta {
  name: string | null;
  title: string | null;
  countries: string | null;
}

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="zh-TW">
<head><meta charset="UTF-8"><title>找不到行程 — Tripline</title></head>
<body><h1>404 找不到行程</h1><p>請確認行程網址是否正確。</p></body>
</html>`;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  // pathname: /trip/okinawa-trip-2026-Ray or /trip/okinawa-trip-2026-Ray/...
  const pathParts = url.pathname.replace(/^\/trip\//, '').split('/');
  const tripId = pathParts[0];

  if (!tripId) {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=UTF-8' },
    });
  }

  const result = await fetchPublic<TripMeta>(context.env, `/api/trips/${tripId}`);

  if (result?.status === 404) {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=UTF-8' },
    });
  }

  const assetResponse = await context.env.ASSETS.fetch(
    new Request('https://placeholder/index.html'),
  );
  const trip = result?.data;
  if (!trip) return assetResponse;

  // title || name fallback (destination-named trips have title='' and rely on name) — mirrors /s/[token].ts
  const displayName = (trip.title || trip.name || '行程').trim();
  const ogTitle = `${displayName} — Tripline`;
  const ogDescription = trip.countries ? `${trip.countries} 行程` : '行程規劃';
  const tripUrl = `${url.origin}/trip/${tripId}`;
  const set = (content: string) => ({
    element(el: { setAttribute(name: string, value: string): void }) {
      el.setAttribute('content', content);
    },
  });

  return new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(ogTitle);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute('content', ogTitle);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute('content', ogDescription);
      },
    })
    .on('meta[property="og:site_name"]', {
      element(el) {
        el.setAttribute('content', 'Tripline');
      },
    })
    .on('meta[property="og:url"]', set(tripUrl))
    .on('meta[name="twitter:title"]', set(ogTitle))
    .on('meta[name="twitter:description"]', set(ogDescription))
    .on('meta[name="twitter:url"]', set(tripUrl))
    .transform(assetResponse);
};
