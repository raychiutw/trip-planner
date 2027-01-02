/** 部署切換的瞬間，Pages 會用 200 的 index.html 回應還沒到位的 chunk；SW 不能把它留在快取。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(__dirname, '../..');

function fakeCache(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries).map(([url, type]) => [url, new Response('x', { headers: { 'content-type': type } })]));
  return {
    keys: async () => [...map.keys()].map((url) => ({ url })),
    match: async (req: { url: string }) => map.get(req.url),
    delete: async (req: { url: string }) => map.delete(req.url),
    urls: () => [...map.keys()],
  };
}

describe('sw-precache-guard', () => {
  it('啟用時刪掉內容是 HTML 的 js／css，其餘保留', async () => {
    const o = 'https://x.test';
    const cache = fakeCache({
      [`${o}/assets/Bad-1.js`]: 'text/html; charset=utf-8',
      [`${o}/assets/Bad-2.css?__WB_REVISION__=1`]: 'text/html',
      [`${o}/assets/Good-1.js`]: 'application/javascript',
      [`${o}/index.html?__WB_REVISION__=1`]: 'text/html',
      [`${o}/api/trips`]: 'application/json',
    });
    const handlers: Record<string, (e: { waitUntil: (p: Promise<unknown>) => void }) => void> = {};
    const caches = { keys: async () => ['precache'], open: async () => cache };
    vm.runInNewContext(readFileSync(path.join(ROOT, 'public/sw-precache-guard.js'), 'utf8'), {
      self: { addEventListener: (n: string, h: never) => { handlers[n] = h; } }, caches, URL, Promise,
    });
    let done: Promise<unknown> = Promise.resolve();
    handlers.activate({ waitUntil: (p) => { done = p; } });
    await done;
    expect(cache.urls()).toEqual([`${o}/assets/Good-1.js`, `${o}/index.html?__WB_REVISION__=1`, `${o}/api/trips`]);
  });

  it('build 產出的 SW 會載入 guard', () => {
    expect(readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8')).toMatch(/importScripts: \['sw-precache-guard\.js'\]/);
  });
});

describe('lazyWithRetry 重新載入次數', () => {
  const reload = vi.fn();
  beforeEach(() => {
    vi.resetModules(); vi.useFakeTimers(); reload.mockReset();
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    vi.stubGlobal('window', { location: { reload } });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('一分鐘內只重新載入一次，之後的失敗交給 ErrorBoundary；過了一分鐘可再試', async () => {
    const { reloadOnceForStaleChunk } = await import('../../src/lib/lazyWithRetry');
    expect(reloadOnceForStaleChunk()).toBe(true);
    expect(reloadOnceForStaleChunk()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_001);
    expect(reloadOnceForStaleChunk()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('開頁時不清掉紀錄，否則壞掉的 chunk 會無限重新載入', () => {
    for (const file of ['main.tsx', 'appRoutes.tsx']) {
      expect(readFileSync(path.join(ROOT, 'src/entries', file), 'utf8')).not.toContain('lazyWithRetry_reloaded');
    }
  });
});
