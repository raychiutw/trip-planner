// @vitest-environment jsdom
/**
 * travelRecompute helper — 2026-07-06 車程重算缺口修正的核心防護
 *
 * 驗證：
 *   - single-flight：同 scope 併發 → 只打一次 API，共用同一 promise
 *   - day scope → ?day=N query；無 day / 無效 / <1 → 無 query（全 trip）
 *   - 成功 dispatch tp-segment-updated（觸發 useTripSegments refetch 閉環）
 *   - explicit 失敗 reject（caller 自己 toast）
 *   - auto 模式：gap signature 防重 — 同 signature 只試一次、signature 變化
 *     re-arm、unhealable gap 不受無關 mutation 影響
 *   - auto 模式：in-flight（同 key 或 all-scope）→ 記 signature 後跳過
 *   - auto 失敗 resolve null 不 reject；403 → 該 trip auto 全停（唯讀 viewer）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  requestTravelRecompute,
  getAutoRecomputeStatus,
  __resetTravelRecomputeState,
  recomputeFailedMessage,
} from '../../src/lib/travelRecompute';
import { EVENT } from '../../src/lib/events';

const apiFetchRawMock = vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRawMock(path, init),
}));

function okResponse(data: unknown = { pairsComputed: 1 }) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function failResponse(status = 500) {
  return new Response('{}', { status, headers: { 'Content-Type': 'application/json' } });
}

/** 手動控制 resolve 時機的 deferred response（併發測試用） */
function deferred() {
  let resolve!: (v: unknown) => void;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => {
  apiFetchRawMock.mockReset();
  __resetTravelRecomputeState();
});

describe('requestTravelRecompute — single-flight + scope', () => {
  it('同 scope 併發兩發 → 只打 1 次 API，兩邊拿到同一結果', async () => {
    const d = deferred();
    apiFetchRawMock.mockReturnValue(d.promise as Promise<unknown>);

    const p1 = requestTravelRecompute('t1', 3);
    const p2 = requestTravelRecompute('t1', 3);
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);

    d.resolve(okResponse({ pairsComputed: 7 }));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1?.pairsComputed).toBe(7);
    expect(r2?.pairsComputed).toBe(7);
  });

  it('不同 day scope → 各自打各自的', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    await Promise.all([
      requestTravelRecompute('t1', 1),
      requestTravelRecompute('t1', 2),
    ]);
    expect(apiFetchRawMock).toHaveBeenCalledTimes(2);
  });

  it('day scope 帶 ?day=N；無 day → 無 query', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    await requestTravelRecompute('t1', 4);
    expect(apiFetchRawMock).toHaveBeenLastCalledWith(
      '/trips/t1/recompute-travel?day=4',
      expect.objectContaining({ method: 'POST' }),
    );
    await requestTravelRecompute('t1');
    expect(apiFetchRawMock).toHaveBeenLastCalledWith(
      '/trips/t1/recompute-travel',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('day 收 string（route param）→ normalize 成 ?day=N；無效 string → 全 trip', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    await requestTravelRecompute('t1', '5');
    expect(apiFetchRawMock).toHaveBeenLastCalledWith(
      '/trips/t1/recompute-travel?day=5',
      expect.objectContaining({ method: 'POST' }),
    );
    await requestTravelRecompute('t2', 'abc');
    expect(apiFetchRawMock).toHaveBeenLastCalledWith(
      '/trips/t2/recompute-travel',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it("空字串 / 0 / 負數 day → 全 trip（後端 day 驗證要求 ≥1，?day=0 只會 400）", async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    for (const bad of ['', 0, -1] as const) {
      apiFetchRawMock.mockClear();
      await requestTravelRecompute('t1', bad);
      expect(apiFetchRawMock).toHaveBeenLastCalledWith(
        '/trips/t1/recompute-travel',
        expect.objectContaining({ method: 'POST' }),
      );
    }
  });

  it('settle 後同 scope 再打 → 新的 API call（in-flight 已清）', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    await requestTravelRecompute('t1', 1);
    await requestTravelRecompute('t1', 1);
    expect(apiFetchRawMock).toHaveBeenCalledTimes(2);
  });

  it('成功 dispatch tp-segment-updated with tripId', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    const seen: unknown[] = [];
    const handler = (e: Event) => { seen.push((e as CustomEvent).detail); };
    window.addEventListener(EVENT.segmentUpdated, handler);
    try {
      await requestTravelRecompute('t9', 2);
    } finally {
      window.removeEventListener(EVENT.segmentUpdated, handler);
    }
    expect(seen).toEqual([{ tripId: 't9' }]);
  });

  it('explicit 失敗 → reject（caller 自己 toast）', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(failResponse(503)));
    await expect(requestTravelRecompute('t1', 1)).rejects.toThrow('recompute-travel 503');
  });
});

describe('requestTravelRecompute — auto 模式防護（gap signature）', () => {
  it('同 signature 第二次 auto → null 不打 API；signature 變化 → re-arm', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));

    const r1 = await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(r1?.pairsComputed).toBe(1);
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);

    const r2 = await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(r2).toBeNull();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);

    // adjacency 真的變了（新 mutation 產生不同缺口）→ signature 不同 → re-arm
    const r3 = await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2,2-3' });
    expect(r3?.pairsComputed).toBe(1);
    expect(apiFetchRawMock).toHaveBeenCalledTimes(2);
  });

  it('unhealable gap（signature 不變）不受無關 mutation 影響 — entryUpdated 不 re-arm', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    // 改 note 等無關 mutation 會 dispatch entryUpdated — signature 防重不受影響
    window.dispatchEvent(new CustomEvent(EVENT.entryUpdated, { detail: { tripId: 't1' } }));
    const r = await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(r).toBeNull();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);
  });

  it('all-scope in-flight 時 day-scoped auto 跳過且記 signature（in-flight 即本次嘗試）', async () => {
    const d = deferred();
    apiFetchRawMock.mockReturnValue(d.promise as Promise<unknown>);

    const pAll = requestTravelRecompute('t1'); // explicit all-trip in-flight
    const rAuto = await requestTravelRecompute('t1', 2, { auto: true, signature: '9-10' });
    expect(rAuto).toBeNull();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);

    d.resolve(okResponse());
    await pAll;

    // settle 後同 signature 再 auto → 已記 attempted → 不重打（perf review：
    // 防 refetch race 的一次性 duplicate）
    const rAgain = await requestTravelRecompute('t1', 2, { auto: true, signature: '9-10' });
    expect(rAgain).toBeNull();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);
  });

  it('同 key explicit in-flight 時 auto 跳過 → auto 永不拿到會 reject 的 raw promise', async () => {
    const d = deferred();
    apiFetchRawMock.mockReturnValue(d.promise as Promise<unknown>);

    const pExplicit = requestTravelRecompute('t1', 3); // 同 day-scope explicit in-flight
    const rAuto = await requestTravelRecompute('t1', 3, { auto: true, signature: '5-6' });
    expect(rAuto).toBeNull();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);

    // explicit 那發失敗 → 只有 explicit caller reject，auto 已 settle 為 null
    d.resolve(failResponse(500));
    await expect(pExplicit).rejects.toThrow('recompute-travel 500');
  });

  it('auto 失敗 → resolve null 不 reject；同 signature 不重試', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(failResponse(500)));
    const r = await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(r).toBeNull();
    const r2 = await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(r2).toBeNull();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);
  });

  it('auto 收 403（唯讀 viewer）→ 該 trip auto 全停，連不同 scope/signature 都不再打', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(failResponse(403)));
    const r = await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(r).toBeNull();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);

    // 不同 day、不同 signature — 一樣 skip（no-write trip）
    const r2 = await requestTravelRecompute('t1', 2, { auto: true, signature: '7-8' });
    expect(r2).toBeNull();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);

    // 別的 trip 不受影響
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    const r3 = await requestTravelRecompute('t2', 1, { auto: true, signature: '1-2' });
    expect(r3?.pairsComputed).toBe(1);
  });

  it('403 只停 auto — explicit（手動 ⚠）不受 noWrite flag 影響', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(failResponse(403)));
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    // 手動重算仍會打（reject 給 caller toast）
    await expect(requestTravelRecompute('t1', 1)).rejects.toThrow('recompute-travel 403');
    expect(apiFetchRawMock).toHaveBeenCalledTimes(2);
  });
});

describe('getAutoRecomputeStatus — 重算狀態回報（唯讀 viewer / 持續失敗殘留修正）', () => {
  it('尚未嘗試 / 成功後 → active（成功不留 failed）', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    expect(getAutoRecomputeStatus('t1', 1)).toBe('active');
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(getAutoRecomputeStatus('t1', 1)).toBe('active');
  });

  it('auto 收 403（唯讀 viewer）→ blocked，跨 day / all-scope 一致', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(failResponse(403)));
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(getAutoRecomputeStatus('t1', 1)).toBe('blocked');
    expect(getAutoRecomputeStatus('t1', 2)).toBe('blocked');
    expect(getAutoRecomputeStatus('t1')).toBe('blocked');
  });

  it('auto 持續失敗（非 403）→ 該 scope failed，其他 scope 仍 active', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(failResponse(500)));
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(getAutoRecomputeStatus('t1', 1)).toBe('failed');
    expect(getAutoRecomputeStatus('t1', 2)).toBe('active');
  });

  it('failed scope 後續成功（signature 變 re-arm）→ 回 active（恢復）', async () => {
    apiFetchRawMock.mockResolvedValueOnce(failResponse(500));
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(getAutoRecomputeStatus('t1', 1)).toBe('failed');
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse()));
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2,2-3' });
    expect(getAutoRecomputeStatus('t1', 1)).toBe('active');
  });

  it('終端失敗 dispatch segmentRecomputeFailed（TimelineRail re-render 依據）', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(failResponse(500)));
    const spy = vi.fn();
    window.addEventListener(EVENT.segmentRecomputeFailed, spy);
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    window.removeEventListener(EVENT.segmentRecomputeFailed, spy);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('__reset 清 blocked/failed 狀態', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(failResponse(403)));
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(getAutoRecomputeStatus('t1', 1)).toBe('blocked');
    __resetTravelRecomputeState();
    expect(getAutoRecomputeStatus('t1', 1)).toBe('active');
  });

  it('failed scope re-arm（新 signature）in-flight 期間 → active，不停在 failed（codex P2）', async () => {
    apiFetchRawMock.mockResolvedValueOnce(failResponse(500));
    await requestTravelRecompute('t1', 1, { auto: true, signature: '1-2' });
    expect(getAutoRecomputeStatus('t1', 1)).toBe('failed');
    // 新 signature re-arm，用 deferred 卡住 in-flight — 開跑即清 failed
    const d = deferred();
    apiFetchRawMock.mockReturnValueOnce(d.promise as Promise<unknown>);
    const p = requestTravelRecompute('t1', 1, { auto: true, signature: '1-2,2-3' });
    expect(getAutoRecomputeStatus('t1', 1)).toBe('active');
    d.resolve(okResponse());
    await p;
    expect(getAutoRecomputeStatus('t1', 1)).toBe('active');
  });

  it('auto 讓給 in-flight explicit，該 explicit 失敗 → 標 failed（不停在重新計算中；codex P1）', async () => {
    const d = deferred();
    apiFetchRawMock.mockReturnValueOnce(d.promise as Promise<unknown>);
    const pExplicit = requestTravelRecompute('t1', 3); // explicit in-flight
    const rAuto = await requestTravelRecompute('t1', 3, { auto: true, signature: '5-6' });
    expect(rAuto).toBeNull();
    expect(getAutoRecomputeStatus('t1', 3)).toBe('active'); // explicit 還在跑
    d.resolve(failResponse(500));
    await expect(pExplicit).rejects.toThrow('recompute-travel 500');
    await Promise.resolve(); // flush observer microtask
    expect(getAutoRecomputeStatus('t1', 3)).toBe('failed');
  });
});

describe('requestTravelRecompute — 依 nextFrom 續算', () => {
  it('回應沒有 nextFrom → 只打一次，統計原樣回傳', async () => {
    apiFetchRawMock.mockImplementation(() => Promise.resolve(okResponse({
      pairsComputed: 12, pairsSkippedTransit: 1, pairsSkippedMissingCoords: 0, errorsDetail: [],
    })));
    const result = await requestTravelRecompute('t1');
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ pairsComputed: 12, pairsSkippedTransit: 1, pairsSkippedMissingCoords: 0, errorsDetail: [] });
  });

  it('有 nextFrom → 帶同樣的 day 與 from 續算到沒有 nextFrom，統計為各頁加總', async () => {
    apiFetchRawMock
      .mockResolvedValueOnce(okResponse({
        pairsComputed: 30, pairsSkippedTransit: 2, pairsSkippedMissingCoords: 1,
        errorsDetail: [{ entryId: 11, message: 'a' }], nextFrom: '2-5',
      }))
      .mockResolvedValueOnce(okResponse({
        pairsComputed: 30, pairsSkippedTransit: 0, pairsSkippedMissingCoords: 2, errorsDetail: [], nextFrom: '4-9',
      }))
      .mockResolvedValueOnce(okResponse({
        pairsComputed: 7, pairsSkippedTransit: 1, pairsSkippedMissingCoords: 0,
        errorsDetail: [{ entryId: 42, message: 'b' }],
      }));

    const result = await requestTravelRecompute('t1');

    expect(apiFetchRawMock.mock.calls.map(([path]) => path)).toEqual([
      '/trips/t1/recompute-travel',
      '/trips/t1/recompute-travel?from=2-5',
      '/trips/t1/recompute-travel?from=4-9',
    ]);
    expect(result).toEqual({
      pairsComputed: 67,
      pairsSkippedTransit: 3,
      pairsSkippedMissingCoords: 3,
      errorsDetail: [{ entryId: 11, message: 'a' }, { entryId: 42, message: 'b' }],
    });
  });

  it('單日續算保留 day 參數', async () => {
    apiFetchRawMock
      .mockResolvedValueOnce(okResponse({ pairsComputed: 30, nextFrom: '3-31' }))
      .mockResolvedValueOnce(okResponse({ pairsComputed: 4 }));

    const result = await requestTravelRecompute('t1', 3);

    expect(apiFetchRawMock.mock.calls.map(([path]) => path)).toEqual([
      '/trips/t1/recompute-travel?day=3',
      '/trips/t1/recompute-travel?day=3&from=3-31',
    ]);
    expect(result?.pairsComputed).toBe(34);
  });

  it('續算途中回 503 → 停止續算並 reject；已算完的頁仍通知重新載入交通段', async () => {
    apiFetchRawMock
      .mockResolvedValueOnce(okResponse({ pairsComputed: 30, nextFrom: '2-5' }))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { code: 'MAPS_QUOTA_EXHAUSTED', message: '本月查詢額度已用完' } }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      ));
    const seen: unknown[] = [];
    const handler = (e: Event) => { seen.push((e as CustomEvent).detail); };
    window.addEventListener(EVENT.segmentUpdated, handler);
    try {
      await expect(requestTravelRecompute('t1')).rejects.toMatchObject({ status: 503 });
    } finally {
      window.removeEventListener(EVENT.segmentUpdated, handler);
    }
    expect(apiFetchRawMock).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([{ tripId: 't1' }]);
    expect(recomputeFailedMessage('車程更新失敗')).toContain('查詢額度已用完');
  });

  it('續算途中回 429 → 停止續算，失敗提示顯示要等多久', async () => {
    apiFetchRawMock
      .mockResolvedValueOnce(okResponse({ pairsComputed: 30, nextFrom: '2-5' }))
      .mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '30' } }));

    await expect(requestTravelRecompute('t1')).rejects.toMatchObject({ status: 429 });
    expect(apiFetchRawMock).toHaveBeenCalledTimes(2);
    expect(recomputeFailedMessage('預設')).not.toBe('預設');
  });

  it('第一頁就失敗 → 不通知重新載入', async () => {
    apiFetchRawMock.mockResolvedValueOnce(failResponse(503));
    const handler = vi.fn();
    window.addEventListener(EVENT.segmentUpdated, handler);
    try {
      await expect(requestTravelRecompute('t1')).rejects.toMatchObject({ status: 503 });
    } finally {
      window.removeEventListener(EVENT.segmentUpdated, handler);
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it('同一個 nextFrom 重複出現 → 停止續算並 reject，失敗提示用呼叫端文案', async () => {
    apiFetchRawMock
      .mockResolvedValueOnce(okResponse({ pairsComputed: 30, nextFrom: '2-5' }))
      .mockResolvedValueOnce(okResponse({ pairsComputed: 0, nextFrom: '2-5' }))
      .mockResolvedValue(okResponse({ pairsComputed: 0 }));
    const handler = vi.fn();
    window.addEventListener(EVENT.segmentUpdated, handler);
    try {
      await expect(requestTravelRecompute('t1')).rejects.toThrow();
    } finally {
      window.removeEventListener(EVENT.segmentUpdated, handler);
    }
    expect(apiFetchRawMock).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(recomputeFailedMessage('車程更新失敗')).toBe('車程更新失敗');
  });

  it('超過 20 頁還有 nextFrom → 停在第 20 頁並 reject', async () => {
    let page = 0;
    apiFetchRawMock.mockImplementation(() => {
      page++;
      return Promise.resolve(okResponse({ pairsComputed: 30, nextFrom: `${page + 1}-1` }));
    });
    await expect(requestTravelRecompute('t1')).rejects.toThrow();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(20);
    expect(recomputeFailedMessage('車程更新失敗')).toBe('車程更新失敗');
  });

  it('剛好 20 頁算完 → 正常回傳加總', async () => {
    let page = 0;
    apiFetchRawMock.mockImplementation(() => {
      page++;
      return Promise.resolve(okResponse(page < 20 ? { pairsComputed: 30, nextFrom: `${page + 1}-1` } : { pairsComputed: 5 }));
    });
    const result = await requestTravelRecompute('t1');
    expect(apiFetchRawMock).toHaveBeenCalledTimes(20);
    expect(result?.pairsComputed).toBe(19 * 30 + 5);
  });
});

describe('recomputeFailedMessage — 路線額度用完', () => {
  it('最近一次重算因額度用完失敗時顯示額度文案，其他失敗沿用呼叫端文案', async () => {
    apiFetchRawMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'MAPS_QUOTA_EXHAUSTED', message: '本月查詢額度已用完', reason: 'monthly_limit', resumeAt: '2027-01-01T08:00:00.000Z', resumeDate: '2027-01-01' } }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
    await expect(requestTravelRecompute('t1', 1)).rejects.toThrow();
    expect(recomputeFailedMessage('車程更新失敗')).toBe('本月查詢額度已用完，2027 年 1 月 1 日恢復（車程時間尚未更新）');

    apiFetchRawMock.mockResolvedValueOnce(failResponse(502));
    await expect(requestTravelRecompute('t1', 1)).rejects.toThrow();
    expect(recomputeFailedMessage('車程更新失敗')).toBe('車程更新失敗');
  });
});
