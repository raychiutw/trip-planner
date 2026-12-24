import { Link } from 'react-router-dom';
import Icon from '../shared/Icon';
import type { TripPoiHealthRead } from '../../hooks/useTripPoiHealth';
import type { PoiHealthItem, PoiHealthStatus, PoiHealthStop } from '../../lib/tripPoiHealth';

export const POI_HEALTH_LABEL: Record<PoiHealthStatus, string> = { closed: '已歇業', missing: '缺少資料' };

const STYLES = `
.tp-ai-health-poi-tag { flex: none; padding: 4px 10px; border-radius: var(--radius-full); background: var(--tone-bg, var(--color-tertiary)); color: var(--tone-text, var(--color-foreground)); font-size: var(--font-size-caption); line-height: 16px; font-weight: 600; }
.tp-ai-health-poi .tp-form-group-card { margin: 0; padding: 0; list-style: none; }
a.tp-form-line { text-decoration: none; }
a.tp-form-line:hover .tp-form-line-label { color: var(--color-accent-text); }
a.tp-form-line:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-form-line.is-stop { padding-left: 32px; font-size: var(--font-size-subheadline); }
.tp-form-line > .svg-icon { width: 20px; height: 20px; flex: none; color: var(--color-accent-text); }
`;

const stopLabel = (stop: PoiHealthStop) => `Day ${stop.dayNum} 第 ${stop.stopNumber} 站${stop.alternate ? '備選' : ''}`;

interface PoiHealthSectionProps {
  read: TripPoiHealthRead;
  onRetry: () => void;
  stopLink: (stop: PoiHealthStop) => { to: string; state?: unknown };
}

export default function PoiHealthSection({ read, onRetry, stopLink }: PoiHealthSectionProps) {
  if (read.status === 'ready' && read.data.stopCount === 0 && read.data.items.length === 0) return null;
  return (
    <section className="tp-ai-health-poi tp-form-group" aria-labelledby="ai-health-poi-title" data-testid="ai-health-poi">
      <style>{STYLES}</style>
      <h2 id="ai-health-poi-title" className="tp-form-group-title">景點狀態</h2>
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
        <ul className="tp-form-group-card">
          {read.data.items.length === 0 ? (
            <li className="tp-form-line">
              <span className="tp-form-line-label">景點狀態看起來正常</span>
              <Icon name="check" />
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
      <span className="tp-form-line-label">
        <b>{item.name}</b>
        {detail && <small>{detail}</small>}
      </span>
      <span className="tp-ai-health-poi-tag" data-tone={item.status === 'closed' ? 'caramel' : undefined}>{POI_HEALTH_LABEL[item.status]}</span>
    </>
  );
  if (only) {
    return (
      <li>
        <Link className="tp-form-line" data-testid={`ai-health-poi-stop-${only.entryId}-${item.poiId}`} {...stopLink(only)}>
          {content}
          <span className="tp-form-line-chevron" aria-hidden="true"><Icon name="chevron-right" /></span>
        </Link>
      </li>
    );
  }
  return (
    <li>
      <div className="tp-form-line">{content}</div>
      {item.stops.map((stop) => (
        <Link
          key={stop.entryId}
          className="tp-form-line is-stop"
          data-testid={`ai-health-poi-stop-${stop.entryId}-${item.poiId}`}
          aria-label={`${item.name}，${stopLabel(stop)}`}
          {...stopLink(stop)}
        >
          <span className="tp-form-line-label">{stopLabel(stop)}</span>
          <span className="tp-form-line-chevron" aria-hidden="true"><Icon name="chevron-right" /></span>
        </Link>
      ))}
    </li>
  );
}
