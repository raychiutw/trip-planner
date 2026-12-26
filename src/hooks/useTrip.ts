import { useState, useRef, useCallback, useEffect } from 'react';
import { typedApi, unwrap } from '../lib/api/typed';
import { mapRow } from '../lib/mapRow';
import { ApiError } from '../lib/errors';
import { showErrorToast } from '../components/shared/Toast';
import type { Trip, Day, DaySummary } from '../types/trip';
import type { QueuedOp } from '../lib/offline/queueStore';
import { getReadCache, onOfflineConflict, onOfflineSynced } from '../lib/offline';
import { dayKey, daysKey, tripMetaKey } from '../lib/offline/tripOfflineOps';
import { isNetworkFailure } from '../lib/offline/readCache';


/* ===== API response normaliser ===== */

/**
 * The API now returns camelCase fields (dayNum, dayOfWeek, updatedAt).
 * Normalise to the Day interface before storing.
 */
function mapDayResponse(raw: Record<string, unknown>): Day {
  return {
    id: raw.id as number,
    dayNum: raw.dayNum as number,
    date: (raw.date as string | null | undefined) ?? null,
    dayOfWeek: (raw.dayOfWeek as string | null | undefined) ?? null,
    label: (raw.label as string | null | undefined) ?? null,
    updatedAt: raw.updatedAt as string | undefined,
    timeline: (raw.timeline as Day['timeline']) ?? [],
  };
}

/* ===== Doc Types ===== */

/* ===== Hook Return Type ===== */

export interface UseTripReturn {
  trip: Trip | null;
  days: DaySummary[];
  currentDay: Day | null;
  currentDayNum: number;
  switchDay: (dayNum: number) => void;
  refetchCurrentDay: () => void;
  /** Refetch a specific day (bypass cache). Used by listener when add/edit
   *  happens to a non-current day — timeline 顯示所有 day, 該 day section
   *  仍需 invalidate cache + re-fetch 才會 surface 新 entry。 */
  refetchDay: (dayNum: number) => void;
  allDays: Record<number, Day>;
  loading: boolean;
  error: string | null;
}

/* ===== Hook ===== */

export function useTrip(tripId: string | null): UseTripReturn {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [days, setDays] = useState<DaySummary[]>([]);
  const [currentDay, setCurrentDay] = useState<Day | null>(null);
  const [currentDayNum, setCurrentDayNum] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [allDays, setAllDays] = useState<Record<number, Day>>({});
  // Single ref mirrors allDays for sync cache lookups (avoids stale closures)
  const allDaysRef = useRef(allDays);
  allDaysRef.current = allDays;
  // 每次切換都有獨立 scope，連 A → B → A 也不能接受第一輪 A 的舊回應。
  const scopeRef = useRef({ tripId, reads: new Map<number, number>() });
  if (scopeRef.current.tripId !== tripId) scopeRef.current = { tripId, reads: new Map() };
  const scope = scopeRef.current;

  /* --- Fetch a single day --- */
  const fetchDay = useCallback(
    async (dayNum: number, { reload = false } = {}): Promise<Day | null> => {
      if (!tripId || scopeRef.current !== scope || !Number.isInteger(dayNum) || dayNum < 1) return null;
      const cached = allDaysRef.current[dayNum];
      if (cached && !reload) return cached;
      const read = (scope.reads.get(dayNum) ?? 0) + 1;
      scope.reads.set(dayNum, read);
      const isCurrent = () => scopeRef.current === scope && scope.reads.get(dayNum) === read;

      try {
        const cache = getReadCache();
        const raw = await cache
          .read(dayKey(tripId, dayNum), async ({ update }) => {
            const fresh = unwrap(await typedApi.get('/api/trips/{id}/days/{num}', { path: { id: tripId, num: String(dayNum) } })) as unknown as Record<string, unknown>;
            await update(daysKey(tripId, true), (all) => (Array.isArray(all) ? all.map((d: Record<string, unknown>) => (d.dayNum === dayNum ? fresh : d)) : all));
            return fresh;
          })
          .catch(async (err: unknown) => {
            if (!isNetworkFailure(err)) throw err;
            const all = await cache.peek<Record<string, unknown>[]>(daysKey(tripId, true));
            const fromAll = Array.isArray(all) ? all.find((d) => d.dayNum === dayNum) : undefined;
            if (!fromAll) throw err;
            return fromAll;
          });
        if (!isCurrent()) return null;
        const day = mapDayResponse(raw);
        // v2.33.39 round 4: 之前直接 allDaysRef.current[dayNum] = day mutate ref
        // 而 caller 讀的 React state 沒同步 → switchDay 後手動補 setAllDays，
        // 但其它 caller (allDays return value) 看不到 cache。改用 setAllDays
        // 作 single writer，ref mirror 由 useEffect 同步（既有 line 76-77 pattern）。
        setAllDays((prev) => (prev[dayNum] === day ? prev : { ...prev, [dayNum]: day }));
        return day;
      } catch (err) {
        if (!isCurrent()) return null;
        if (err instanceof ApiError) {
          showErrorToast(err.message, err.severity);
        }
        return null;
      }
    },
    [tripId, scope],
  );

  /* --- Switch to a specific day --- */
  const switchDay = useCallback(
    (dayNum: number) => {
      setCurrentDayNum(dayNum);
      const cached = allDaysRef.current[dayNum];
      if (cached) {
        setCurrentDay(cached);
        return;
      }
      fetchDay(dayNum).then((day) => {
        if (day) {
          setCurrentDay(day);
        }
      });
    },
    [fetchDay],
  );

  /* --- Initial load: trip meta + days list --- */
  useEffect(() => {
    if (!tripId) {
      setLoading(false);
      return;
    }

    setTrip(null);
    setDays([]);
    setCurrentDay(null);
    setCurrentDayNum(0);
    setError(null);
    setLoading(true);
    allDaysRef.current = {};
    setAllDays({});

    const controller = new AbortController();
    let cancelled = false;
    const id = tripId; // 上面已排除空值；closure 內 TS 不保留 narrowing

    async function load() {
      try {
        // Fetch meta + all days (batch endpoint) in parallel — 2 calls total, not N+1
        const cache = getReadCache();
        const [rawMeta, rawDays] = await Promise.all([
          cache.read(tripMetaKey(id), async () => unwrap(await typedApi.get('/api/trips/{id}', { path: { id }, signal: controller.signal })) as unknown as Record<string, unknown>),
          cache.read(daysKey(id, true), async () => unwrap(await typedApi.get('/api/trips/{id}/days', { path: { id }, query: { all: '1' }, signal: controller.signal })) as unknown as Record<string, unknown>[]),
        ]);

        if (cancelled) return;

        const meta = mapRow(rawMeta) as unknown as Trip;
        setTrip(meta);

        // Parse all days once, derive summaries and full day cache from same response
        const allDaysData = rawDays.map(mapDayResponse).sort((a, b) => a.dayNum - b.dayNum);
        const summaries: DaySummary[] = allDaysData.map(d => ({
          id: d.id,
          dayNum: d.dayNum,
          date: d.date,
          dayOfWeek: d.dayOfWeek,
          label: d.label,
        }));
        setDays(summaries);

        const byNum: Record<number, Day> = {};
        for (const d of allDaysData) byNum[d.dayNum] = d;
        allDaysRef.current = byNum;
        setAllDays(byNum);

        // Set first day as current
        const first = allDaysData[0];
        if (first) {
          setCurrentDayNum(first.dayNum);
          setCurrentDay(first);
        }


        if (!cancelled) setLoading(false);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof ApiError ? err.message : (err instanceof Error ? err.message : '載入行程失敗');
          setError(msg);
          if (err instanceof ApiError) showErrorToast(msg, err.severity);
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      controller.abort();
      cancelled = true;
    };
  }, [tripId]);

  /* --- Refetch a specific day (bypass cache) ---
   * Handles both「current day」 case (dayNum === currentDayNum 同步 setCurrentDay)
   * 跟「某天 add 但不是當前 strip 選中那天」 case (timeline 仍顯示所有 day,
   * 需 update allDays[dayNum] 該 DaySection 才會 re-render)。 */
  const refetchDay = useCallback((dayNum: number) => {
    if (!Number.isInteger(dayNum) || dayNum < 1) return;
    fetchDay(dayNum, { reload: true }).then((day) => {
      if (day) {
        setAllDays((prev) => ({ ...prev, [dayNum]: day }));
        if (dayNum === currentDayNum) setCurrentDay(day);
      }
    });
  }, [currentDayNum, fetchDay]);

  useEffect(() => {
    if (!tripId) return;
    const reload = (op: QueuedOp) => {
      if (op.args?.tripId !== tripId || !op.type.startsWith('entry.')) return;
      const dayNum = Number(op.args.dayNum);
      if (Number.isInteger(dayNum)) refetchDay(dayNum);
    };
    const stops = [onOfflineSynced(reload), onOfflineConflict(reload)];
    return () => stops.forEach((stop) => stop());
  }, [tripId, refetchDay]);

  /* --- Refetch the current day (legacy alias for refetchDay(currentDayNum)) --- */
  const refetchCurrentDay = useCallback(() => {
    if (!currentDayNum) return;
    refetchDay(currentDayNum);
  }, [currentDayNum, refetchDay]);

  return { trip, days, currentDay, currentDayNum, switchDay, refetchCurrentDay, refetchDay, allDays, loading, error };
}
