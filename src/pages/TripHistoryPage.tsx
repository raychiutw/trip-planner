import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import OperationShell from '../components/shell/OperationShell';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import { FormGroup, FormRow } from '../components/form/FormRows';
import Icon from '../components/shared/Icon';
import PageErrorState from '../components/shared/PageErrorState';
import { useNavigateBack } from '../hooks/useNavigateBack';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { typedApiRaw } from '../lib/api/typed';
import { routes } from '../lib/routes';
import { AUDIT_LIMIT, auditActor, auditLines, auditTitle, groupAuditByDay, type TripAuditEntry } from '../lib/tripAudit';

const SCOPED_STYLES = `
.tp-history-shell { min-height: 100%; background: var(--color-background); }
.tp-history-body { max-width: 720px; margin: 0 auto; padding: 12px 16px calc(24px + var(--nav-overlay-h, 0px)); }
.tp-history-body .tp-form-line-value { flex: none; white-space: nowrap; font-variant-numeric: tabular-nums; }
.tp-history-lines { display: block; }
.tp-history-limit { margin: 0 16px; font-size: var(--font-size-footnote); color: var(--color-muted); }
.tp-history-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px 24px; text-align: center; }
.tp-history-state h3 { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-history-state p { margin: 0; color: var(--color-muted); font-size: var(--font-size-callout); line-height: 1.55; }
.tp-history-state-icon { display: grid; place-items: center; width: 76px; height: 76px; margin-bottom: 10px; border-radius: 24px; background: var(--color-accent-bg); color: var(--color-accent-text); }
.tp-history-state-icon .svg-icon { width: 34px; height: 34px; }
.tp-history-skel { height: 72px; margin-bottom: 12px; border-radius: var(--radius-grouped); background: var(--color-tertiary); animation: tp-skel-pulse 1.4s ease-in-out infinite alternate; }
@media (prefers-reduced-motion: reduce) { .tp-history-skel { animation: none; } }
`;

type State =
  | { status: 'loading' | 'failed' | 'forbidden' }
  | { status: 'ready'; entries: TripAuditEntry[] };

function HistoryState({ icon, title, text, testId }: { icon: string; title: string; text?: string; testId: string }) {
  return (
    <div className="tp-history-state" data-testid={testId}>
      <span className="tp-history-state-icon" aria-hidden="true"><Icon name={icon} /></span>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
    </div>
  );
}

export default function TripHistoryPage() {
  const { user } = useRequireAuth();
  const { tripId } = useParams<{ tripId: string }>();
  const handleBack = useNavigateBack(tripId ? routes.tripsSelected(tripId) : routes.trips());
  const [state, setState] = useState<State>({ status: 'loading' });
  const requestRef = useRef(0);
  const isAuthed = Boolean(user);

  const load = useCallback(async () => {
    if (!tripId) return;
    const request = ++requestRef.current;
    setState({ status: 'loading' });
    let next: State = { status: 'failed' };
    try {
      const res = await typedApiRaw.get('/api/trips/{id}/audit', { path: { id: tripId }, query: { limit: AUDIT_LIMIT } });
      if (res.status === 403) next = { status: 'forbidden' };
      else if (res.ok && Array.isArray(res.data)) next = { status: 'ready', entries: res.data };
    } catch {
      next = { status: 'failed' };
    }
    if (request === requestRef.current) setState(next);
  }, [tripId]);

  useEffect(() => {
    if (!isAuthed) return;
    void load();
    const request = requestRef;
    return () => { request.current++; };
  }, [isAuthed, load]);

  if (!user || !tripId) return null;

  return (
    <OperationShell
      shellClassName="tp-history-shell"
      scopedStyles={SCOPED_STYLES}
      testId="trip-history-page"
      title="異動紀錄"
      back={handleBack}
      bottomNav={<GlobalBottomNav authed />}
    >
      <div className="tp-history-body">
        {state.status === 'loading' && (
          <div role="status" aria-label="正在載入異動紀錄" data-testid="trip-history-loading">
            {[0, 1, 2].map((i) => <div key={i} className="tp-history-skel" />)}
          </div>
        )}
        {state.status === 'failed' && (
          <PageErrorState title="無法載入異動紀錄" message="載入異動紀錄失敗，請稍後再試" onRetry={() => void load()} testId="trip-history-error" />
        )}
        {state.status === 'forbidden' && (
          <HistoryState icon="user" title="沒有權限查看異動紀錄" text="擁有者與共編成員才能查看。" testId="trip-history-forbidden" />
        )}
        {state.status === 'ready' && state.entries.length === 0 && (
          <HistoryState icon="clock" title="尚無異動紀錄" testId="trip-history-empty" />
        )}
        {state.status === 'ready' && state.entries.length > 0 && (
          <>
            {groupAuditByDay(state.entries).map((day) => (
              <FormGroup key={day.rows[0]!.entry.id} title={day.title}>
                {day.rows.map(({ entry, time }) => (
                  <FormRow
                    key={entry.id}
                    label={<b>{auditTitle(entry)}</b>}
                    detail={(
                      <>
                        <span className="tp-history-lines">{auditActor(entry.changedBy)}</span>
                        {auditLines(entry).map((line, i) => <span key={i} className="tp-history-lines">{line}</span>)}
                      </>
                    )}
                    value={time}
                    testId={`trip-history-row-${entry.id}`}
                  />
                ))}
              </FormGroup>
            ))}
            <p className="tp-history-limit">顯示最近最多 {AUDIT_LIMIT} 筆異動</p>
          </>
        )}
      </div>
    </OperationShell>
  );
}
