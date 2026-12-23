// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { swNavigationFallback } from '../../scripts/sw-api-cache.mjs';

const rule = swNavigationFallback();
const matches = (path: string, mode: RequestMode = 'navigate') =>
  (rule.urlPattern as (o: { request: { mode: RequestMode }; url: URL }) => boolean)({ request: { mode }, url: new URL(path, 'https://app.example') });

describe('service worker 的 navigation fallback', () => {
  it('有網路時照常走網路；沒網路時改用 precache 的 index.html', () => {
    expect(rule.handler).toBe('NetworkOnly');
    expect(rule.options.precacheFallback).toEqual({ fallbackURL: '/index.html' });
  });

  it('套用在所有 app 的頁面導覽，包含深層路由', () => {
    expect(matches('/trips')).toBe(true);
    expect(matches('/trip/okinawa-2026/edit?x=1')).toBe(true);
    expect(matches('/')).toBe(true);
  });

  it('不套用在非導覽請求與 manage／admin', () => {
    expect(matches('/trips', 'cors')).toBe(false);
    expect(matches('/manage/')).toBe(false);
    expect(matches('/admin')).toBe(false);
    expect(matches('/managed-trips')).toBe(true);
  });

  it('urlPattern 自給自足，可被 workbox 以 toString 內嵌', () => {
    const inlined = new Function(`return (${String(rule.urlPattern)})`)() as typeof rule.urlPattern;
    expect((inlined as (o: unknown) => boolean)({ request: { mode: 'navigate' }, url: new URL('https://a.example/trips') })).toBe(true);
  });
});
