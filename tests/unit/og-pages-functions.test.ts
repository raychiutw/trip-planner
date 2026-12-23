/**
 * functions/s/[token].ts、functions/trip/[[path]].ts 的行為守門（#1627）：
 * OG 資料只向新 api 的公開端點取得（Pages 專案沒有 D1 綁定）；api 失敗或逾時一律退回原 shell。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as shareGet } from '../../functions/s/[token]';
import { onRequestGet as tripGet } from '../../functions/trip/[[path]]';
import { isValidShareToken } from '../../functions/_shared/og';

const API = 'https://api.test';
const TOKEN = 'A'.repeat(32);
const SHELL = '<html><head><title>Tripline</title></head></html>';
const assets = { fetch: vi.fn(async () => new Response(SHELL)) };

/** node 沒有 HTMLRewriter：假件把每個 selector 寫入的值記下來，序列化成 JSON 當回應內容。 */
class FakeRewriter {
  private handlers: [string, { element(el: unknown): void }][] = [];
  on(selector: string, handler: { element(el: unknown): void }) {
    this.handlers.push([selector, handler]);
    return this;
  }
  transform(res: Response) {
    const out: Record<string, string> = {};
    for (const [selector, handler] of this.handlers) {
      handler.element({
        setInnerContent: (v: string) => { out[selector] = v; },
        setAttribute: (_n: string, v: string) => { out[selector] = v; },
      });
    }
    return new Response(JSON.stringify(out), { status: res.status });
  }
}

const apiFetch = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
const apiReturns = (body: unknown, status = 200) =>
  apiFetch.mockImplementation(async () => new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  apiFetch.mockReset();
  vi.stubGlobal('fetch', apiFetch);
  vi.stubGlobal('HTMLRewriter', FakeRewriter);
});
afterEach(() => { vi.unstubAllGlobals(); });

/* eslint-disable @typescript-eslint/no-explicit-any */
const ctx = (url: string, params: any, headers: Record<string, string> = {}, env: any = { API_BASE_URL: API, ASSETS: assets }): any =>
  ({ request: new Request(url, { headers }), params, env });
const share = (headers?: Record<string, string>, env?: any) =>
  shareGet(ctx(`https://x.test/s/${TOKEN}`, { token: TOKEN }, headers, env));
const trip = (id = 'okinawa', env?: any) => tripGet(ctx(`https://x.test/trip/${id}`, {}, {}, env));

const SHARE_PAYLOAD = {
  meta: {
    name: 'okinawa-2026',
    title: '沖繩自駕',
    countries: 'JP',
    destinations: [{ name: '那霸' }, { name: '恩納' }, { name: '名護' }, { name: '本部' }],
  },
  days: [{ date: '2026-07-28' }, { date: null }, { date: '2026-07-26' }],
  notes: {},
};

describe('/s/:token', () => {
  it('成功：向公開分享端點取資料，注入行程名、日期範圍與前三個目的地', async () => {
    apiReturns(SHARE_PAYLOAD);
    const res = await share();
    expect(apiFetch.mock.calls[0]![0]).toBe(`${API}/api/share/${TOKEN}`);
    expect(await res.json()).toMatchObject({
      title: '沖繩自駕 · Tripline 行程分享',
      'meta[property="og:title"]': '沖繩自駕 · Tripline 行程分享',
      'meta[property="og:description"]': '2026-07-26 – 2026-07-28 · 那霸、恩納、名護',
      'meta[property="og:url"]': `https://x.test/s/${TOKEN}`,
    });
  });

  it('沒有目的地與日期時退回國家', async () => {
    apiReturns({ meta: { name: '京都', title: '', countries: 'JP', destinations: [] }, days: [] });
    expect(await (await share()).json()).toMatchObject({
      title: '京都 · Tripline 行程分享',
      'meta[property="og:description"]': 'JP',
    });
  });

  it('格式不合的 token 不打 api，回原 shell', async () => {
    const res = await shareGet(ctx('https://x.test/s/bad', { token: 'bad' }));
    expect(await res.text()).toBe(SHELL);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('瀏覽器開頁（Sec-Fetch-Dest: document）不打 api —— 不多算瀏覽次數', async () => {
    apiReturns(SHARE_PAYLOAD);
    const res = await share({ 'Sec-Fetch-Dest': 'document' });
    expect(await res.text()).toBe(SHELL);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it.each([404, 429, 500])('api 回 %i 退回原 shell（200）', async (status) => {
    apiReturns({ error: 'X' }, status);
    const res = await share();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SHELL);
    expect(apiFetch).toHaveBeenCalled();
  });

  it('api 連線失敗、回非 JSON、或沒設 API_BASE_URL 都退回原 shell', async () => {
    apiFetch.mockRejectedValue(new Error('boom'));
    expect(await (await share()).text()).toBe(SHELL);
    apiFetch.mockImplementation(async () => new Response('<html>', { status: 200 }));
    expect(await (await share()).text()).toBe(SHELL);
    apiFetch.mockClear();
    expect(await (await share({}, { ASSETS: assets })).text()).toBe(SHELL);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('api 遲遲不回：逾時後退回原 shell', async () => {
    apiFetch.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    }));
    expect(await (await share()).text()).toBe(SHELL);
  }, 4000);
});

describe('/trip/*', () => {
  it('成功：向公開行程端點取資料，注入 OG', async () => {
    apiReturns({ name: 'okinawa', title: '沖繩自駕', countries: 'JP' });
    const res = await trip();
    expect(apiFetch.mock.calls[0]![0]).toBe(`${API}/api/trips/okinawa`);
    expect(await res.json()).toMatchObject({
      title: '沖繩自駕 — Tripline',
      'meta[property="og:description"]': 'JP 行程',
      'meta[property="og:url"]': 'https://x.test/trip/okinawa',
    });
  });

  it('api 回 404 → 404 HTML', async () => {
    apiReturns({ error: 'X' }, 404);
    const res = await trip('nope');
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toContain('text/html');
  });

  it.each([403, 500])('api 回 %i（未公開行程／故障）回原 shell，SPA 照常載入', async (status) => {
    apiReturns({ error: 'X' }, status);
    const res = await trip();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SHELL);
  });

  it('api 連線失敗回原 shell', async () => {
    apiFetch.mockRejectedValue(new Error('boom'));
    expect(await (await trip()).text()).toBe(SHELL);
  });

  it('沒有 tripId 回 404 HTML（不打 api）', async () => {
    const res = await tripGet(ctx('https://x.test/trip/', {}));
    expect(res.status).toBe(404);
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe('_shared/og', () => {
  it('isValidShareToken 只收 20–64 個 URL-safe 字元', () => {
    expect(isValidShareToken('a'.repeat(19))).toBe(false);
    expect(isValidShareToken('a'.repeat(20))).toBe(true);
    expect(isValidShareToken('a'.repeat(65))).toBe(false);
    expect(isValidShareToken('a'.repeat(19) + '!')).toBe(false);
  });
});
