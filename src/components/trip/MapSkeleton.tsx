/**
 * MapSkeleton — loading skeleton for Google Maps JS API loader window.
 *
 * Google Maps JS bundle ~300-500KB → mobile 載入 2-4s。期間 render MapSkeleton
 * 取代 blank rail flash（autoplan T4 design fix）。沿用 .tp-skel 體系（DESIGN.md
 * L621/661）— spinner + 文字。reduced-motion 自動關 animation。
 *
 * Load failure → caller 改 render <PageErrorState>（不在本 component 處理）。
 */
const MapSkeletonStyles = `
.tp-map-skeleton {
  width: 100%; height: 100%;
  min-height: 240px;
  background: var(--color-background);
  display: grid; place-items: center;
  position: relative; overflow: hidden;
}
.tp-map-skeleton-content {
  display: flex; flex-direction: column; align-items: center; gap: 12px;
  z-index: 1;
}
.tp-map-skeleton-spinner {
  width: 32px; height: 32px;
  border: 3px solid var(--color-border);
  border-top-color: var(--color-accent);
  border-radius: 50%;
  animation: tp-map-skeleton-spin 0.8s linear infinite;
}
@keyframes tp-map-skeleton-spin { to { transform: rotate(360deg); } }
.tp-map-skeleton-text {
  color: var(--color-muted);
  font-size: var(--font-size-footnote);
}
@media (prefers-reduced-motion: reduce) {
  .tp-map-skeleton-spinner {
    animation: none;
    border-top-color: var(--color-border);
  }
}
`;

export interface MapSkeletonProps {
  /** Override default text. Default: "載入地圖中…". */
  text?: string;
  testId?: string;
}

export default function MapSkeleton({
  text = '載入地圖中…',
  testId = 'map-skeleton',
}: MapSkeletonProps) {
  return (
    <>
      <style>{MapSkeletonStyles}</style>
      <div
        className="tp-map-skeleton"
        data-testid={testId}
        role="status"
        aria-live="polite"
        aria-label={text}
      >
        <div className="tp-map-skeleton-content">
          <div className="tp-map-skeleton-spinner" aria-hidden="true" />
          <div className="tp-map-skeleton-text">{text}</div>
        </div>
      </div>
    </>
  );
}
