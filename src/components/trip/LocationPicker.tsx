import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Icon from '../shared/Icon';
import { useGoogleMap } from '../../hooks/useGoogleMap';
import { distanceMeters, nudge, nudgeMeters, type Coord } from '../../lib/locationPicker';
import { mapsUnavailableMessage } from '../../lib/mapsUnavailable';

const BROWSE_ZOOM = 14;
const PICKED_ZOOM = 17;
const DIRECTIONS = [
  { label: '往北', north: 1, east: 0 },
  { label: '往南', north: -1, east: 0 },
  { label: '往西', north: 0, east: -1 },
  { label: '往東', north: 0, east: 1 },
];

export interface LocationPickerProps {
  /** 還沒選位置時地圖停在哪裡；不算選定。 */
  initialCenter: Coord;
  value: Coord | null;
  onChange: (value: Coord) => void;
  children: ReactNode;
}

/** 圖釘固定在正中央，移動的是地圖。每次掛載都會計一次地圖載入，切換分頁時請藏起來而不是卸載。 */
export default function LocationPicker({ initialCenter, value, onChange, children }: LocationPickerProps) {
  const { containerRef, map, loadError } = useGoogleMap({ center: value ?? initialCenter, zoom: value ? PICKED_ZOOM : BROWSE_ZOOM });
  const [zoom, setZoom] = useState(BROWSE_ZOOM);
  const stepId = useId();
  const shownRef = useRef<Coord | null>(null);
  const touchedRef = useRef(false);
  const draggedRef = useRef(false);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };

  const report = (coord: Coord) => {
    shownRef.current = coord;
    latest.current.onChange(coord);
  };

  useEffect(() => {
    if (!map || (value && value === shownRef.current)) return;
    shownRef.current = value;
    touchedRef.current = false;
    draggedRef.current = false;
    map.setCenter(value ?? initialCenter);
    map.setZoom(value ? PICKED_ZOOM : BROWSE_ZOOM);
  }, [map, value, initialCenter]);

  useEffect(() => {
    if (!map) return;
    const listeners = [
      map.addListener('dragstart', () => { touchedRef.current = true; draggedRef.current = true; }),
      map.addListener('zoom_changed', () => setZoom(map.getZoom() ?? BROWSE_ZOOM)),
      map.addListener('idle', () => {
        const center = map.getCenter();
        const current = latest.current.value;
        if (!center || !touchedRef.current || (!current && !draggedRef.current)) return;
        const next = { lat: center.lat(), lng: center.lng() };
        if (!current || distanceMeters(current, next) >= 0.5) report(next);
      }),
    ];
    return () => listeners.forEach((listener) => listener.remove());
  }, [map]);

  const touched = () => { touchedRef.current = true; };
  const onKeyDown = (e: KeyboardEvent) => {
    touched();
    if (e.key.startsWith('Arrow')) draggedRef.current = true;
  };

  const base = value ?? initialCenter;
  const meters = nudgeMeters(zoom, base.lat);
  const move = (north: number, east: number) => {
    const center = map?.getCenter();
    if (!map || !center) return;
    const next = nudge(value ?? { lat: center.lat(), lng: center.lng() }, north, east, meters);
    report(next);
    map.setCenter(next);
  };

  return (
    <section className="tp-location" data-testid="location-picker">
      <div
        className="tp-location-frame"
        role="group"
        aria-label="選位置的地圖，圖釘在正中央。可以用下方的方向按鈕移動。"
        data-no-swipe
        onPointerDownCapture={touched}
        onWheelCapture={touched}
        onKeyDownCapture={onKeyDown}
      >
        <div ref={containerRef} className="tp-location-map" />
        {loadError
          ? <p className="tp-location-error">{mapsUnavailableMessage(loadError, 'map') ?? '地圖載入失敗'}。可以改用上面的地址找位置。</p>
          : <span className="tp-location-pin" aria-hidden="true"><Icon name="location-pin" /></span>}
      </div>
      <p className="tp-location-text" aria-live="polite">{children}</p>
      <div className="tp-add-stop-actions">
        {DIRECTIONS.map(({ label, north, east }) => (
          <button key={label} type="button" className="tp-btn tp-btn-inline" aria-describedby={stepId} disabled={!map} onClick={() => move(north, east)}>{label}</button>
        ))}
      </div>
      <span id={stepId} hidden>圖釘移動 {meters < 1000 ? `${meters} 公尺` : `${meters / 1000} 公里`}</span>
    </section>
  );
}
