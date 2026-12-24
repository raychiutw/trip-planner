import { useCallback, useEffect, useRef, useState } from 'react';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import { buildTripPoiHealth, type RawHealthDay, type RawPoiHealth, type TripPoiHealth } from '../lib/tripPoiHealth';

export type TripPoiHealthRead =
  | { status: 'loading' | 'error'; data: null }
  | { status: 'ready'; data: TripPoiHealth };

const LOADING: TripPoiHealthRead = { status: 'loading', data: null };

export function useTripPoiHealth(tripId: string | undefined, enabled: boolean): TripPoiHealthRead & { reload: () => void } {
  const [read, setRead] = useState<TripPoiHealthRead>(LOADING);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setRead(LOADING);
    if (!tripId || !enabled) return;
    const path = { id: tripId };
    try {
      const [health, days] = await Promise.all([
        typedApiRaw.get('/api/trips/{id}/health', { path }),
        typedApiRaw.get('/api/trips/{id}/days', { path, query: { all: '1' } }),
      ]);
      const data = buildTripPoiHealth(jsonData(health) as RawPoiHealth, jsonData(days) as unknown as RawHealthDay[]);
      if (request === requestRef.current) setRead({ status: 'ready', data });
    } catch {
      if (request === requestRef.current) setRead({ status: 'error', data: null });
    }
  }, [tripId, enabled]);

  useEffect(() => {
    void load();
    const request = requestRef;
    return () => { request.current++; };
  }, [load]);

  return { ...read, reload: load };
}
