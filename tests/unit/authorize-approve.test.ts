/**
 * approveAuthorization：批准授權（含生物辨識意圖與重試）。回 redirect | failed。
 * 邊界是 getAuthorizeAuth().apiFetch（以 fake 取代）。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const fake = vi.hoisted(() => ({ apiFetch: vi.fn(), getAuthorizeAuth: vi.fn() }));
vi.mock('../../src/lib/auth', async (orig) => ({ ...(await orig<typeof import('../../src/lib/auth')>()), getAuthorizeAuth: fake.getAuthorizeAuth }));

import { approveAuthorization, denyAuthorization } from '../../src/lib/auth/authorizeApprove';

const CB = 'https://trip-planner-dby.pages.dev/mobile/oauth/callback?code=abc&state=st1';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const calls = () => fake.apiFetch.mock.calls.map(([u]) => String(u));
const count = (suffix: string) => calls().filter((u) => u.endsWith(suffix)).length;
const plain = { wantBio: false };

let approveRes: () => Response | Promise<Response>;
// GET 授權請求（approve 400 後用來判斷請求是否還在）
let requestRes: () => Response | Promise<Response>;
// intentResults 依序回應：Error 代表網路失敗，數字代表 HTTP 狀態；用完後固定 204
let intentResults: Array<number | Error>;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  approveRes = () => json({ redirect_to: CB });
  requestRes = () => json({ client: { app_name: 'Claude', kind: 'mcp_oauth' }, scopes: ['trips:read'] });
  intentResults = [];
  let i = 0;
  fake.apiFetch.mockReset().mockImplementation(async (input: string) => {
    if (String(input).endsWith('/intent')) {
      const r = intentResults[i++] ?? 204;
      if (r instanceof Error) throw r;
      return new Response(null, { status: r });
    }
    if (String(input).endsWith('/requests/req1')) return requestRes();
    return approveRes();
  });
  fake.getAuthorizeAuth.mockReset().mockReturnValue({ apiFetch: fake.apiFetch });
});
afterEach(() => { vi.useRealTimers(); });

const run = async (opts: { wantBio: boolean }) => {
  const p = approveAuthorization('req1', opts);
  await vi.advanceTimersByTimeAsync(5000);
  return p;
};

describe('批准結果', () => {
  it('200 → redirect，打的是 approve 端點（POST）', async () => {
    expect(await run(plain)).toEqual({ kind: 'redirect', url: CB });
    expect(fake.apiFetch).toHaveBeenCalledWith('/api/oauth/authorize/requests/req1/approve', { method: 'POST' });
  });

  it('redirect_to 不是 https／loopback → failed bad-redirect', async () => {
    approveRes = () => json({ redirect_to: 'javascript:alert(1)' });
    expect(await run(plain)).toEqual({ kind: 'failed', reason: 'bad-redirect' });
  });

  it('沒有 redirect_to → failed bad-redirect', async () => {
    approveRes = () => json({});
    expect(await run(plain)).toEqual({ kind: 'failed', reason: 'bad-redirect' });
  });

  it('400 → failed expired', async () => {
    approveRes = () => json({ error: { code: 'DATA_VALIDATION', message: 'x' } }, 400);
    expect(await run(plain)).toEqual({ kind: 'failed', reason: 'expired' });
  });

  it('apiFetch 丟錯 → failed network', async () => {
    approveRes = () => { throw new TypeError('x'); };
    expect(await run(plain)).toEqual({ kind: 'failed', reason: 'network' });
  });
});

describe('403', () => {
  const forbidden = (code: string) => json({ error: { code, message: 'x' } }, 403);

  it('OAUTH_REAUTH_REQUIRED（api 已移除的舊碼）不做特殊處理 → failed forbidden', async () => {
    approveRes = () => forbidden('OAUTH_REAUTH_REQUIRED');
    expect(await run(plain)).toEqual({ kind: 'failed', reason: 'forbidden' });
  });

  it('一般 403 PERM_DENIED → failed forbidden，不是「請求已過期」', async () => {
    approveRes = () => forbidden('PERM_DENIED');
    expect(await run(plain)).toEqual({ kind: 'failed', reason: 'forbidden' });
  });
});

describe('intent 呼叫（只重試網路錯誤與 5xx，最多共 3 次）', () => {
  const bio = { wantBio: true };

  it('送 POST { intent: "enable" }，且先於 approve', async () => {
    await run(bio);
    const intent = fake.apiFetch.mock.calls.find(([u]) => String(u).endsWith('/intent'));
    expect(intent?.[0]).toBe('/api/oauth/authorize/requests/req1/intent');
    expect((intent?.[1] as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((intent?.[1] as RequestInit).body))).toEqual({ intent: 'enable' });
    expect(calls().map((u) => u.split('/').pop())).toEqual(['intent', 'approve']);
  });

  it('第一次網路失敗、第二次成功 → intent 共 2 次，approve 只 1 次', async () => {
    intentResults = [new TypeError('Failed to fetch')];
    expect(await run(bio)).toEqual({ kind: 'redirect', url: CB });
    expect(calls().map((u) => u.split('/').pop())).toEqual(['intent', 'intent', 'approve']);
  });

  it('5xx 也重試：500 後成功 → intent 共 2 次', async () => {
    intentResults = [500];
    await run(bio);
    expect(count('/intent')).toBe(2);
    expect(count('/approve')).toBe(1);
  });

  it('連續 3 次失敗 → 放棄重試，仍 approve 並 redirect，intent 剛好 3 次', async () => {
    intentResults = [new TypeError('x'), 503, new TypeError('x'), 500];
    expect(await run(bio)).toEqual({ kind: 'redirect', url: CB });
    expect(count('/intent')).toBe(3);
    expect(count('/approve')).toBe(1);
  });

  it.each([400, 401, 403])('%i → 不重試，intent 只 1 次就 approve', async (status) => {
    intentResults = [status, status, status];
    await run(bio);
    expect(count('/intent')).toBe(1);
    expect(count('/approve')).toBe(1);
  });

  it('一次就成功 → 不重試', async () => {
    await run(bio);
    expect(count('/intent')).toBe(1);
  });

  it('wantBio=false → 不呼叫 intent', async () => {
    await run(plain);
    expect(count('/intent')).toBe(0);
  });
});

describe('MCP 授權：帶使用者的勾選（#1775）', () => {
  const grant = { scopes: ['trips:read', 'favorites:read'] as const, trip_range: { kind: 'selected' as const, tripIds: ['t1', 't2'] } };

  it('有 grant → 以 JSON body 送出勾選的存取範圍與行程範圍', async () => {
    expect(await run({ wantBio: false, grant: { scopes: [...grant.scopes], trip_range: grant.trip_range } })).toEqual({ kind: 'redirect', url: CB });
    const [url, init] = fake.apiFetch.mock.calls.find(([u]) => String(u).endsWith('/approve'))!;
    expect(url).toBe('/api/oauth/authorize/requests/req1/approve');
    expect((init as RequestInit).method).toBe('POST');
    expect(new Headers((init as RequestInit).headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ scopes: ['trips:read', 'favorites:read'], trip_range: { kind: 'selected', tripIds: ['t1', 't2'] } });
  });

  it('有 grant 時 400 DATA_VALIDATION → invalid，帶 api 的訊息（請求沒被消耗，可修正重送）', async () => {
    approveRes = () => json({ error: { code: 'DATA_VALIDATION', message: '欄位不正確：trip_range.tripIds（必須是自己所屬的行程）' } }, 400);
    expect(await run({ wantBio: false, grant: { scopes: ['trips:read'], trip_range: { kind: 'all' } } }))
      .toEqual({ kind: 'invalid', message: '欄位不正確：trip_range.tripIds（必須是自己所屬的行程）' });
  });

  it('有 grant 時 400、但重新讀取授權請求也失敗（請求已不存在）→ failed expired，不看訊息文字', async () => {
    approveRes = () => json({ error: { code: 'DATA_VALIDATION', message: '這個請求已經失效了' } }, 400);
    requestRes = () => json({ error: { code: 'DATA_VALIDATION', message: '這個請求已經失效了' } }, 400);
    expect(await run({ wantBio: false, grant: { scopes: ['trips:read'] } })).toEqual({ kind: 'failed', reason: 'expired' });
    expect(count('/requests/req1')).toBe(1);
  });

  it('有 grant 時 400 且請求還在，即使訊息以「授權請求不存在」開頭也當勾選錯誤 → invalid', async () => {
    approveRes = () => json({ error: { code: 'DATA_VALIDATION', message: '授權請求不存在的行程：t9' } }, 400);
    expect(await run({ wantBio: false, grant: { scopes: ['trips:read'] } })).toEqual({ kind: 'invalid', message: '授權請求不存在的行程：t9' });
  });

  it('有 grant 時 400、重新讀取遇到網路錯誤 → failed network', async () => {
    approveRes = () => json({ error: { code: 'DATA_VALIDATION', message: 'x' } }, 400);
    requestRes = () => { throw new TypeError('Failed to fetch'); };
    expect(await run({ wantBio: false, grant: { scopes: ['trips:read'] } })).toEqual({ kind: 'failed', reason: 'network' });
  });

  it('沒有 grant（預先註冊 client）→ 不帶 body，維持原本呼叫', async () => {
    await run(plain);
    expect(fake.apiFetch).toHaveBeenCalledWith('/api/oauth/authorize/requests/req1/approve', { method: 'POST' });
  });
});

describe('拒絕', () => {
  it('POST deny → redirect 到 api 回的 redirect_to（帶 error=access_denied）', async () => {
    const denied = 'https://claude.ai/api/mcp/auth_callback?error=access_denied&state=s1';
    approveRes = () => json({ redirect_to: denied });
    expect(await denyAuthorization('req1')).toEqual({ kind: 'redirect', url: denied });
    expect(fake.apiFetch).toHaveBeenCalledWith('/api/oauth/authorize/requests/req1/deny', { method: 'POST' });
  });

  it('deny 失敗 → failed expired', async () => {
    approveRes = () => json({ error: { code: 'DATA_VALIDATION', message: 'x' } }, 400);
    expect(await denyAuthorization('req1')).toEqual({ kind: 'failed', reason: 'expired' });
  });
});
