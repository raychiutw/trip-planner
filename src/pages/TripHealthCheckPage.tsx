/**
 * TripHealthCheckPage — 行程健檢（`/trip/:tripId/health`，主區整頁）
 *
 * 入口：行程卡與行程詳情的「…」→「健檢」。報告由使用者的 Bot 寫入（D1 `trip_health_reports`，每趟只留最新一份）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import BrandHero from '../components/shared/BrandHero';
import Icon from '../components/shared/Icon';
import { FormGroup, FormRow } from '../components/form/FormRows';
import AskBotPanel from '../components/bot/AskBotPanel';
import PoiHealthSection, { POI_HEALTH_LABEL } from '../components/trip/PoiHealthSection';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import { formatCheckedAt } from '../lib/botAttribution';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useNavigateBack } from '../hooks/useNavigateBack';
import { canEditTrip, useMyTrips } from '../hooks/useMyTrips';
import { useTripPoiHealth } from '../hooks/useTripPoiHealth';
import { routes } from '../lib/routes';

type Severity = 'high' | 'medium' | 'low';
type Dimension = 'timing' | 'distance' | 'meals' | 'sights' | 'hotel';

interface Finding {
  severity: Severity;
  title: string;
  description: string;
  /** v2.31.1 Phase 2: audit dimension chip — timing/distance/meals/sights/hotel */
  dimension?: Dimension;
  /** v2.31.1 Phase 2: 建議怎麼修 — 顯示在 description 下方 */
  suggestion?: string;
  // v2.31.14: backend response 經 deepCamel 是 camelCase（actionTarget / entryId）。
  // 早期 snake_case 寫法 `f.action_target?.entry_id` 永遠 undefined → 「前往景點」/
  // 「前往 Day」按鈕永不 render → user 看不到 finding 跳轉。Prod QA found，同 #573
  // EditTripPage camelCase 對齊 bug 家族。
  actionTarget?: { day?: number; entryId?: number };
}

const DIMENSIONS: readonly { key: Dimension; label: string }[] = [
  { key: 'timing', label: '時間' },
  { key: 'distance', label: '移動' },
  { key: 'meals', label: '餐飲' },
  { key: 'sights', label: '景點' },
  { key: 'hotel', label: '住宿' },
];

interface HealthReport {
  tripId: string;
  userId: string;
  status: string;
  findings: Finding[];
  createdAt: string;
  completedAt?: string | null;
  sourceBotName?: string | null;
  generatedAt?: string | null;
}

const SEVERITIES: readonly { key: Severity; label: string; note: string; icon: string }[] = [
  { key: 'high', label: '高優先', note: '會影響行程能不能成行', icon: 'warning' },
  { key: 'medium', label: '中等', note: '體驗會打折，建議調整', icon: 'exclamation' },
  { key: 'low', label: '低', note: '有空再看', icon: 'info-mark' },
];

const severityOf = (finding: Finding): Severity =>
  SEVERITIES.some((s) => s.key === finding.severity) ? finding.severity : 'medium';

const findingMeta = (finding: Finding) => [
  typeof finding.actionTarget?.day === 'number' && `Day ${finding.actionTarget.day}`,
  DIMENSIONS.find((d) => d.key === finding.dimension)?.label,
].filter(Boolean).join(' · ');

const SCOPED_STYLES = `
.tp-ai-health-shell { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; min-height: 100%; background: var(--color-background); }
.tp-ai-health-body {
  width: 100%; max-width: 680px; margin: 0 auto; box-sizing: border-box;
  padding: 8px 16px calc(24px + var(--nav-overlay-h, 0px));
}
.tp-ai-health-body .tp-brand-hero { margin: 0 0 22px; }
.tp-ai-health-poi-counts { display: flex; flex-wrap: wrap; gap: 8px; }
.tp-ai-health-summary { margin: 0 4px 16px; }
.tp-ai-health-summary h2 { margin: 0; font-size: var(--font-size-title); font-weight: 700; line-height: 1.2; letter-spacing: -0.01em; }
.tp-ai-health-summary p { margin: 2px 0 0; font-size: var(--font-size-subheadline); color: var(--color-muted); overflow-wrap: anywhere; }
[data-severity="high"] { --sev-solid: var(--color-destructive); --sev-on: var(--color-accent-foreground); --sev-bg: var(--color-destructive-bg); --sev-text: var(--color-destructive); }
[data-severity="medium"] { --sev-solid: var(--color-warning); --sev-on: var(--color-foreground); --sev-bg: var(--color-warning-bg); --sev-text: var(--color-warning-deep); }
[data-severity="low"] { --sev-solid: var(--color-success-deep); --sev-on: var(--color-accent-foreground); --sev-bg: var(--color-success-bg); --sev-text: var(--color-success-deep); }
body.dark [data-severity="medium"] { --sev-on: var(--color-accent-foreground); }
.tp-ai-health-icon { flex: none; align-self: flex-start; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--sev-solid); color: var(--sev-on); }
.tp-ai-health-icon .svg-icon { width: 20px; height: 20px; }
.tp-ai-health-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.5em), 1fr)); gap: 10px; margin-bottom: 22px; font-size: var(--font-size-subheadline); }
.tp-ai-health-tile { display: grid; gap: 8px; min-width: 0; padding: 12px; border: 0; border-radius: 22px; background: var(--sev-bg); color: var(--sev-text); font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
.tp-ai-health-tile-top { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.tp-ai-health-tile b { font-size: var(--font-size-title); line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--color-foreground); }
.tp-ai-health-tile[aria-pressed="true"] { background: var(--sev-solid); color: var(--sev-on); }
.tp-ai-health-tile[aria-pressed="true"] b { color: inherit; }
.tp-ai-health-tile[aria-pressed="true"] .tp-ai-health-icon { background: var(--sev-on); color: var(--sev-solid); }
.tp-ai-health-tile:disabled { cursor: default; }
.tp-ai-health-tile:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-ai-health-group { margin: 0 0 22px; }
.tp-ai-health-group h3 { margin: 0 6px 8px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; font-size: var(--font-size-title3); font-weight: 700; color: var(--sev-text); }
.tp-ai-health-group h3 small { font-size: var(--font-size-footnote); font-weight: 400; color: var(--color-muted); }
.tp-ai-health-group .tp-form-line { padding-block: 14px; }
.tp-ai-health-group .tp-form-group-card > * + *::before { left: 60px; }
.tp-ai-health-finding { display: grid; gap: 2px; }
.tp-ai-health-finding b { font-weight: 600; }
.tp-ai-health-finding > span { font-size: var(--font-size-subheadline); line-height: 1.45; color: var(--color-muted); }
.tp-ai-health-finding > .tp-ai-health-meta { font-size: var(--font-size-footnote); }
.tp-ai-health-finding > .tp-ai-health-suggestion { margin-top: 4px; color: var(--color-foreground); }
.tp-ai-health-suggestion b { margin-right: 6px; color: var(--sev-text); }
.tp-ai-health-ok { display: inline-flex; color: var(--color-accent-text); }
.tp-ai-health-ok .svg-icon { width: 20px; height: 20px; }
.tp-ai-health-empty { display: grid; justify-items: center; gap: 8px; padding: 40px 16px; text-align: center; }
.tp-ai-health-empty-icon { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 18px; background: var(--color-accent-bg); color: var(--color-accent-text); }
.tp-ai-health-empty-icon .svg-icon { width: 28px; height: 28px; }
.tp-ai-health-empty h2 { margin: 8px 0 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-ai-health-empty p { margin: 0 0 8px; max-width: 360px; font-size: var(--font-size-callout); line-height: 1.5; color: var(--color-muted); }
.tp-ai-health-notice { margin-bottom: 22px; padding: 14px 16px; border-radius: var(--radius-grouped); background: var(--color-secondary); font-size: var(--font-size-callout); line-height: 1.5; }
.tp-ai-health-notice .tp-btn { display: flex; margin-top: 12px; }
.tp-ai-health-skel { border-radius: var(--radius-grouped); background: var(--color-tertiary); animation: tp-skel-pulse 1.4s ease-in-out infinite alternate; }
@media (prefers-reduced-motion: reduce) { .tp-ai-health-skel { animation: none; } }
`;

interface TripSummary {
  id: string;
  title?: string;
}

export default function TripHealthCheckPage() {
  const auth = useRequireAuth();
  const { user } = useCurrentUser();
  const { tripId } = useParams<{ tripId: string }>();
  const { trips: myTrips } = useMyTrips(user?.id);
  const canEdit = canEditTrip(myTrips?.find((t) => t.tripId === tripId), user?.id);
  const navigate = useNavigate();
  const handleBack = useNavigateBack(tripId ? routes.tripsSelected(tripId) : routes.trips());

  const [trip, setTrip] = useState<TripSummary | null>(null);
  const [report, setReport] = useState<HealthReport | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [onlySeverity, setOnlySeverity] = useState<Severity | null>(null);
  const [readState, setReadState] = useState<{ tripId?: string; status: 'loading' | 'fresh' | 'error' }>({
    tripId, status: 'loading',
  });
  const currentTripRef = useRef(tripId);
  currentTripRef.current = tripId;
  const readRequestRef = useRef(0);
  const isAuthed = Boolean(auth.user);

  useEffect(() => {
    const request = readRequestRef;
    request.current++;
    setReport(null);
    setReadState({ tripId, status: 'loading' });
    setInitialLoading(true);
    setTrip(null);
    setOnlySeverity(null);
    return () => { request.current++; };
  }, [tripId]);

  const loadReport = useCallback(async () => {
    if (!tripId) return;
    const request = ++readRequestRef.current;
    try {
      const res = await typedApiRaw.get('/api/trips/{id}/health-check', { path: { id: tripId } });
      if (!res.ok) throw new Error(`load failed: ${res.status}`);
      const next = (jsonData(res) as { report: HealthReport | null }).report;
      if (request !== readRequestRef.current || currentTripRef.current !== tripId) return;
      if (next && next.tripId !== tripId) throw new Error('Wrong trip report');
      setReport(next);
      setReadState({ tripId, status: 'fresh' });
    } catch {
      if (request !== readRequestRef.current || currentTripRef.current !== tripId) return;
      setReadState({ tripId, status: 'error' });
    } finally {
      if (request === readRequestRef.current) setInitialLoading(false);
    }
  }, [tripId]);

  const poiHealth = useTripPoiHealth(tripId, isAuthed);

  useEffect(() => { if (isAuthed) void loadReport(); }, [isAuthed, loadReport]);

  useEffect(() => {
    if (!isAuthed || !tripId) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const tripRes = await typedApiRaw.get('/api/trips/{id}', { path: { id: tripId }, signal: ctrl.signal });
        if (ctrl.signal.aborted || !tripRes.ok) return;
        const tripData = jsonData(tripRes) as TripSummary;
        setTrip({ id: tripData.id, title: tripData.title });
      } catch {
        return;
      }
    })();
    return () => ctrl.abort();
  }, [isAuthed, tripId]);

  const goToDay = useCallback((day: number) => {
    if (!tripId) return;
    navigate(`${routes.tripsSelected(tripId)}#day${day}`, { state: { jumpToDay: true } });
  }, [navigate, tripId]);

  const entryLink = useCallback((entryId: number, dayNum?: number): { to: string; state?: unknown } => {
    if (canEdit) return { to: `/trip/${encodeURIComponent(tripId ?? '')}/stop/${entryId}/edit` };
    const focusDay = dayNum == null ? '' : `&focusDay=${dayNum}`;
    return {
      to: `${routes.tripsSelected(tripId ?? '')}&focus=${entryId}${focusDay}`,
      state: { scrollAnchor: `entry-${entryId}` },
    };
  }, [canEdit, tripId]);

  const goToEntry = useCallback((entryId: number, dayNum?: number) => {
    const { to, state } = entryLink(entryId, dayNum);
    if (state) navigate(to, { state });
    else navigate(to);
  }, [navigate, entryLink]);

  if (!auth.user || !tripId) {
    return null;
  }

  const tripTitle = trip?.id === tripId ? trip.title ?? '行程' : '行程';
  const visibleReport = report?.tripId === tripId ? report : null;
  const readStatus = readState.tripId === tripId ? readState.status : 'loading';
  const findings = visibleReport?.findings ?? [];
  const hasResults = findings.length > 0;
  const hasNoIssues = !hasResults && visibleReport?.status === 'completed';
  const hasReport = hasResults || hasNoIssues;
  const reportTime = visibleReport?.generatedAt || visibleReport?.completedAt || visibleReport?.createdAt;
  const source = hasReport ? formatCheckedAt(visibleReport?.sourceBotName, reportTime) : null;

  const poiAttention = poiHealth.status === 'ready' ? poiHealth.data.closed + poiHealth.data.missing : null;
  let resultTitle = '看起來沒有問題';
  if (hasResults) resultTitle = `${findings.length} 件事可以調整`;
  else if (poiAttention === null) resultTitle = '行程安排沒有建議';
  else if (poiAttention > 0) resultTitle = `${poiAttention} 個景點要留意`;
  const poiCounts = poiHealth.status === 'ready' && poiAttention !== 0 && (
    <div className="tp-ai-health-poi-counts" data-testid="ai-health-poi-counts">
      {(['closed', 'missing'] as const).map((status) => poiHealth.data[status] > 0 && (
        <span key={status} className="tp-ai-health-poi-tag">{POI_HEALTH_LABEL[status]} {poiHealth.data[status]}</span>
      ))}
    </div>
  );
  const groups = SEVERITIES.map((severity) => ({
    ...severity,
    findings: findings.filter((f) => severityOf(f) === severity.key),
  }));
  const shown = groups.find((g) => g.key === onlySeverity && g.findings.length > 0)?.key;
  const summary = (
    <>
      {source && <span data-testid="ai-health-source">{source}</span>}
      {poiHealth.status === 'ready' && `${source ? ' · ' : ''}${poiHealth.data.dayCount} 天、${poiHealth.data.stopCount} 個停留點`}
    </>
  );
  const poiSection = !initialLoading && (
    <PoiHealthSection
      read={poiHealth}
      onRetry={() => void poiHealth.reload()}
      stopLink={(stop) => entryLink(stop.entryId, stop.dayNum)}
    />
  );
  const askBot = canEdit && <AskBotPanel command={`幫我健檢『${tripTitle}』`} testId="ai-health-ask-bot" />;

  const main = (
    <div className="tp-ai-health-shell" data-testid="ai-health-page">
      <style>{SCOPED_STYLES}</style>
      <TitleBar title="行程健檢" back={handleBack} backLabel="行程" />
      <div className="tp-ai-health-body">
        {readStatus === 'error' && (
          <div className="tp-ai-health-notice" role="status" data-testid="ai-health-read-error">
            無法讀取最新的健檢報告；{hasReport ? '下方保留上次取得的報告。' : '請稍後再試。'}
            <button type="button" className="tp-btn tp-btn-inline" onClick={() => void loadReport()}>
              重試讀取健檢報告
            </button>
          </div>
        )}

        {initialLoading && (
          <div data-testid="ai-health-skeleton" role="status" aria-busy="true" aria-label="載入中">
            <div className="tp-ai-health-skel" style={{ height: 56, marginBottom: 16 }} />
            <div className="tp-ai-health-skel" style={{ height: 88, marginBottom: 22 }} />
            <div className="tp-ai-health-skel" style={{ height: 150, marginBottom: 22 }} />
          </div>
        )}

        {hasResults && (
          <div className="tp-ai-health-summary" data-testid="ai-health-summary">
            <h2>{resultTitle}</h2>
            <p>{summary}</p>
          </div>
        )}
        {hasNoIssues && (
          <BrandHero
            titleLevel={2}
            testId="ai-health-hero"
            eyebrow="檢查結果"
            eyebrowIcon="pulse"
            title={resultTitle}
            subtitle={summary}
            action={poiCounts || undefined}
          />
        )}

        {!initialLoading && !hasReport && (
          <div className="tp-ai-health-empty" data-testid={readStatus === 'fresh' ? 'ai-health-empty' : undefined}>
            {readStatus === 'fresh' && (
              <>
                <span className="tp-ai-health-empty-icon" aria-hidden="true"><Icon name="pulse" /></span>
                <h2>{canEdit ? '尚未健檢過此行程' : '尚未有健檢報告'}</h2>
                {canEdit && <p>請你的 Bot 檢視時間衝突、距離過遠、餐飲空窗與漏排行程，報告會顯示在這裡。</p>}
              </>
            )}
            {poiCounts}
          </div>
        )}

        {hasResults && (
          <div data-testid="ai-health-results">
            <div className="tp-ai-health-tiles" role="group" aria-label="依優先程度篩選">
              {groups.map((group) => (
                <button
                  key={group.key}
                  type="button"
                  className="tp-ai-health-tile"
                  data-severity={group.key}
                  aria-pressed={shown === group.key}
                  aria-label={`${group.label}，${group.findings.length} 件`}
                  disabled={group.findings.length === 0}
                  onClick={() => setOnlySeverity(shown === group.key ? null : group.key)}
                  data-testid={`ai-health-tile-${group.key}`}
                >
                  <span className="tp-ai-health-tile-top">
                    <span className="tp-ai-health-icon"><Icon name={group.icon} /></span>
                    <b>{group.findings.length}</b>
                  </span>
                  <span>{group.label}</span>
                </button>
              ))}
            </div>
            {groups.map((group) => group.findings.length > 0 && (!shown || shown === group.key) && (
              <section key={group.key} className="tp-ai-health-group" role="group" aria-labelledby={`ai-health-${group.key}`} data-severity={group.key} data-testid={`ai-health-group-${group.key}`}>
                <h3><span id={`ai-health-${group.key}`}>{group.label}</span><small>{group.note}</small></h3>
                <div className="tp-form-group-card">
                  {group.findings.map((f, idx) => {
                    const { day, entryId } = f.actionTarget ?? {};
                    let onPress: (() => void) | undefined;
                    let goto: string | undefined;
                    if (typeof entryId === 'number') {
                      onPress = () => goToEntry(entryId, day);
                      goto = '前往停留點';
                    } else if (typeof day === 'number') {
                      onPress = () => goToDay(day);
                      goto = `前往 Day ${day}`;
                    }
                    const meta = findingMeta(f);
                    return (
                      <FormRow
                        key={idx}
                        leading={<span className="tp-ai-health-icon" aria-hidden="true"><Icon name={group.icon} /></span>}
                        label={(
                          <span className="tp-ai-health-finding">
                            <b>{f.title}</b>
                            {meta && <span className="tp-ai-health-meta">{meta}</span>}
                            {f.description && <span>{f.description}</span>}
                            {f.suggestion && <span className="tp-ai-health-suggestion"><b>建議</b>{f.suggestion}</span>}
                            {goto && <span className="sr-only">{goto}</span>}
                          </span>
                        )}
                        onPress={onPress}
                        testId={`ai-health-finding-${group.key}-${idx}`}
                      />
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
        {hasNoIssues && (
          <div data-testid="ai-health-noissues">
            <FormGroup title="五個面向" testId="ai-health-clean">
              {DIMENSIONS.map((dimension) => (
                <FormRow key={dimension.key} label={dimension.label} accessory={<span className="tp-ai-health-ok" role="img" aria-label="沒有問題"><Icon name="check" /></span>} />
              ))}
            </FormGroup>
          </div>
        )}
        {!hasReport && !initialLoading && askBot}

        {poiSection}
        {hasReport && askBot}
      </div>
    </div>
  );

  return <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={user !== null} />} />;
}
