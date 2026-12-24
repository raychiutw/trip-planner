/**
 * useMapMarkers — manage AdvancedMarkerElement lifecycle + focus diff-update.
 *
 * v2.33.57 round 11: extracted from `src/components/trip/TpMap.tsx`
 * line 220-297 as part of the 4-module split. Effects + ref ownership
 * preserved exactly to maintain v2.31.75 diff-update semantics.
 *
 * Behaviour invariants (mirror original):
 *   - markersRef built once per (map, visiblePins, onMarkerClick, pinIdToDayColor)
 *   - prevFocusRef tracks last focus state to compute affected marker set
 *   - Pins that would overlap at the current zoom are hidden behind one cluster marker (#1931)
 *   - Cleanup removes all listeners + clears AdvancedMarkerElement.map
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { clusterStyle, markerContent, markerStyle, setMarkerTapArea } from '../lib/mapHelpers';
import { markerDisc, placeMarkers, splitView, tapAreas, type MarkerPlacement } from '../lib/mapClusters';
import type { Coord, MapPin } from '../lib/mapTypes';

export interface UseMapMarkersParams {
  map: google.maps.Map | null;
  visiblePins: MapPin[];
  visiblePinsById: Map<number, MapPin>;
  pinIndexById: Map<number, number>;
  focusId?: number;
  focusedIdx: number;
  isPastPin: (pinId: number) => boolean;
  pinIdToDayColor: Map<number, string>;
  onMarkerClick?: (pinId: number) => void;
  flyTo: (coord: Coord, zoom?: number) => void;
}

export function useMapMarkers(params: UseMapMarkersParams): void {
  const {
    map,
    visiblePins,
    visiblePinsById,
    pinIndexById,
    focusId,
    focusedIdx,
    isPastPin,
    pinIdToDayColor,
    onMarkerClick,
    flyTo,
  } = params;

  // v2.31.75: google.maps.Marker (deprecated) → AdvancedMarkerElement。
  const markersRef = useRef<Map<number, google.maps.marker.AdvancedMarkerElement>>(new Map());
  const clustersRef = useRef<Map<MarkerPlacement, google.maps.marker.AdvancedMarkerElement>>(new Map());

  /* --- Markers: create once per pin-set, diff-update on focus change --- */
  useEffect(() => {
    if (!map) return;
    const markers = new Map<number, google.maps.marker.AdvancedMarkerElement>();
    const listeners: google.maps.MapsEventListener[] = [];
    for (const pin of visiblePins) {
      const style = markerStyle(pin, false, false, pinIdToDayColor.get(pin.id));
      const marker = new google.maps.marker.AdvancedMarkerElement({
        position: { lat: pin.lat, lng: pin.lng },
        content: markerContent(style),
        title: `第 ${pin.index} 站：${pin.title}`,
        // gmpClickable 預設 false；onMarkerClick 才需要點擊
        gmpClickable: onMarkerClick !== undefined,
      });
      if (onMarkerClick) {
        // AdvancedMarkerElement: 'gmp-click' event (vs 舊 Marker 的 'click')
        listeners.push(marker.addListener('gmp-click', () => onMarkerClick(pin.id)));
      }
      markers.set(pin.id, marker);
    }
    markersRef.current = markers;
    return () => {
      for (const l of listeners) l.remove();
      // AdvancedMarkerElement: 設 map=null 從 map 移除
      for (const m of markers.values()) m.map = null;
      if (markersRef.current === markers) markersRef.current = new Map();
    };
  }, [map, visiblePins, onMarkerClick, pinIdToDayColor]);

  // Diff-based focus update.
  const prevFocusRef = useRef<{
    focusId?: number;
    focusedIdx: number;
    markers: Map<number, google.maps.marker.AdvancedMarkerElement> | null;
  }>({ focusedIdx: -1, markers: null });

  useEffect(() => {
    const markers = markersRef.current;
    const prev = prevFocusRef.current;
    const rebuilt = prev.markers !== markers;

    const affected = new Set<number>();
    if (rebuilt) {
      for (const pin of visiblePins) affected.add(pin.id);
    } else {
      if (prev.focusId !== undefined) affected.add(prev.focusId);
      if (focusId !== undefined) affected.add(focusId);
      const prevIdx = prev.focusedIdx;
      const currIdx = focusedIdx;
      if (prevIdx !== currIdx) {
        const lo = Math.max(0, Math.min(prevIdx, currIdx));
        const hi = Math.max(prevIdx, currIdx);
        if (hi >= 0) {
          for (const pin of visiblePins) {
            const idx = pinIndexById.get(pin.id) ?? -1;
            if (idx >= lo && idx <= hi) affected.add(pin.id);
          }
        }
      }
    }

    for (const pinId of affected) {
      const marker = markers.get(pinId);
      const pin = visiblePinsById.get(pinId);
      if (!marker || !pin) continue;
      const isFocused = pinId === focusId;
      const style = markerStyle(pin, isFocused, isPastPin(pinId), pinIdToDayColor.get(pinId));
      // AdvancedMarkerElement: 整個 content node 換掉（diff-update via DOM replace）
      marker.content = markerContent(style);
      marker.zIndex = isFocused ? 1000 : null;
    }

    prevFocusRef.current = { focusId, focusedIdx, markers };
  }, [map, onMarkerClick, visiblePins, visiblePinsById, focusId, focusedIdx, pinIndexById, isPastPin, pinIdToDayColor]);

  const [zoom, setZoom] = useState<number | null>(null);
  useEffect(() => {
    if (!map) return;
    const sync = () => setZoom(map.getZoom() ?? null);
    sync();
    const listener = map.addListener('idle', sync);
    return () => listener.remove();
  }, [map]);

  const placements = useMemo(
    () => (zoom === null ? [] : placeMarkers(visiblePins, zoom, focusId)),
    [visiblePins, zoom, focusId],
  );

  useEffect(() => {
    if (!map) return;
    const markers = markersRef.current;
    const clusters = new Map<MarkerPlacement, google.maps.marker.AdvancedMarkerElement>();
    const listeners: google.maps.MapsEventListener[] = [];
    const single = new Map<number, Coord>();
    for (const placement of placements) {
      const { pins, position } = placement;
      const first = pins[0]!;
      if (pins.length === 1) {
        single.set(first.id, position);
        continue;
      }
      const cluster = new google.maps.marker.AdvancedMarkerElement({
        position,
        map,
        content: markerContent(clusterStyle(pins.length, pinIdToDayColor.get(first.id))),
        title: `${pins.length} 個停留點`,
        gmpClickable: true,
        zIndex: 900,
      });
      listeners.push(cluster.addListener('gmp-click', () => {
        const view = splitView(pins, map.getZoom() ?? 0);
        flyTo(view.center, view.zoom);
      }));
      clusters.set(placement, cluster);
    }
    for (const [id, marker] of markers) {
      const position = single.get(id);
      const target = position ? map : null;
      if (position) marker.position = position;
      if (marker.map !== target) marker.map = target;
    }
    clustersRef.current = clusters;
    return () => {
      for (const l of listeners) l.remove();
      for (const cluster of clusters.values()) cluster.map = null;
    };
  }, [map, placements, visiblePins, onMarkerClick, pinIdToDayColor, flyTo]);

  useEffect(() => {
    if (zoom === null) return;
    const areas = tapAreas(placements.map(({ pins, position }) => {
      const first = pins[0]!;
      const style = pins.length === 1 ? markerStyle(first, first.id === focusId, false) : clusterStyle(pins.length);
      return markerDisc(position, zoom, style.size / 2);
    }));
    placements.forEach((placement, i) => {
      const marker = clustersRef.current.get(placement) ?? markersRef.current.get(placement.pins[0]!.id);
      setMarkerTapArea(marker?.content, areas[i]!);
    });
  }, [map, zoom, placements, visiblePins, focusId, focusedIdx, pinIndexById, visiblePinsById, isPastPin, onMarkerClick, pinIdToDayColor, flyTo]);
}
