/**
 * MapFabs — Section 4.10 (terracotta-mockup-parity-v2 + v2.23.0 google-maps-migration)
 *
 * MapPage 右上角、日期列下方的直式膠囊，兩顆 button（#1922，與 App 相同）：
 *   1. 地圖樣式：選單給 路線圖 / 衛星 / 混合 3 選項，click → google maps setMapTypeId
 *   2. 我的位置：navigator.geolocation 取座標 → map.panTo + 顯示一顆 user marker
 *
 * v2.23.0: Leaflet → Google Maps JS API。preset 改用 google.maps.MapTypeId。
 *
 * 收 `map: google.maps.Map | null` prop（由 TpMap 既有 onMapReady 拉出來）。
 * 當 map 為 null（還沒 mount）FAB 被 disable。
 */
import { useRef, useState } from 'react';
import Icon from '../shared/Icon';
import { showToast } from '../shared/Toast';
import { RailRowMenu } from './RailRowMenu';
import { RAIL_MENU_STYLES } from './TimelineRail.styles';

export type MapTileStyle = 'roadmap' | 'satellite' | 'hybrid';

interface TilePreset {
  key: MapTileStyle;
  label: string;
  /** Google MapTypeId enum 對應 string ('roadmap' / 'satellite' / 'hybrid'). */
  mapTypeId: string;
}

const TILE_PRESETS: TilePreset[] = [
  { key: 'roadmap',   label: '路線圖', mapTypeId: 'roadmap' },
  { key: 'satellite', label: '衛星',   mapTypeId: 'satellite' },
  { key: 'hybrid',    label: '混合',   mapTypeId: 'hybrid' },
];

const SCOPED_STYLES = `
.tp-map-fabs {
  position: absolute;
  top: 16px; right: 16px;
  width: max-content; height: max-content;
  display: flex; flex-direction: column;
  border: var(--tabbar-rim);
  border-radius: var(--radius-full);
  background: var(--tabbar-tint);
  backdrop-filter: var(--tabbar-filter);
  box-shadow: var(--tabbar-shadow);
  z-index: 400;
}
.tp-map-fab {
  display: grid; place-items: center;
  width: 44px; height: 48px;
  border: 0; border-radius: var(--radius-full);
  background: transparent; color: var(--color-foreground);
  cursor: pointer;
}
.tp-map-fab:hover:not(:disabled) { background: var(--color-hover); }
.tp-map-fab:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: -2px; }
.tp-map-fab:disabled { color: var(--color-muted); cursor: not-allowed; }
.tp-map-fab .svg-icon { width: 22px; height: 22px; }
`;

export interface MapFabsProps {
  map: google.maps.Map | null;
  /** Default style on mount. */
  initialStyle?: MapTileStyle;
}

export default function MapFabs({ map, initialStyle = 'roadmap' }: MapFabsProps) {
  const [style, setStyle] = useState<MapTileStyle>(initialStyle);
  const [locating, setLocating] = useState(false);
  const userMarkerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);

  function applyStyle(next: MapTileStyle) {
    if (!map || next === style) return;
    const preset = TILE_PRESETS.find((p) => p.key === next);
    if (!preset) return;
    map.setMapTypeId(preset.mapTypeId);
    setStyle(next);
  }

  function locateMe() {
    if (!map || locating) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('此瀏覽器不支援定位', 'error', 3000);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const latLng = new google.maps.LatLng(latitude, longitude);
        map.panTo(latLng);
        map.setZoom(14);
        // v2.31.75: google.maps.Marker (deprecated) → AdvancedMarkerElement。
        // 換掉舊 marker 或新增
        if (userMarkerRef.current) {
          userMarkerRef.current.map = null;
        }
        // Build pin DOM — 圓點 16×16 (scale 8 → diameter 16) with 3px border
        const dot = document.createElement('div');
        dot.style.cssText = `
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: rgba(184, 95, 42, 0.85);
          border: 3px solid var(--color-accent);
        `;
        userMarkerRef.current = new google.maps.marker.AdvancedMarkerElement({
          map,
          position: latLng,
          content: dot,
          title: '我的位置',
        });
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        showToast(`無法取得位置：${err.message}`, 'error', 3000);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  }

  return (
    <div className="tp-map-fabs" data-testid="map-fabs">
      <style>{RAIL_MENU_STYLES}</style>
      <style>{SCOPED_STYLES}</style>
      <RailRowMenu
        menuId="map-style-menu"
        menuTestid="map-fab-layers-popover"
        label="地圖樣式"
        menuLabel="地圖樣式"
        triggerLabel={`地圖樣式，目前為${TILE_PRESETS.find((p) => p.key === style)!.label}`}
        triggerClassName="tp-map-fab"
        triggerIcon="layers"
        triggerDisabled={!map}
        testid="map-fab-layers"
        items={TILE_PRESETS.map((p) => ({
          kind: 'radio',
          label: p.label,
          checked: style === p.key,
          onSelect: () => applyStyle(p.key),
          testid: `map-fab-layers-option-${p.key}`,
        }))}
      />
      <button
        type="button"
        className="tp-map-fab"
        onClick={locateMe}
        disabled={!map || locating}
        aria-busy={locating || undefined}
        aria-label="定位目前位置"
        data-testid="map-fab-locate"
      >
        <Icon name="location-arrow" />
      </button>
    </div>
  );
}
