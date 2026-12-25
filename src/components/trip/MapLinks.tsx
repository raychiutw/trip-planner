/* ===== MapLinks Component ===== */
/* v2.30.15 (migration 0066): mapcode 整段 rip out — Google/Apple Map link  */
/* 已涵蓋導航需求。                                                          */

import { memo } from 'react';
import clsx from 'clsx';
import Icon from '../shared/Icon';
import { escUrl } from '../../lib/sanitize';

const SCOPED_STYLES = `
.tp-map-links {
  display: inline-flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.tp-map-link { text-decoration: none; }
`;

// v2.33.37 round 2: MapLocation canonical 已移到 src/types/timeline.ts。
export type { MapLocation } from '../../types/timeline';
import type { MapLocation } from '../../types/timeline';

interface MapLinksProps {
  location: MapLocation;
  inline?: boolean;
}

/**
 * Resolves the Google Maps URL for a location.
 * Priority: googleQuery → url → fallback search by name.
 */
function resolveGoogleUrl(loc: MapLocation): string {
  let gq = escUrl(loc.googleQuery || loc.url || '');
  if (!gq || !/^https?:/i.test(gq)) {
    gq = 'https://maps.google.com/?q=' + encodeURIComponent(loc.name || '');
  }
  return gq;
}

/**
 * Resolves the Apple Maps URL for a location.
 * Priority: appleQuery → fallback search by name.
 */
function resolveAppleUrl(loc: MapLocation): string {
  let aq = escUrl(loc.appleQuery || '');
  if (!aq || !/^https?:/i.test(aq)) {
    aq = 'https://maps.apple.com/?q=' + encodeURIComponent(loc.name || '');
  }
  return aq;
}

export const MapLinks = memo(function MapLinks({ location: loc, inline = false }: MapLinksProps) {
  const chipCls = clsx('tp-map-link tp-btn', inline && 'tp-btn-inline');
  const googleUrl = resolveGoogleUrl(loc);
  const appleUrl = resolveAppleUrl(loc);
  const naverUrl = escUrl(loc.naverQuery || '');
  const showNaver = naverUrl && /^https?:/i.test(naverUrl);

  return (
    <span className="tp-map-links">
      <style>{SCOPED_STYLES}</style>
      <a href={googleUrl} target="_blank" rel="noopener noreferrer" className={chipCls} aria-label="Google 地圖">
        <Icon name="location-pin" />
        <span>Google</span>
      </a>
      <a href={appleUrl} target="_blank" rel="noopener noreferrer" className={chipCls} aria-label="Apple 地圖">
        <Icon name="location-pin" />
        <span>Apple</span>
      </a>
      {showNaver && (
        <a href={naverUrl} target="_blank" rel="noopener noreferrer" className={chipCls} aria-label="Naver 地圖">
          <Icon name="location-pin" />
          <span>Naver</span>
        </a>
      )}
    </span>
  );
});

export default MapLinks;

/* ===== NavLinks — renders labelled groups of map links ===== */

// v2.33.37 round 2: NavLocation canonical 已移到 src/types/timeline.ts。
import type { NavLocation } from '../../types/timeline';
export type { NavLocation };

interface NavLinksProps {
  locations: NavLocation[];
}

export const NavLinks = memo(function NavLinks({ locations }: NavLinksProps) {
  if (!locations || locations.length === 0) return null;
  return (
    <div className="my-1 flex flex-wrap items-center">
      {locations.map((loc, i) => (
        <span key={i}>
          {loc.label && <strong>{loc.label}：</strong>}
          <MapLinks location={loc} inline />
        </span>
      ))}
    </div>
  );
});
