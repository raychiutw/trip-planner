/**
 * travelRecompute — POST /recompute-travel 的共用 single-flight 入口
 *
 * ## 為何存在（2026-07-06 車程重算缺口重盤）
 *
 * 車程 invalidation 原本散彈式分佈在各頁面「自己記得打」recompute-travel：
 * 新增（AddStopPage / AddCustomStopPage / AddPoiFavoriteToTripPage）、換 POI
 * （ChangePoiPage）、拖曳排序（TimelineRail）有打；**刪除（TimelineRail /
 * EditEntryPage）、搬日/複製（EntryActionPage）、後端直寫（AI chat / import /
 * share clone / tp-* CLI）全漏**。所有觸發點（含 TimelineRail self-healing
 * 自動補算）改走本 helper，dedup 才成立。
 *
 * ## 兩種模式
 *
 * - **explicit**（預設）：mutation 後顯式觸發。同 scope 併發 → 共用同一
 *   in-flight promise（single-flight），caller 各自掛 .then/.catch 做自己的
 *   toast UX。失敗 reject。
 * - **auto**（`{ auto: true, signature }`，TimelineRail self-healing 用）：
 *   以 **gap signature**（缺口 pair 清單的指紋）防重 — 同一個缺口每個 scope
 *   只自動嘗試一次；缺口內容改變（真的有新 mutation 改了 adjacency）→
 *   signature 不同 → 天然 re-arm。unhealable gap（缺座標 pair、持續 API 錯）
 *   signature 永遠相同 → 永不重打，不受無關 mutation（改 note 等）影響
 *   （codex review P1 / perf CRIT-2）。失敗 resolve null 不 reject、不 toast；
 *   收到 403（唯讀 viewer）→ 該 trip 的 auto 整個停用（codex review P2）。
 *   恢復路徑（v2.55.x TravelPill 手動鈕移除後）：page reload 清 module-level
 *   狀態、或真實 mutation 改變 gap signature → auto 天然 re-arm；缺座標 pair
 *   需 user 補座標後 gap 才成立（TravelPill 顯「缺座標」提示）。唯讀 viewer
 *   本就不可寫，無恢復路徑（改顯中性 chip、不再紅字警示）。
 *
 * ## 重算狀態回報（2026-07-08）
 *
 * 終端失敗（403 唯讀 / 持續 API 錯）除了停用 auto，另 dispatch
 * segmentRecomputeFailed + 記 blocked/failed；getAutoRecomputeStatus() 讓
 * TravelPill 由樂觀「重新計算中」改顯誠實「待更新」——不對不會自己好的 pair
 * 假稱系統正在算（唯讀 viewer / 持續失敗的殘留誤導修正）。
 *
 * ## Scope key
 *
 * `${tripId}|${dayNum ?? 'all'}`。all-scope in-flight 涵蓋該 trip 所有 day
 * scope（auto 判斷時一併檢查），避免 day 級 auto 跟全 trip explicit 重複燒
 * Google quota。auto 因 in-flight 被跳過時同樣記 signature — 該 in-flight
 * 請求就是本次缺口的嘗試（perf review：防 refetch race 的一次性 duplicate）。
 */
import { typedApiRaw } from './api/typed';
import { EVENT } from './events';
import { rateLimitMessage } from './errors';
import { mapsUnavailableMessage } from './mapsUnavailable';

export interface RecomputeTravelResult {
  pairsComputed?: number;
  pairsSkippedTransit?: number;
  pairsSkippedMissingCoords?: number;
  errorsDetail?: Array<{ entryId: number; message: string }>;
}

const inflight = new Map<string, Promise<RecomputeTravelResult>>();
/** auto 已嘗試的 gap signature（scopeKey → signature）。 */
const autoAttemptedSig = new Map<string, string>();
/** auto 收過 403 的 trip（唯讀 viewer）— 後續 auto 全 skip，不再浪費請求。 */
const autoNoWriteTrips = new Set<string>();
/** auto 終端失敗（非 403）的 scopeKey — status 回報 'failed'，chip 顯「待更新」不假稱計算中。 */
const autoFailedScopes = new Set<string>();

const MAX_RECOMPUTE_PAGES = 20;

function scopeKey(tripId: string, dayNum: number | null): string {
  return `${tripId}|${dayNum ?? 'all'}`;
}

/**
 * day scope normalize — 唯一 choke point。route param（string）與 state
 * （number）都收；無效/缺/非正整數 → null = 全 trip scope（後端 day 驗證
 * 要求 ≥1，送 ?day=0 只會 400）。
 */
function normalizeDayNum(dayNum: number | string | null | undefined): number | null {
  if (dayNum == null || dayNum === '') return null;
  const n = Number(dayNum);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

// shortcut: 全域只記最近一次失敗是否為 429（不分 trip）；失敗提示是緊接失敗後同步讀取，夠用。
let lastRateLimit: { retryAfter?: number } | null = null;
let lastMapsUnavailable: string | null = null;

/** 車程重算失敗提示：最近一次是 429 就顯示要等多久，否則用呼叫端原本的文案。 */
export function recomputeFailedMessage(defaultMessage: string): string {
  if (lastMapsUnavailable) return `${lastMapsUnavailable}（車程時間尚未更新）`;
  return lastRateLimit ? `${rateLimitMessage(lastRateLimit.retryAfter)}（車程時間尚未更新）` : defaultMessage;
}

/** @internal 測試用 — 清空 module state。 */
export function __resetTravelRecomputeState(): void {
  inflight.clear();
  autoAttemptedSig.clear();
  autoNoWriteTrips.clear();
  autoFailedScopes.clear();
  lastRateLimit = null;
  lastMapsUnavailable = null;
}

export type AutoRecomputeStatus = 'active' | 'blocked' | 'failed';

/**
 * 查某 scope 的 auto 重算狀態，給 TravelPill 選文案（只在 stale pair 才問）：
 *   - 'blocked'：唯讀 viewer（收過 403）— auto 全停，不會自動補算
 *   - 'failed' ：持續 API 失敗（非 403）— 本 scope 終端失敗、同 signature 不重試
 *   - 'active' ：進行中 / 尚未嘗試 / 會嘗試 → 樂觀顯「重新計算中」
 * blocked/failed 都代表「不會自己好」→ chip 改顯「待更新」而非假稱「重新計算中」。
 */
export function getAutoRecomputeStatus(
  tripId: string,
  dayNum?: number | string | null,
): AutoRecomputeStatus {
  if (autoNoWriteTrips.has(tripId)) return 'blocked';
  if (autoFailedScopes.has(scopeKey(tripId, normalizeDayNum(dayNum)))) return 'failed';
  return 'active';
}

/**
 * 觸發 recompute-travel。回傳 backend 統計；auto 模式被 guard 擋下時回 null。
 * explicit 模式失敗會 reject（caller 自行 toast）；auto 模式失敗不 reject
 * （回 null）。
 */
export function requestTravelRecompute(
  tripId: string,
  dayNum?: number | string | null,
  opts?: { auto?: boolean; signature?: string },
): Promise<RecomputeTravelResult | null> {
  const day = normalizeDayNum(dayNum);
  const key = scopeKey(tripId, day);
  const auto = opts?.auto === true;

  if (auto) {
    const signature = opts?.signature ?? '';
    if (autoNoWriteTrips.has(tripId)) return Promise.resolve(null);
    if (autoAttemptedSig.get(key) === signature) return Promise.resolve(null);
    // in-flight（同 key 或 all-scope）即本缺口的嘗試 — 記 signature 後跳過
    if (inflight.has(key) || inflight.has(scopeKey(tripId, null))) {
      autoAttemptedSig.set(key, signature);
      // 本 auto 讓給 in-flight 的那發（可能是 explicit reorder recompute）。若那發
      // 失敗，本缺口沒補到、signature 已記→不會自己重試 → 標本 day-scope failed
      // + 通知，chip 才會由「重新計算中」轉「待更新」（否則永遠停在計算中；codex P1）。
      const pending = inflight.get(key) ?? inflight.get(scopeKey(tripId, null));
      pending?.then(undefined, () => {
        autoFailedScopes.add(key);
        window.dispatchEvent(new CustomEvent(EVENT.segmentRecomputeFailed, { detail: { tripId } }));
      });
      return Promise.resolve(null);
    }
    autoAttemptedSig.set(key, signature);
  }

  const existing = inflight.get(key);
  if (existing) return existing;

  // 新的一發要打了 → 樂觀清掉舊 failed：re-armed 重試（含 explicit 成功）期間 chip
  // 顯「重新計算中」而非停在「待更新」（codex P2 / adversarial #1）。真的又失敗會在
  // error handler 重新標 failed。
  autoFailedScopes.delete(key);

  const p = (async (): Promise<RecomputeTravelResult> => {
    const total: Required<RecomputeTravelResult> = {
      pairsComputed: 0,
      pairsSkippedTransit: 0,
      pairsSkippedMissingCoords: 0,
      errorsDetail: [],
    };
    const seenFrom = new Set<string>();
    let from: string | undefined;
    let pages = 0;
    do {
      const query = { ...(day != null ? { day: String(day) } : {}), ...(from ? { from } : {}) };
      const res = await typedApiRaw.post('/api/trips/{id}/recompute-travel', {
        path: { id: tripId },
        ...(Object.keys(query).length ? { query } : {}),
      });
      if (!res.ok) {
        const seconds = Number(res.headers.get('Retry-After'));
        lastRateLimit = res.status === 429 ? { retryAfter: Number.isInteger(seconds) && seconds > 0 ? seconds : undefined } : null;
        lastMapsUnavailable = mapsUnavailableMessage(res.error);
        if (pages > 0) window.dispatchEvent(new CustomEvent(EVENT.segmentUpdated, { detail: { tripId } }));
        throw Object.assign(new Error(`recompute-travel ${res.status}`), { status: res.status });
      }
      pages++;
      const data = (res.data && typeof res.data === 'object' ? res.data : {}) as RecomputeTravelResult & { nextFrom?: string };
      total.pairsComputed += data.pairsComputed ?? 0;
      total.pairsSkippedTransit += data.pairsSkippedTransit ?? 0;
      total.pairsSkippedMissingCoords += data.pairsSkippedMissingCoords ?? 0;
      total.errorsDetail.push(...(data.errorsDetail ?? []));
      from = data.nextFrom;
      if (from && (seenFrom.has(from) || pages >= MAX_RECOMPUTE_PAGES)) {
        lastRateLimit = null;
        lastMapsUnavailable = null;
        window.dispatchEvent(new CustomEvent(EVENT.segmentUpdated, { detail: { tripId } }));
        throw new Error(`recompute-travel stopped at ${from}`);
      }
      if (from) seenFrom.add(from);
    } while (from);
    lastRateLimit = null;
    lastMapsUnavailable = null;
    window.dispatchEvent(new CustomEvent(EVENT.segmentUpdated, { detail: { tripId } }));
    return total;
  })();

  inflight.set(key, p);
  const cleanup = () => { inflight.delete(key); };

  if (auto) {
    // auto 失敗靜默（唯讀 403 / MAPS_LOCKED / 網路錯都不該吵 user）
    return p.then(
      (data) => { cleanup(); return data; }, // failed 已在 request 開始時清（見上）
      (err) => {
        cleanup();
        const status = (err as { status?: number } | null)?.status;
        if (status === 403) {
          autoNoWriteTrips.add(tripId); // 唯讀 viewer → 該 trip auto 全停
        } else {
          autoFailedScopes.add(key); // 持續 API 錯 → 本 scope 標 failed（不再重試同 signature）
        }
        // 終端失敗通知：TimelineRail re-render 讓 TravelPill 由「重新計算中」改「待更新」。
        window.dispatchEvent(new CustomEvent(EVENT.segmentRecomputeFailed, { detail: { tripId } }));
        // 監控可見性：auto 靜默但至少留 console 痕跡（signature 防重保證
        // 同 gap 只 log 一次，不會 spam）。systemic 壞掉（key rotation、
        // routes regression）才有跡可循。
        console.warn('[travelRecompute] auto recompute failed:', (err as Error)?.message ?? err);
        return null;
      },
    );
  }
  return p.finally(cleanup);
}
