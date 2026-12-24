import { Link } from 'react-router-dom';
import Icon from '../shared/Icon';
import type { TripPoiHealthRead } from '../../hooks/useTripPoiHealth';
import type { PoiHealthItem, PoiHealthStatus, PoiHealthStop } from '../../lib/tripPoiHealth';

export const POI_HEALTH_LABEL: Record<PoiHealthStatus, string> = { closed: '已歇業', missing: '缺少資料' };

const STYLES = `
.tp-ai-health-poi { margin: 24px 0; }
.tp-ai-health-poi h2 {
  margin: 0 0 8px; padding: 0 16px;
  font-size: var(--font-size-footnote); line-height: 20px; font-weight: 700;
  color: var(--color-accent-text);
}
.tp-ai-health-poi-list {
  margin: 0; padding: 0; list-style: none;
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}
.tp-ai-health-poi-list > li:first-child > :first-child { border-top-left-radius: var(--radius-lg); border-top-right-radius: var(--radius-lg); }
.tp-ai-health-poi-list > li:last-child > :last-child { border-bottom-left-radius: var(--radius-lg); border-bottom-right-radius: var(--radius-lg); }
.tp-ai-health-poi-list > li + li { border-top: 1px solid var(--color-border); }
.tp-ai-health-poi-row {
  display: flex; align-items: center; gap: 12px;
  min-height: var(--spacing-tap-min); box-sizing: border-box;
  padding: 12px 16px;
  color: var(--color-foreground); text-decoration: none;
}
.tp-ai-health-poi-row.is-stop {
  margin-left: 16px; padding: 8px 16px 8px 0;
  border-top: 1px solid var(--color-border);
  font-size: var(--font-size-footnote); line-height: 20px;
}
a.tp-ai-health-poi-row:hover { background: var(--color-hover); }
a.tp-ai-health-poi-row:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-ai-health-poi-text { flex: 1; min-width: 0; display: grid; gap: 2px; overflow-wrap: anywhere; }
.tp-ai-health-poi-text b { font-size: var(--font-size-callout); line-height: 22px; font-weight: 600; }
.tp-ai-health-poi-text small { font-size: var(--font-size-footnote); line-height: 20px; color: var(--color-muted); }
.tp-ai-health-poi-row > .svg-icon { width: 16px; height: 16px; flex-shrink: 0; color: var(--color-muted); }
`;

const stopLabel = (stop: PoiHealthStop) => `Day ${stop.dayNum} 第 ${stop.stopNumber} 站${stop.alternate ? '備選' : ''}`;

interface PoiHealthSectionProps {
  read: TripPoiHealthRead;
  onRetry: () => void;
  stopLink: (stop: PoiHealthStop) => { to: string; state?: unknown };
}

export default function PoiHealthSection({ read, onRetry, stopLink }: PoiHealthSectionProps) {
  if (read.status === 'ready' && !read.data.hasStops && read.data.items.length === 0) return null;
  return (
    <section className="tp-ai-health-poi" aria-labelledby="ai-health-poi-title" data-testid="ai-health-poi">
      <style>{STYLES}</style>
      <h2 id="ai-health-poi-title">景點狀態</h2>
      {read.status === 'loading' && (
        <div className="tp-ai-health-skel" style={{ height: 64 }} role="status" aria-label="正在載入景點狀態" />
      )}
      {read.status === 'error' && (
        <div className="tp-ai-health-notice" role="alert">
          無法讀取景點狀態；請稍後再試。
          <button type="button" className="tp-btn tp-btn-inline" onClick={onRetry}>重試讀取景點狀態</button>
        </div>
      )}
      {read.status === 'ready' && (
        <ul className="tp-ai-health-poi-list">
          {read.data.items.length === 0 ? (
            <li className="tp-ai-health-poi-row">
              <Icon name="check-circle" />
              <span className="tp-ai-health-poi-text"><b>景點狀態看起來正常</b></span>
            </li>
          ) : read.data.items.map((item) => <PoiRow key={item.poiId} item={item} stopLink={stopLink} />)}
        </ul>
      )}
    </section>
  );
}

function PoiRow({ item, stopLink }: { item: PoiHealthItem; stopLink: PoiHealthSectionProps['stopLink'] }) {
  const only = item.stops.length === 1 ? item.stops[0] : undefined;
  const detail = [only && stopLabel(only), item.reason].filter(Boolean).join(' · ');
  const content = (
    <>
      <span className="tp-ai-health-poi-text">
        <b>{item.name}</b>
        {detail && <small>{detail}</small>}
      </span>
      <span className="tp-ai-health-poi-tag">{POI_HEALTH_LABEL[item.status]}</span>
    </>
  );
  if (only) {
    return (
      <li>
        <Link className="tp-ai-health-poi-row" {...stopLink(only)}>
          {content}
          <Icon name="chevron-right" />
        </Link>
      </li>
    );
  }
  return (
    <li>
      <div className="tp-ai-health-poi-row">{content}</div>
      {item.stops.map((stop) => (
        <Link
          key={stop.entryId}
          className="tp-ai-health-poi-row is-stop"
          aria-label={`${item.name}，${stopLabel(stop)}`}
          {...stopLink(stop)}
        >
          <span className="tp-ai-health-poi-text">{stopLabel(stop)}</span>
          <Icon name="chevron-right" />
        </Link>
      ))}
    </li>
  );
}
