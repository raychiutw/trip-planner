/**
 * useMyTrips / useTripSelection — 聊天與側欄共用可存取行程清單及 active trip。
 *
 * rev2：桌機左欄 sidebar 由 primary-nav 改為「我的行程」清單（primary nav
 * 移到底部浮動玻璃膠囊）。清單資料走 `GET /api/my-trips`
 * （`FROM trip_permissions WHERE p.user_id = ?`，純看權限、不看 published）。
 *
 * 2026-07-21 之前打的是 `all=1` 版的公開清單端點 —— 但那個參數需要
 * `ops:trips:read` service-token scope，一般使用者拿不到，於是**靜默降級**成
 * 只回 published 行程，等於用「全站公開行程」冒充「我的行程」。過去看起來能用
 * 純粹因為前端建立行程時寫死 published=1；v2.57.0 移除該預設、v2.57.1 把既有
 * 行程改為不公開後，側邊欄就空了（owner 2026-07-21 回報「尚無行程」）。
 *
 * 以使用者 ID 隔離快取，合併同時讀取；建立／更新通知重讀清單，較舊結果不覆蓋
 * 較新結果。讀取失敗保留已知資料，不能當成已確認的空清單。
 */
import { useEffect, useSyncExternalStore } from 'react';
import { typedApi, unwrap } from '../lib/api/typed';
import { EVENT } from '../lib/events';
import { useActiveTrip } from '../contexts/ActiveTripContext';
import { REQUEST_TIMEOUT_MS } from '../lib/requestTimeout';

export interface MyTrip {
  tripId: string;
  name: string;
  title?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  totalDays?: number;
  dayCount?: number;
  countries?: string | null;
  owner?: string;
  ownerUserId?: string | null;
  /** 目前使用者在這個行程的角色（/api/my-trips 帶；viewer 不能改 entries，只有 owner 能刪行程）。 */
  role?: 'owner' | 'member' | 'viewer';
  ownerDisplayName?: string | null;
  memberCount?: number;
  archivedAt?: string | null;
  updatedAt?: string;
}

export type MyTripsState = { trips: MyTrip[] | undefined; status: 'loading' | 'ready' | 'error' };
const PENDING: MyTripsState = { trips: undefined, status: 'loading' };
let ownerId: string | null = null;
let state: MyTripsState = PENDING;
let inflight: Promise<void> | null = null;
let requestId = 0;
// 失敗後「掛載時自動重試」一次就好：頁面若在 loading 時卸載用到清單的子樹（GlobalMapPage），
// 失敗 → 重新掛載 → 重試 → loading 卸載 → 失敗… 會變成無限請求迴圈（master 就有；#1691 讓重新掛載不必再打 userinfo，空轉更快）。
// 成功、手動重試、清單更新事件、換使用者都會重置。
let mountRetryUsed = false;
let eventsAttached = false;
const listeners = new Set<() => void>();

function notify() { for (const listener of listeners) listener(); }

/** 手動重試（錯誤態的「重試」按鈕用）。 */
export function refreshMyTrips() { mountRetryUsed = false; if (!inflight) refresh(); }

function refresh() {
  if (!ownerId) return;
  const owner = ownerId;
  const request = ++requestId;
  state = { ...state, status: 'loading' };
  notify();
  inflight = typedApi.get('/api/my-trips', { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    .then((res) => {
      const data: unknown = unwrap(res);
      if (request !== requestId || owner !== ownerId) return;
      if (!Array.isArray(data)) throw new Error('Invalid trip list');
      state = { trips: data, status: 'ready' };
      mountRetryUsed = false;
      notify();
    })
    .catch(() => {
      if (request !== requestId || owner !== ownerId) return;
      state = { ...state, status: 'error' };
      notify();
    })
    .finally(() => { if (request === requestId) inflight = null; });
}

function onTripsUpdated() {
  mountRetryUsed = false;
  if (listeners.size > 0) {
    refresh();
  } else {
    requestId++;
    inflight = null;
    state = PENDING;
  }
}

function ensureEvents() {
  if (eventsAttached) return;
  window.addEventListener(EVENT.tripCreated, onTripsUpdated);
  window.addEventListener(EVENT.tripUpdated, onTripsUpdated);
  eventsAttached = true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Test-only：清 module cache（避免測試互相污染）。 */
export function __clearMyTripsCache(): void {
  mountRetryUsed = false;
  ownerId = null;
  state = PENDING;
  inflight = null;
  requestId++;
  notify();
}

/** 只有擁有者能刪行程、變更歸檔（旅伴不行）；選單項、右鍵與 Delete 鍵都走這一份判斷。 */
export function isTripOwner(trip: MyTrip | undefined, userId: string | null | undefined): boolean {
  return !!trip && (trip.role === 'owner' || (!!userId && trip.ownerUserId === userId));
}

/**
 * 能不能改這個行程的 entries —— 規則同後端 `role != 'viewer'`（旅伴可、viewer 不可）。
 * `/api/my-trips` 沒帶 role 時退回 `ownerUserId === 目前使用者`。TripPage 與各選單共用這一份。
 */
export function canEditTrip(trip: MyTrip | undefined, userId: string | null | undefined): boolean {
  if (!trip) return false;
  if (trip.role) return trip.role !== 'viewer';
  return !!userId && trip.ownerUserId === userId;
}

/**
 * @param userId auth gate and cache scope; 未登入不抓。
 * @returns `trips === undefined` = 尚未成功讀取；`[]` = 成功確認無行程。
 */
export function useMyTrips(userId: string | null | undefined): MyTripsState {
  const current = useSyncExternalStore(subscribe, () => ownerId === userId ? state : PENDING, () => PENDING);
  useEffect(() => {
    if (!userId) return;
    ensureEvents();
    if (ownerId !== userId) {
      ownerId = userId;
      mountRetryUsed = false;
      state = PENDING;
      inflight = null;
      requestId++;
      notify();
    }
    if (!inflight && ((state.status === 'error' && !mountRetryUsed) || (state.status === 'loading' && state.trips === undefined))) {
      if (state.status === 'error') mountRetryUsed = true;
      refresh();
    }
  }, [userId]);

  return current;
}

/** Shared accessible list and active preference. Explicit targets bypass list fallback. */
export function useTripSelection(
  userId: string | null | undefined,
  options: { explicitTripId?: string | null; fallback?: boolean } = {},
) {
  const list = useMyTrips(userId);
  const { activeTripId, setActiveTrip } = useActiveTrip();
  const explicitTripId = options.explicitTripId;
  const fallback = options.fallback ?? true;

  useEffect(() => {
    if (explicitTripId) {
      if (activeTripId !== explicitTripId) setActiveTrip(explicitTripId);
      return;
    }
    if (!fallback || list.status !== 'ready' || !list.trips) return;
    if (activeTripId && list.trips.some((trip) => trip.tripId === activeTripId)) return;
    const first = list.trips[0]?.tripId ?? null;
    if (first !== activeTripId) setActiveTrip(first);
  }, [explicitTripId, fallback, list.status, list.trips, activeTripId, setActiveTrip]);

  return { ...list, activeTripId: explicitTripId || activeTripId, setActiveTrip };
}
