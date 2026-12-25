/**
 * mapHelpers.ts — pure helpers for Google Maps marker / polyline construction.
 *
 * v2.33.57 round 11: extracted from `src/components/trip/TpMap.tsx`
 * as part of the 4-module split (see docs/code-review/round-11-tp-map-split.md).
 * No behaviour change — these are the exact same functions, just relocated.
 *
 * `lib/` 為 leaf layer — 不 import React / hooks / components。
 */

import { dayPolylineStyle, DAY_PALETTE, DAY_TEXT_ON_WHITE } from './dayPalette';
import type { Point } from './mapClusters';
import type { MapPin, Coord } from './mapTypes';

/* ===== Marker styling ===== */

const ACCENT_COLOR = '#8A6038';
const ACCENT_FG = '#FDF9F2';
const IDLE_BG = '#FDF9F2';
const IDLE_BORDER = '#C8B89F';
const IDLE_FG = '#655241';
const PAST_BORDER = '#DCCFBD';
const PAST_FG = '#806A55';

type MarkerState = 'focused' | 'past' | 'idle';

const STATE_COLORS: Record<MarkerState, { fill: string; stroke: string; text: string }> = {
  focused: { fill: ACCENT_COLOR, stroke: ACCENT_FG, text: ACCENT_FG },
  past:    { fill: IDLE_BG,      stroke: PAST_BORDER, text: PAST_FG },
  idle:    { fill: IDLE_BG,      stroke: IDLE_BORDER, text: IDLE_FG },
};

export interface MarkerStyle {
  /** Background color (formerly Symbol fillColor). */
  fill: string;
  /** Border color (formerly Symbol strokeColor). */
  stroke: string;
  /** Label text color (formerly MarkerLabel color). */
  text: string;
  /** Diameter in px (formerly Symbol scale × 2). 18→36, 14→28. */
  size: number;
  /** Border width in px (formerly Symbol strokeWeight). */
  borderWidth: number;
  /** Label font size (formerly MarkerLabel fontSize). */
  fontSize: string;
  /** Label text (pin index as string). */
  label: string;
  /** Stacking order. focused → 1000，其他 undefined. */
  zIndex?: number;
}

// 編號文字不能用 day 飽和色（-500 疊白底 2.77–4.11:1，#1445 F2），改取同色系的白底深階；
// 描邊維持飽和色以和 polyline 對應。不在 DAY_PALETTE 內的顏色（例如呼叫端傳別的色）原樣使用。
function dayTint(dayCol?: string): { stroke: string; text: string } {
  if (!dayCol) return STATE_COLORS.idle;
  const dayIdx = (DAY_PALETTE as readonly string[]).indexOf(dayCol);
  return { stroke: dayCol, text: dayIdx >= 0 ? DAY_TEXT_ON_WHITE[dayIdx]! : dayCol };
}

/**
 * markerStyle — derive marker visual props (colors, sizes) per state.
 * Exported for unit tests; the pure-data shape lets us assert visual contract
 * without rendering into DOM.
 *
 * v2.31.75: AdvancedMarkerElement 遷移後 markerIcon (return Symbol+label) 拆成兩個
 * helper：`markerStyle` (pure data) + `markerContent` (build DOM)。
 */
export function markerStyle(
  pin: MapPin,
  isFocused: boolean,
  isPast: boolean,
  dayCol?: string,
): MarkerStyle {
  const state: MarkerState = isFocused ? 'focused' : isPast ? 'past' : 'idle';
  const base = STATE_COLORS[state];
  // dayCol overrides idle stroke + text only — focused/past keep their tokens.
  const { stroke, text } = state === 'idle' ? dayTint(dayCol) : base;

  return {
    fill: base.fill,
    stroke,
    text,
    size: isFocused ? 36 : 28,
    borderWidth: isFocused ? 2 : 1.5,
    // rem（#1445 F16）經 CSS 變數：固定 px 不隨使用者字級放大；手機 root 17px 的等值修正在 tokens.css 的 --marker-font-size；圓形尺寸改 min-width/min-height 讓編號放大後撐成膠囊而不溢出。
    fontSize: isFocused ? 'var(--marker-font-size-focused, 0.8125rem)' : 'var(--marker-font-size, 0.75rem)',
    label: String(pin.index),
    zIndex: isFocused ? 1000 : undefined,
  };
}

export function clusterStyle(count: number, dayCol?: string): MarkerStyle {
  const { stroke, text } = dayTint(dayCol);
  return {
    fill: IDLE_BG,
    stroke,
    text,
    size: 32,
    borderWidth: 3,
    fontSize: 'var(--marker-font-size-focused, 0.8125rem)',
    label: String(count),
  };
}

/**
 * markerContent — build the HTMLDivElement consumed by
 * `AdvancedMarkerElement.content`. Pure DOM, no React.
 *
 * v2.31.84：v2.31.79 fix 1px halo + 1.5px ring 不夠強，user 反映 prod
 * 仍難讀（4 marker 重疊那覇都心 5/6/4/3）。三層加強：
 *   1. text-shadow halo 1px → 2px：marker overlap 時下方 marker bg 露出，
 *      halo 用自己 fill 蓋住，2px halo 比 1px 明顯
 *   2. box-shadow 加 `0 0 0 3px rgba(0,0,0,0.18)` drop shadow ring：
 *      所有 state 統一 elevation，marker 間有明顯陰影分離（不依賴 fill 同
 *      色，普適於 idle/focused/past）
 *   3. 保留 v2.31.79 inner 1.5px ${fill} ring（marker overlap 蓋層邏輯）
 */
export function markerContent(style: MarkerStyle): HTMLDivElement {
  const div = document.createElement('div');
  div.className = 'tp-marker';
  div.textContent = style.label;
  // v2.31.93：focused marker (zIndex ≥ 1000) 加 accent-subtle outer ring +
  // 加深 drop shadow，user 反映「被點的 stop 沒浮在最高 被壓住了」。
  // Google AdvancedMarkerElement.zIndex 已給 DOM stacking，但相鄰 marker
  // overlap 時視覺凸度不夠 — CSS box-shadow 補強。
  const isFocused = typeof style.zIndex === 'number' && style.zIndex >= 1000;
  const shadow = isFocused
    ? `0 0 0 1.5px ${style.fill}, 0 0 0 5px rgba(138, 96, 56, 0.35), 0 6px 16px rgba(42, 31, 24, 0.35)`
    : `0 0 0 1.5px ${style.fill}, 0 0 0 3px rgba(0, 0, 0, 0.18)`;
  div.style.cssText = `
    min-width: ${style.size}px;
    min-height: ${style.size}px;
    border-radius: 50%;
    background: ${style.fill};
    border: ${style.borderWidth}px solid ${style.stroke};
    box-shadow: ${shadow};
    color: ${style.text};
    font-size: ${style.fontSize};
    font-weight: 700;
    font-family: Inter, 'Noto Sans TC', sans-serif;
    text-shadow: -2px -2px 0 ${style.fill}, 2px -2px 0 ${style.fill}, -2px 2px 0 ${style.fill}, 2px 2px 0 ${style.fill}, 0 -2px 0 ${style.fill}, 0 2px 0 ${style.fill}, -2px 0 0 ${style.fill}, 2px 0 0 ${style.fill};
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    user-select: none;
    cursor: pointer;
    position: relative;
    ${isFocused ? 'z-index: 1000;' : ''}
  `;
  const tap = document.createElement('span');
  tap.className = 'tp-marker-tap';
  tap.style.cssText = 'position: absolute; top: 50%; left: 50%; width: 44px; height: 44px; transform: translate(-50%, -50%);';
  div.append(tap);
  return div;
}

export function setMarkerTapArea(content: Node | null | undefined, area: Point[]): void {
  const tap = (content as Element | null | undefined)?.querySelector<HTMLElement>('.tp-marker-tap');
  if (!tap) return;
  const size = Math.max(44, ...area.map(({ x, y }) => 2 * Math.max(Math.abs(x), Math.abs(y))));
  tap.style.width = tap.style.height = `${size.toFixed(2)}px`;
  const points = area.map(({ x, y }) => `calc(50% + ${x.toFixed(2)}px) calc(50% + ${y.toFixed(2)}px)`);
  tap.style.clipPath = `polygon(${points.join(', ') || '0 0'})`;
}

/* ===== Segment (polyline) styling ===== */

export interface PolylineStyle {
  strokeColor: string;
  strokeOpacity: number;
  strokeWeight: number;
  /** Set to dashed when approx fallback OR even-day (color-blind aid). */
  icons?: google.maps.IconSequence[];
}

/**
 * Build Google Polyline style options matching prior Leaflet style logic.
 * dashArray '6,6' → use IconSequence with line dash icon (Google's idiom).
 */
export function segmentStyle(isActive: boolean, approx: boolean, dayNum?: number): PolylineStyle {
  let color: string;
  let weight: number;
  let dashed: boolean;

  if (dayNum !== undefined) {
    const palette = dayPolylineStyle(dayNum);
    color = palette.color;
    weight = isActive ? 4 : palette.weight;
    dashed = approx || palette.dashArray !== undefined;
  } else {
    color = isActive ? ACCENT_COLOR : '#C8B89F';
    weight = isActive ? 4 : 3;
    dashed = approx;
  }

  const style: PolylineStyle = {
    strokeColor: color,
    strokeOpacity: dashed ? 0 : (isActive ? 0.85 : 0.6),
    strokeWeight: weight,
  };

  if (dashed) {
    style.icons = [
      {
        icon: {
          path: 'M 0,-1 0,1',
          strokeOpacity: isActive ? 0.85 : 0.6,
          scale: weight,
        },
        offset: '0',
        repeat: '12px',
      },
    ];
  }

  return style;
}

/* ===== Map click classification (地圖點選 Google 原生 POI，owner 2026-07-21) ===== */

/** A Google-native POI icon tap. JS API's IconMouseEvent only carries placeId +
 *  latLng (no name) — caller must resolve the name separately (see GooglePoiCard). */
export interface GooglePoiClick {
  placeId: string;
  lat: number;
  lng: number;
}

export type MapClickResult =
  | { type: 'poi'; poi: GooglePoiClick }
  | { type: 'background' };

/**
 * classifyMapClick — split a Google Maps 'click' event into "tapped a native
 * POI icon" vs "tapped empty map background". Pure function so the branch
 * logic is testable without a real google.maps.Map instance (mirrors Flutter's
 * onPoiClicked/onMapClicked split in map_canvas_mobile.dart).
 */
export function classifyMapClick(event: {
  placeId?: string | null;
  latLng?: { lat: () => number; lng: () => number } | null;
}): MapClickResult {
  if (event.placeId && event.latLng) {
    return {
      type: 'poi',
      poi: { placeId: event.placeId, lat: event.latLng.lat(), lng: event.latLng.lng() },
    };
  }
  return { type: 'background' };
}

/* ===== Segment-pair builder ===== */

export interface SegmentPair {
  from: Coord;
  to: Coord;
  isActive: boolean;
  key: string;
  dayNum?: number;
}

export function buildSegments(params: {
  pins: MapPin[];
  pinsByDay?: Map<number, MapPin[]>;
  focusedIdx: number;
  pinIndexById: Map<number, number>;
  dayNum?: number;
}): SegmentPair[] {
  const { pins, pinsByDay, focusedIdx, pinIndexById, dayNum } = params;
  const pairs: SegmentPair[] = [];

  if (pinsByDay && pinsByDay.size > 0) {
    const sortedDays = [...pinsByDay.keys()].sort((a, b) => a - b);
    for (const d of sortedDays) {
      const dayPins = [...(pinsByDay.get(d) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
      for (let i = 0; i < dayPins.length - 1; i++) {
        const a = dayPins[i]!;
        const b = dayPins[i + 1]!;
        const aIdx = pinIndexById.get(a.id) ?? -1;
        const bIdx = pinIndexById.get(b.id) ?? -1;
        pairs.push({
          from: { lat: a.lat, lng: a.lng },
          to: { lat: b.lat, lng: b.lng },
          isActive: focusedIdx === aIdx || focusedIdx === bIdx,
          key: `${a.id}->${b.id}`,
          dayNum: d,
        });
      }
    }
    return pairs;
  }

  if (pins.length < 2) return [];
  for (let i = 0; i < pins.length - 1; i++) {
    const a = pins[i]!;
    const b = pins[i + 1]!;
    pairs.push({
      from: { lat: a.lat, lng: a.lng },
      to: { lat: b.lat, lng: b.lng },
      isActive: focusedIdx === i || focusedIdx === i + 1,
      key: `${a.id}->${b.id}`,
      dayNum,
    });
  }
  return pairs;
}

export interface MapInsets { top: number; bottom: number }

export function clearOfOverlay(target: Coord, zoom: number, insets: MapInsets | null | undefined): Coord {
  if (!insets || insets.top === insets.bottom) return target;
  const mercatorY = Math.asinh(Math.tan((target.lat * Math.PI) / 180));
  const pxToMercator = (2 * Math.PI) / (256 * 2 ** zoom);
  const y = mercatorY + ((insets.top - insets.bottom) / 2) * pxToMercator;
  return { lat: (Math.atan(Math.sinh(y)) * 180) / Math.PI, lng: target.lng };
}
