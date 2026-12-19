import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/lib/errors';
import { sendViaTypedApi } from '../../src/lib/offline';

afterEach(() => { vi.unstubAllGlobals(); });

describe('app 的離線送出函式', () => {
  it('照佇列的方法、路徑與 body 送出', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const data = await sendViaTypedApi('PATCH', '/api/trips/t1/notes/9', { text: 'b' });

    expect(data).toEqual({ id: 1 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/trips/t1/notes/9');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ text: 'b' });
  });

  it('非 2xx 丟出帶狀態碼的 ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'DATA_NOT_FOUND' } }), { status: 404 })));

    await expect(sendViaTypedApi('DELETE', '/api/trips/t1/notes/9')).rejects.toMatchObject({ status: 404 });
    await expect(sendViaTypedApi('DELETE', '/api/trips/t1/notes/9')).rejects.toBeInstanceOf(ApiError);
  });
});
