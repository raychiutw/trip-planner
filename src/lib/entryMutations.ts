/**
 * entry 變更（#1260）—— 前端改動 entry 的動詞 module。
 *
 * 以前每個 UI 動作自己走「fetch → 檢查 ok → dispatchEvent → requestTravelRecompute → toast」，
 * 6 檔 14 處各抄一份且每份不同（2026-07-06 車程重算缺口就是某個 caller 漏一步）。
 * 現在儀式只寫在這裡：呼叫 endpoint、把 4xx/5xx 與網路例外轉成 Result（不 throw）、
 * 成功後 emit `entryUpdated` 並以正確 day scope 觸發車程重算（跨天兩個 day 各一次）；
 * 失敗時 emit `entryUpdated` 讓畫面 resync（既有 LWW 行為），不重算。
 *
 * 不 toast、不 navigate —— 那是 UI 的決定，caller 拿 Result 自己做。
 * 車程重算 helper 本身（single-flight / gap-signature / 403 停用）不在此，只是被呼叫。
 */
import type { paths } from '../api/schema';
import { typedApiRaw } from './api/typed';
import type { CrossDayMoveUpdate } from './crossDayMove';
import { requestTravelRecompute } from './travelRecompute';
import { EVENT } from './events';
import { resolveTempId, sendOrQueue } from './offline/sendOrQueue';
import { newTempId, offlineEntryFields, optimisticEntry } from './offline/tripOfflineOps';
import type { NewQueuedOp } from './offline/queueStore';

export type MutationResult<T = unknown> =
  | { ok: true; data: T; queued?: true; /** 車程重算是否成功；caller 可據此顯示 info toast。 */ recompute: Promise<boolean>; /** 只重試失敗的車程 scope，不重送 entry 寫入。 */ retryRecompute: () => Promise<boolean> }
  | { ok: false; status: number; message: string; /** 後端 error.code（STALE_ENTRY / DUPLICATE_POI…），caller 據此分流。 */ code?: string; /** 解析後的 error body（例：409 conflictWith）。 */ payload?: unknown };

type DayNum = number | string | null | undefined;

/** typedApiRaw 結果的共同形狀（各端點的契約聯集都可指派進來）。 */
type RawResult = { ok: boolean; status: number; data?: unknown; error?: unknown };

/** 契約中 POST /days/:num/entries 的 JSON body 型別（source、poi_type 是列舉，打錯字編譯期就擋）。 */
export type CreateEntryBody = NonNullable<NonNullable<paths['/api/trips/{id}/days/{num}/entries']['post']['requestBody']>['content']['application/json']>;

type BatchUpdate = NonNullable<paths['/api/trips/{id}/entries/batch']['patch']['requestBody']>['content']['application/json']['updates'][number];

function emit(detail: { tripId: string; entryId?: number | string; dayNum?: DayNum }): void {
  const d: Record<string, unknown> = { tripId: detail.tripId };
  if (detail.entryId != null) d.entryId = detail.entryId;
  if (detail.dayNum != null) d.dayNum = detail.dayNum;
  window.dispatchEvent(new CustomEvent(EVENT.entryUpdated, { detail: d }));
}

function recompute(tripId: string, dayNums: DayNum[]): { initial: Promise<boolean>; retry: () => Promise<boolean> } {
  let pending = dayNums;
  const retry = async () => {
    const scopes = pending;
    const results = await Promise.allSettled(scopes.map((d) => requestTravelRecompute(tripId, d)));
    pending = scopes.filter((_, i) => {
      const result = results[i];
      return result?.status === 'rejected' || (result?.status === 'fulfilled' && !!result.value?.errorsDetail?.length);
    });
    return pending.length === 0;
  };
  return { initial: retry(), retry };
}

function announce(after: { tripId: string; dayNums: DayNum[]; quiet?: boolean }, entryId?: number | string): void {
  if (after.quiet) return;
  for (const dayNum of after.dayNums.length ? after.dayNums : [undefined]) emit({ tripId: after.tripId, entryId, dayNum });
}

const NO_RECOMPUTE = Promise.resolve(true);

async function call<T>(
  send: () => Promise<RawResult>,
  after: { tripId: string; entryId?: number | string; dayNums: DayNum[]; recompute: boolean; quiet?: boolean; entryIdFrom?: (data: T) => number | string | undefined },
): Promise<MutationResult<T>> {
  let res: RawResult;
  try {
    res = await send();
  } catch (err) {
    return { ok: false, status: 0, message: err instanceof Error ? err.message : String(err) };
  }
  if (!res.ok) {
    // error 是已解析的 body：JSON → 物件；非 JSON → 原文字串；無內容 → undefined
    const error = res.error;
    let code: string | undefined;
    let payload: unknown;
    let message = error === undefined ? '' : (typeof error === 'string' ? error : JSON.stringify(error)).slice(0, 200);
    if (error !== null && typeof error === 'object') {
      payload = error;
      const e = (error as { error?: { code?: string; message?: string; detail?: string } | string }).error;
      if (e && typeof e === 'object') {
        code = e.code;
        message = e.message ?? e.detail ?? message;
      } else if (typeof e === 'string') {
        code = e;
      }
    }
    // 失敗也 emit：LWW（未帶 version）不會 STALE 409，畫面 refetch resync。
    announce(after, after.entryId);
    return { ok: false, status: res.status, message, code, payload };
  }
  // 2xx 但 body 不是 JSON（空 body、閘道純文字）也算成功：data 不是物件就當 undefined
  const data = (res.data !== null && typeof res.data === 'object' ? res.data : undefined) as T;
  const entryId = after.entryId ?? after.entryIdFrom?.(data);
  const rc = after.recompute ? recompute(after.tripId, after.dayNums) : { initial: NO_RECOMPUTE, retry: () => NO_RECOMPUTE };
  // 先觸發 recompute 再 emit：listener 的 refetch 才看得到 in-flight 狀態。
  announce(after, entryId);
  return { ok: true, data, recompute: rc.initial, retryRecompute: rc.retry };
}

const id = (v: number | string) => String(v);

export interface OfflineOption {
  queueWhenOffline?: boolean;
}

type CallAfter<T> = Parameters<typeof call<T>>[1];

async function callOrQueue<T>(op: NewQueuedOp, send: () => Promise<RawResult>, after: CallAfter<T>, optimistic: T): Promise<MutationResult<T>> {
  let sent: Awaited<ReturnType<typeof sendOrQueue<RawResult>>>;
  try {
    sent = await sendOrQueue(op, send);
  } catch (err) {
    return call<T>(() => Promise.reject(err), after);
  }
  if (!sent.queued) {
    const raw = sent.result;
    return call<T>(() => Promise.resolve(raw), after);
  }
  const entryId = after.entryId ?? after.entryIdFrom?.(optimistic);
  announce(after, entryId);
  return { ok: true, data: optimistic, queued: true, recompute: NO_RECOMPUTE, retryRecompute: () => NO_RECOMPUTE };
}

const tripPath = (tripId: string) => `/api/trips/${encodeURIComponent(tripId)}`;

type Added = { id?: number };

function postEntry(tripId: string, dayNum: DayNum, body: CreateEntryBody, batch: boolean, queueWhenOffline = false): Promise<MutationResult<Added>> {
  const send = () => typedApiRaw.post('/api/trips/{id}/days/{num}/entries', { path: { id: tripId, num: String(dayNum) }, body });
  const after: CallAfter<Added> = { tripId, dayNums: [dayNum], recompute: !batch, quiet: batch, entryIdFrom: (d) => d?.id };
  if (!queueWhenOffline) return call(send, after);
  const tempId = newTempId();
  const entry = optimisticEntry(tempId, body as Record<string, unknown>);
  return callOrQueue({ type: 'entry.add', method: 'POST', path: `${tripPath(tripId)}/days/${dayNum}/entries`, body, tempId, args: { tripId, dayNum, entry } },
    send, after, { id: tempId });
}

/** POST /trips/:id/days/:n/entries —— 新增 entry（搜尋結果、自訂地點）。 */
export function createEntry(tripId: string, dayNum: DayNum, body: CreateEntryBody, opts: OfflineOption = {}): Promise<MutationResult<Added>> {
  return postEntry(tripId, dayNum, body, false, opts.queueWhenOffline);
}

export async function createEntries(
  tripId: string,
  dayNum: DayNum,
  bodies: ReadonlyArray<() => CreateEntryBody | Promise<CreateEntryBody>>,
  onAdded: (index: number) => void,
): Promise<{ failure: Extract<MutationResult, { ok: false }> | null; recompute: Promise<boolean> }> {
  let failure: Extract<MutationResult, { ok: false }> | null = null;
  let sent = false;
  for (const [index, body] of bodies.entries()) {
    const result = await postEntry(tripId, dayNum, await body(), true, true);
    if (!result.ok) { failure = result; break; }
    sent ||= !result.queued;
    onAdded(index);
  }
  const recomputed = sent ? recompute(tripId, [dayNum]).initial : NO_RECOMPUTE;
  emit({ tripId, dayNum });
  return { failure, recompute: recomputed };
}

/** PATCH /trips/:id/entries/:eid/master —— 備選升正選。 */
export function setMaster(tripId: string, entryId: number | string, dayNum: DayNum, poiId: number, entryPoisVersion?: string | null): Promise<MutationResult> {
  return call(() => typedApiRaw.patch('/api/trips/{id}/entries/{eid}/master', {
    path: { id: tripId, eid: id(entryId) },
    body: { poiId, ...(entryPoisVersion != null && entryPoisVersion !== '' ? { entryPoisVersion } : {}) },
  }), { tripId, entryId, dayNums: [dayNum], recompute: true });
}

/** DELETE /trips/:id/entries/:eid —— 刪除後新相鄰 pair 缺 segment，必重算。 */
export function deleteEntry(tripId: string, entryId: number | string, dayNum: DayNum): Promise<MutationResult> {
  return call(() => typedApiRaw.delete('/api/trips/{id}/entries/{eid}', { path: { id: tripId, eid: id(entryId) } }),
    { tripId, entryId, dayNums: [dayNum], recompute: true });
}

/** PATCH /trips/:id/entries/:eid —— 時間／描述等 entry 欄位（同日）。 */
export function updateEntry<T = Record<string, unknown>>(tripId: string, entryId: number | string, dayNum: DayNum, body: Record<string, unknown>, opts: OfflineOption = {}): Promise<MutationResult<T>> {
  const fields = opts.queueWhenOffline ? offlineEntryFields(body) : null;
  const eid = fields && typeof entryId === 'number' ? resolveTempId(entryId) : entryId;
  const send = () => typedApiRaw.patch('/api/trips/{id}/entries/{eid}', { path: { id: tripId, eid: id(eid) }, body });
  const after: CallAfter<T> = { tripId, entryId: eid, dayNums: [dayNum], recompute: true };
  if (!fields) return call<T>(send, after);
  return callOrQueue<T>({ type: 'entry.update', method: 'PATCH', path: `${tripPath(tripId)}/entries/${eid}`, body, args: { tripId, dayNum, entryId: eid, fields } },
    send, after, {} as T);
}

type TimeRange = { start: string; end: string };
type Slot = { before: readonly number[]; after: readonly number[] };
const sendBatch = (tripId: string, updates: BatchUpdate[]) => () => typedApiRaw.patch('/api/trips/{id}/entries/batch', { path: { id: tripId }, body: { updates } });
const inOrder = ({ before, after }: Slot, moved: Omit<BatchUpdate, 'sort_order'>): BatchUpdate[] =>
  [...before.map((entryId) => ({ id: entryId })), moved, ...after.map((entryId) => ({ id: entryId }))].map((u, i) => ({ ...u, sort_order: i }));

/** PATCH /trips/:id/entries/batch —— 跨天搬移並排進目標日的位置：來源日與目標日都要重算。 */
export function moveEntry(tripId: string, entryId: number, to: Slot & { fromDayNum: DayNum; toDayNum: DayNum; toDayId: number; time?: TimeRange }): Promise<MutationResult> {
  const moved = { id: entryId, day_id: to.toDayId, ...(to.time ? { start_time: to.time.start, end_time: to.time.end } : {}) };
  return call(sendBatch(tripId, inOrder(to, moved)),
    { tripId, entryId, dayNums: to.fromDayNum === to.toDayNum ? [to.toDayNum] : [to.toDayNum, to.fromDayNum], recompute: true });
}

/** PATCH /trips/:id/entries/batch —— 拖拉重排整日。 */
export function reorderEntries(tripId: string, dayNum: DayNum, orderedIds: number[]): Promise<MutationResult> {
  const updates = orderedIds.map((entryId, idx) => ({ id: entryId, sort_order: idx }));
  return call(() => typedApiRaw.patch('/api/trips/{id}/entries/batch', { path: { id: tripId }, body: { updates } }),
    { tripId, dayNums: [dayNum], recompute: true });
}

/** PATCH /trips/:id/entries/:eid/pois/:poiId —— per-POI 備註／分類／訂位；不影響車程。 */
export function updateEntryPoi<T = Record<string, unknown>>(tripId: string, entryId: number | string, dayNum: DayNum, poiId: number, body: Record<string, unknown>): Promise<MutationResult<T>> {
  return call<T>(() => typedApiRaw.patch('/api/trips/{id}/entries/{eid}/pois/{poiId}', { path: { id: tripId, eid: id(entryId), poiId: String(poiId) }, body }),
    { tripId, entryId, dayNums: [dayNum], recompute: false });
}

/** POST /trips/:id/entries/:eid/alternates —— 加備選（body 可帶 poiId 或搜尋結果 + entryPoisVersion）。不影響車程。 */
export function addAlternate(tripId: string, entryId: number | string, dayNum: DayNum, body: Record<string, unknown>): Promise<MutationResult> {
  return call(() => typedApiRaw.post('/api/trips/{id}/entries/{eid}/alternates', { path: { id: tripId, eid: id(entryId) }, body }),
    { tripId, entryId, dayNums: [dayNum], recompute: false });
}

/** DELETE /trips/:id/entries/:eid/alternates/:poiId —— 移除備選（OCC 用 query entryPoisVersion）。 */
export function removeAlternate(tripId: string, entryId: number | string, dayNum: DayNum, poiId: number, entryPoisVersion?: string | null): Promise<MutationResult> {
  const query = entryPoisVersion != null && entryPoisVersion !== '' ? { entryPoisVersion } : undefined;
  return call(() => typedApiRaw.delete('/api/trips/{id}/entries/{eid}/alternates/{poiId}', { path: { id: tripId, eid: id(entryId), poiId: String(poiId) }, query }),
    { tripId, entryId, dayNums: [dayNum], recompute: false });
}

/** PATCH /trips/:id/entries/:eid/alternates/reorder —— 備選排序。 */
export function reorderAlternates(tripId: string, entryId: number | string, dayNum: DayNum, order: number[], entryPoisVersion?: string | null): Promise<MutationResult> {
  return call(() => typedApiRaw.patch('/api/trips/{id}/entries/{eid}/alternates/reorder', { path: { id: tripId, eid: id(entryId) }, body: { order, entryPoisVersion: entryPoisVersion ?? undefined } }),
    { tripId, entryId, dayNums: [dayNum], recompute: false });
}

/** PUT /trips/:id/entries/:eid/poi-id —— 置換正選為另一個 POI（搜尋結果／收藏／自訂）。 */
export function replaceMasterPoi(tripId: string, entryId: number | string, dayNum: DayNum, body: Record<string, unknown>): Promise<MutationResult> {
  return call(() => typedApiRaw.put('/api/trips/{id}/entries/{eid}/poi-id', { path: { id: tripId, eid: id(entryId) }, body }),
    { tripId, entryId, dayNums: [dayNum], recompute: true });
}

/** POST /trips/:id/entries/:eid/copy —— 複製到目標天，後面還有停留點時再調整順序。只重算目標天一次；`reordered: false` 是已複製但順序沒有更新。 */
export async function copyEntry(tripId: string, entryId: number | string, to: Slot & { targetDayId: number; targetDayNum: DayNum; time?: TimeRange }): Promise<MutationResult<{ id?: number; reordered: boolean }>> {
  const body = { targetDayId: to.targetDayId, ...(to.time ? { time: `${to.time.start} - ${to.time.end}` } : {}) };
  const after = { tripId, dayNums: [to.targetDayNum], recompute: false, quiet: true };
  const copied = await call<{ id?: number } | undefined>(() => typedApiRaw.post('/api/trips/{id}/entries/{eid}/copy', { path: { id: tripId, eid: id(entryId) }, body }), after);
  if (!copied.ok) {
    emit({ tripId, entryId, dayNum: to.targetDayNum });
    return copied;
  }
  const newId = copied.data?.id;
  const reordered = to.after.length === 0
    || (newId != null && (await call(sendBatch(tripId, inOrder(to, { id: newId })), after)).ok);
  const rc = recompute(tripId, [to.targetDayNum]);
  emit({ tripId, entryId: newId ?? entryId, dayNum: to.targetDayNum });
  return { ok: true, data: { id: newId, reordered }, recompute: rc.initial, retryRecompute: rc.retry };
}

/** PATCH /trips/:id/entries/batch 帶 day_id —— 跨天拖拉：來源日與目標日各重算一次。 */
export function moveEntriesBatch(tripId: string, updates: readonly CrossDayMoveUpdate[], days: { fromDayNum: DayNum; toDayNum: DayNum }): Promise<MutationResult> {
  return call(() => typedApiRaw.patch('/api/trips/{id}/entries/batch', { path: { id: tripId }, body: { updates: [...updates] } }),
    { tripId, dayNums: days.fromDayNum == null || days.fromDayNum === days.toDayNum ? [days.toDayNum] : [days.toDayNum, days.fromDayNum], recompute: true });
}

/** POST /poi-favorites/:id/add-to-trip —— 收藏加入行程 fast-path（後端建 entry），同樣要重算該日。startTime／endTime 後端必填。 */
export function addFavoriteToTrip(favoriteId: number | string, tripId: string, dayNum: DayNum, body: { startTime: string; endTime: string }): Promise<MutationResult<{ entryId?: number }>> {
  return call<{ entryId?: number }>(() => typedApiRaw.post('/api/poi-favorites/{id}/add-to-trip', { path: { id: id(favoriteId) }, body: { tripId, dayNum: Number(dayNum), ...body } }),
    { tripId, dayNums: [dayNum], recompute: true, entryIdFrom: (d) => d?.entryId });
}
