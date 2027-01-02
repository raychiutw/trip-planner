import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as shareGet } from '../../functions/s/[token]';
import { onRequestGet as tripGet } from '../../functions/trip/[[path]]';
import { isValidShareToken } from '../../functions/_shared/og';

const API = 'https://api.test';
const TOKEN = 'A'.repeat(32);
const SHELL = '<html><head><title>Tripline</title></head></html>';
const assets = { fetch: vi.fn(async () => new Response(SHELL)) };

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
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/* eslint-disable @typescript-eslint/no-explicit-any */
const ctx = (url: string, params: any, headers: Record<string, string> = {}, env: any = { API_BASE_URL: API, ASSETS: assets }): any =>
  ({ request: new Request(url, { headers }), params, env });
const share = (headers?: Record<string, string>, env?: any) =>
  shareGet(ctx(`https://x.test/s/${TOKEN}`, { token: TOKEN }, headers, env));
const trip = (id = 'okinawa', headers?: Record<string, string>) => tripGet(ctx(`https://x.test/trip/${id}`, {}, headers));

const PREVIEW = {
  name: '沖繩自駕',
  countries: 'JP',
  destinations: ['那霸', '恩納', '名護'],
  startDate: '2026-07-26',
  endDate: '2026-07-28',
};
const EMPTY = { name: '', countries: null, destinations: [], startDate: null, endDate: null };
const BAD_SHAPES: [string, unknown][] = [
  ['destinations 不是陣列', { ...PREVIEW, destinations: '那霸' }],
  ['destinations 元素不是字串', { ...PREVIEW, destinations: [{ name: '那霸' }] }],
  ['name 不是字串', { ...PREVIEW, name: 1 }],
  ['countries 型別錯', { ...PREVIEW, countries: ['JP'] }],
  ['日期型別錯', { ...PREVIEW, startDate: 20260726 }],
  ['整包是 null', null],
];

describe('/s/:token', () => {
  it('成功：向 OG 分享端點取資料，注入行程名、日期範圍與目的地', async () => {
    apiReturns(PREVIEW);
    const res = await share();
    expect(apiFetch.mock.calls[0]![0]).toBe(`${API}/api/og/share/${TOKEN}`);
    expect(await res.json()).toMatchObject({
      title: '沖繩自駕 · Tripline 行程分享',
      'meta[property="og:title"]': '沖繩自駕 · Tripline 行程分享',
      'meta[property="og:description"]': '2026-07-26 – 2026-07-28 · 那霸、恩納、名護',
      'meta[property="og:url"]': `https://x.test/s/${TOKEN}`,
    });
  });

  it('沒有目的地與日期時退回國家', async () => {
    apiReturns({ ...EMPTY, name: '京都', countries: 'JP' });
    expect(await (await share()).json()).toMatchObject({
      title: '京都 · Tripline 行程分享',
      'meta[property="og:description"]': 'JP',
    });
  });

  it('全部空值時用預設文字', async () => {
    apiReturns(EMPTY);
    expect(await (await share()).json()).toMatchObject({
      title: '行程 · Tripline 行程分享',
      'meta[property="og:description"]': '不用登入即可查看這份行程',
    });
  });

  it.each(BAD_SHAPES)('回應形狀錯誤（%s）退回原 shell', async (_label, body) => {
    apiReturns(body);
    expect(await (await share()).text()).toBe(SHELL);
  });

  it('格式不合的 token 不打 api，回原 shell', async () => {
    const res = await shareGet(ctx('https://x.test/s/bad', { token: 'bad' }));
    expect(await res.text()).toBe(SHELL);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('瀏覽器開頁（Sec-Fetch-Dest: document）不打 api', async () => {
    apiReturns(PREVIEW);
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

  it('api 遲遲不回：2 秒逾時後退回原 shell', async () => {
    vi.useFakeTimers();
    // 內建的 AbortSignal.timeout 不受假時鐘控制，換成用 setTimeout 做的同等版本。
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), ms);
      return controller.signal;
    });
    apiFetch.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    }));
    let html: string | null = null;
    void share().then((res) => res.text()).then((text) => { html = text; });
    await vi.advanceTimersByTimeAsync(1999);
    expect(html).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(html).toBe(SHELL);
  });
});

describe('/trip/*', () => {
  it('成功：向 OG 行程端點取資料，注入 OG', async () => {
    apiReturns(PREVIEW);
    const res = await trip();
    expect(apiFetch.mock.calls[0]![0]).toBe(`${API}/api/og/trips/okinawa`);
    expect(await res.json()).toMatchObject({
      title: '沖繩自駕 — Tripline',
      'meta[property="og:description"]': 'JP 行程',
      'meta[property="og:url"]': 'https://x.test/trip/okinawa',
    });
  });

  it('name 空字串、countries 為 null 時用預設文字', async () => {
    apiReturns(EMPTY);
    expect(await (await trip()).json()).toMatchObject({
      title: '行程 — Tripline',
      'meta[property="og:description"]': '行程規劃',
    });
  });

  it('瀏覽器開頁（Sec-Fetch-Dest: document）不打 api', async () => {
    apiReturns(PREVIEW);
    const res = await trip('okinawa', { 'Sec-Fetch-Dest': 'document' });
    expect(await res.text()).toBe(SHELL);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it.each([404, 500])('api 回 %i（未公開／不存在／故障）回原 shell', async (status) => {
    apiReturns({ error: 'X' }, status);
    const res = await trip();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SHELL);
  });

  it.each(BAD_SHAPES)('回應形狀錯誤（%s）退回原 shell', async (_label, body) => {
    apiReturns(body);
    expect(await (await trip()).text()).toBe(SHELL);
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
