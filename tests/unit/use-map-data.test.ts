/**
 * Unit tests for useMapData hook
 *
 * 測試：
 *   1. 空 day → 回傳空陣列
 *   2. 有效 entry lat/lng → 回傳 MapPin
 *   3. 無效 lat/lng (0/null/undefined) → missingCount++
 *   4. 混合有/無座標 → hasData=true + missingCount 正確
 *   5. pin 包含正確的 travelMin, googleRating
 */

import { renderHook } from '@testing-library/react';
import { useMapData } from '../../src/hooks/useMapData';
import type { Day, Entry } from '../../src/types/trip';

/* ===== Helpers ===== */

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 1,
    sortOrder: 1,
    title: 'Test Entry',
    shopping: [],
    ...overrides,
  };
}

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 1,
    dayNum: 1,
    timeline: [],
    ...overrides,
  };
}

/* ===== Tests ===== */

describe('useMapData — 空資料', () => {
  it('1. day=null → 空陣列，missingCount=0，hasData=false', () => {
    const { result } = renderHook(() => useMapData(null));
    expect(result.current.pins).toEqual([]);
    expect(result.current.missingCount).toBe(0);
    expect(result.current.hasData).toBe(false);
  });

  it('2. day=undefined → 空陣列', () => {
    const { result } = renderHook(() => useMapData(undefined));
    expect(result.current.pins).toEqual([]);
    expect(result.current.hasData).toBe(false);
  });

  it('3. day 有 timeline=[] → 空', () => {
    const { result } = renderHook(() => useMapData(makeDay()));
    expect(result.current.pins).toEqual([]);
    expect(result.current.hasData).toBe(false);
  });
});

describe('useMapData — entry pins', () => {
  it('4. entry 有有效 lat/lng → 回傳一個 entry pin', () => {
    const day = makeDay({
      timeline: [
        makeEntry({
          id: 10,
          sortOrder: 1,
          title: '首里城',
          stopPois: [{ poiId: 101, sortOrder: 1, type: 'attraction', name: '首里城', lat: 26.217, lng: 127.719 }],
        }),
      ],
    });

    const { result } = renderHook(() => useMapData(day));
    expect(result.current.pins).toHaveLength(1);
    const pin = result.current.pins[0];
    expect(pin.type).toBe('entry');
    expect(pin.title).toBe('首里城');
    expect(pin.lat).toBeCloseTo(26.217);
    expect(pin.lng).toBeCloseTo(127.719);
    expect(pin.index).toBe(1);
    expect(result.current.hasData).toBe(true);
    expect(result.current.missingCount).toBe(0);
  });

  it('5. entry lat/lng = null → missingCount=1，pin 不加入', () => {
    const day = makeDay({
      timeline: [
        makeEntry({ id: 10, stopPois: [] }),
      ],
    });

    const { result } = renderHook(() => useMapData(day));
    expect(result.current.pins).toHaveLength(0);
    expect(result.current.missingCount).toBe(1);
    expect(result.current.hasData).toBe(false);
  });

  it('6. entry lat/lng = 0 → 視為無效', () => {
    const day = makeDay({
      timeline: [
        makeEntry({ id: 10, stopPois: [{ poiId: 1, sortOrder: 1, type: 'attraction', name: 'zero', lat: 0, lng: 0 }] }),
      ],
    });

    const { result } = renderHook(() => useMapData(day));
    expect(result.current.pins).toHaveLength(0);
    expect(result.current.missingCount).toBe(1);
  });

  it('7. 2 個有座標 + 1 個無座標 → pins.length=2, missingCount=1', () => {
    const day = makeDay({
      timeline: [
        makeEntry({ id: 1, sortOrder: 1, stopPois: [{ poiId: 1, sortOrder: 1, type: 'attraction', name: 'a', lat: 26.2, lng: 127.7 }] }),
        makeEntry({ id: 2, sortOrder: 2, stopPois: [] }),
        makeEntry({ id: 3, sortOrder: 3, stopPois: [{ poiId: 3, sortOrder: 1, type: 'attraction', name: 'c', lat: 26.3, lng: 127.8 }] }),
      ],
    });

    const { result } = renderHook(() => useMapData(day));
    expect(result.current.pins).toHaveLength(2);
    expect(result.current.missingCount).toBe(1);
    expect(result.current.hasData).toBe(true);

    // index 是連續的 (1, 2) — 跳過無座標 entry
    expect(result.current.pins[0].index).toBe(1);
    expect(result.current.pins[1].index).toBe(2);
  });

  it('8. entry pin 包含正確 travelMin / googleRating', () => {
    const day = makeDay({
      timeline: [
        makeEntry({
          id: 1,
          sortOrder: 1,
          stopPois: [{ poiId: 1, sortOrder: 1, type: 'attraction', name: 'r', lat: 26.2, lng: 127.7, rating: 4.5 }],
          travel: { type: 'car', min: 20 },
        }),
      ],
    });

    const { result } = renderHook(() => useMapData(day));
    const pin = result.current.pins[0];
    expect(pin.googleRating).toBe(4.5);
    expect(pin.travelMin).toBe(20);
  });

  it('9. 用餐 stop pin 使用 stopPois sortOrder=1 的座標與 rating', () => {
    const day = makeDay({
      timeline: [
        makeEntry({
          id: 1,
          sortOrder: 1,
          title: '午餐',
          stopPois: [
            {
              poiId: 20,
              sortOrder: 1,
              type: 'restaurant',
              name: '第一順位拉麵',
              lat: 26.222,
              lng: 127.222,
              rating: 4.6,
            },
          ],
        }),
      ],
    });

    const { result } = renderHook(() => useMapData(day));
    const pin = result.current.pins[0];
    expect(pin.title).toBe('第一順位拉麵');
    expect(pin.lat).toBeCloseTo(26.222);
    expect(pin.lng).toBeCloseTo(127.222);
    expect(pin.googleRating).toBe(4.6);
  });
});

describe('useMapData — 每日住宿退場（#1899）', () => {
  it('舊快取的 day 仍帶 hotel 時，地圖只有停留點的 pin', () => {
    const day = {
      ...makeDay({
        timeline: [
          makeEntry({ id: 1, sortOrder: 1, stopPois: [{ poiId: 1, sortOrder: 1, type: 'attraction', name: 'a', lat: 26.2, lng: 127.7 }] }),
        ],
      }),
      hotel: { id: 100, name: '那霸飯店', location: { lat: 26.21, lng: 127.68 } },
    } as Day;

    const { result } = renderHook(() => useMapData(day));
    expect(result.current.pins.map((p) => p.id)).toEqual([1]);
    expect(result.current.missingCount).toBe(0);
  });
});
