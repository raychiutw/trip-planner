import { useCallback, useMemo, useRef, useState } from 'react';
import { jsonData, typedApi, typedApiRaw, unwrap } from '../lib/api/typed';
import type { CreateEntryBody } from '../lib/entryMutations';
import { newClientId } from '../lib/expense/clientId';
import { coordLabel, distanceMeters, isValidCoord, type Coord } from '../lib/locationPicker';
import { mapsUnavailableMessage } from '../lib/mapsUnavailable';
import type { PoiType } from '../lib/poiCategory';

export interface AddressCandidate {
  placeId: string;
  primaryText: string;
  secondaryText: string;
}

interface Draft {
  name: string;
  poiType: PoiType;
  address: string;
  start: string;
  end: string;
  note: string;
  position: Coord | null;
  /** 最後選的地址候選，用來說明圖釘離它多遠。 */
  picked: { name: string; coord: Coord } | null;
}

interface Lookup {
  busy: boolean;
  candidates: AddressCandidate[];
  message: string | null;
}

const EMPTY: Draft = { name: '', poiType: 'attraction', address: '', start: '', end: '', note: '', position: null, picked: null };
const NO_LOOKUP: Lookup = { busy: false, candidates: [], message: null };
export const TIME_ORDER_MESSAGE = '結束時間需晚於開始時間';

function lookupFailure(error: unknown, fallback: string): string {
  const unavailable = mapsUnavailableMessage(error);
  return unavailable ? `${unavailable.replace(/。$/, '')}。仍可直接拖動地圖定位。` : fallback;
}

/** 新增停留點「自訂」的草稿，包含按次計費的地址查詢：只有 search() 會查，候選與取座標共用同一個 session token。 */
export function useCustomStop() {
  const [draft, setDraft] = useState(EMPTY);
  const [lookup, setLookup] = useState(NO_LOOKUP);
  const request = useRef(0);
  const token = useRef<string | null>(null);

  const patch = useCallback((change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change })), []);
  const abandonLookup = useCallback(() => {
    request.current++;
    setLookup(NO_LOOKUP);
  }, []);
  const setAddress = useCallback((address: string) => {
    abandonLookup();
    patch({ address });
  }, [abandonLookup, patch]);
  const clear = useCallback(() => {
    abandonLookup();
    setDraft(EMPTY);
  }, [abandonLookup]);

  const search = async () => {
    if (lookup.busy || lookup.candidates.length > 0) return;
    const q = draft.address.trim();
    if (q.length < 2) {
      setLookup({ ...NO_LOOKUP, message: '地址至少要輸入 2 個字。' });
      return;
    }
    const id = ++request.current;
    token.current ??= newClientId();
    setLookup({ ...NO_LOOKUP, busy: true });
    try {
      const body = unwrap(await typedApi.post('/api/places/autocomplete', { body: { q, sessionToken: token.current } })) as unknown as { predictions?: AddressCandidate[] };
      if (id !== request.current) return;
      const candidates = Array.isArray(body.predictions) ? body.predictions : [];
      setLookup({ busy: false, candidates, message: candidates.length ? null : `找不到「${q}」。換個寫法再查，或直接拖動地圖定位。` });
    } catch (error) {
      if (id !== request.current) return;
      setLookup({ ...NO_LOOKUP, message: lookupFailure(error, '現在查不到地址。請確認網路後再查一次，或直接拖動地圖定位。') });
    }
  };

  const pick = async (candidate: AddressCandidate) => {
    if (lookup.busy) return;
    const id = ++request.current;
    const sessionToken = token.current;
    token.current = null;
    setLookup((current) => ({ ...current, busy: true, message: null }));
    const fail = (error?: unknown) => setLookup((current) => ({
      ...current, busy: false, message: lookupFailure(error, '這個地址沒有可用的位置。請改選其他候選，或直接拖動地圖定位。'),
    }));
    try {
      const res = await typedApiRaw.get('/api/places/resolve', { query: { placeId: candidate.placeId, ...(sessionToken ? { sessionToken } : {}) } });
      if (id !== request.current) return;
      if (!res.ok) { fail(res.error); return; }
      const { lat, lng } = jsonData(res) as unknown as Coord;
      const coord = { lat, lng };
      if (!isValidCoord(coord)) { fail(); return; }
      setLookup(NO_LOOKUP);
      patch({ address: candidate.primaryText, position: coord, picked: { name: candidate.primaryText, coord } });
    } catch (error) {
      if (id === request.current) fail(error);
    }
  };

  const status = useMemo(() => {
    const { name, address, start, end, note, poiType, position, picked } = draft;
    const missing = [!name.trim() && '地點名稱', !position && '位置'].filter(Boolean).join('、');
    const timeError = start && end && end <= start ? TIME_ORDER_MESSAGE : null;
    const problem = [missing && `缺${missing}`, timeError].filter(Boolean).join('；') || null;
    const away = position && picked ? distanceMeters(position, picked.coord) : Infinity;
    return {
      dirty: !!(name || address || start || end || note || position || poiType !== EMPTY.poiType),
      problem,
      timeError,
      positionName: away < 1 ? picked!.name : away <= 300 ? `${picked!.name}附近` : null,
      positionLabel: position && coordLabel(position),
    };
  }, [draft]);

  const toBody = (): CreateEntryBody => ({
    name: draft.name.trim(),
    note: draft.note.trim() || undefined,
    lat: draft.position!.lat,
    lng: draft.position!.lng,
    source: 'custom',
    poi_type: draft.poiType,
    start_time: draft.start || undefined,
    end_time: draft.end || undefined,
  });

  return { ...draft, ...status, lookup, patch, setAddress, search, pick, clear, toBody };
}

export type CustomStop = ReturnType<typeof useCustomStop>;
