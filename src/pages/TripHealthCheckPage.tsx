/**
 * TripHealthCheckPage — 行程健檢
 *
 * Route: `/trip/:tripId/health`
 * 入口: TripCardMenu「行程健檢」/ TripPage ⋯ menu「行程健檢」
 *
 * 結果儲存：D1 `trip_health_reports` (per-trip latest, PRIMARY KEY trip_id)。
 * 命名：tp-ai-health-* CSS class，避開 v2.23.0 既有 TripHealthBanner（POI lifecycle）。
 *
 * v2.57.x：遷入 TripStackLayout（owner 2026-07-21「桌機三欄 shell panel 化」）——
 *   桌機：OperationShell bare panel 塞右欄，中欄行程詳情保留。
 *   手機：OperationShell 整頁（bottomNav prop 保留既有 GlobalBottomNav）。
 *   詳見 docs/design-sessions/2026-07-21-desktop-third-column-panelization.html。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import OperationShell from '../components/shell/OperationShell';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import Icon from '../components/shared/Icon';
import AskBotPanel from '../components/bot/AskBotPanel';
import PoiHealthSection, { POI_HEALTH_LABEL } from '../components/trip/PoiHealthSection';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import { formatBotAttribution } from '../lib/botAttribution';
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

const DIMENSION_LABEL: Record<Dimension, string> = {
  timing: '時間',
  distance: '移動',
  meals: '餐飲',
  sights: '景點',
  hotel: '住宿',
};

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

const SEVERITY_ORDER: Severity[] = ['high', 'medium', 'low'];

const SCOPED_STYLES = `
.tp-ai-health-shell {
  display: grid;
  grid-template-rows: auto 1fr auto;
  min-height: 100%;
  background: var(--color-background);
}
/* 2026-07-21 dark-mode elevation audit：桌機第三欄（TripStackLayout 右欄 bare panel）
 * 內比中欄內容再高一階 — 面板自己不透明背景需對齊 .app-shell-sheet 的
 * --color-tertiary，否則覆蓋掉那層 base（見 AppShell.tsx 註解）。手機整頁模式
 * （面板在 .app-shell-main 內）不受此 override 影響，維持原本 --color-background。 */
.app-shell-sheet .tp-ai-health-shell {
  background: var(--color-tertiary);
}
.tp-ai-health-body {
  padding: 16px;
  max-width: 720px;
  margin: 0 auto;
  width: 100%;
  box-sizing: border-box;
}
@media (min-width: 1024px) {
  .tp-ai-health-body { padding: 24px; max-width: 1040px; }
}
.tp-ai-health-hero {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 16px;
}
.tp-ai-health-hero .eyebrow {
  font-size: var(--font-size-eyebrow);
  line-height: 14px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-accent-text);
}
.tp-ai-health-hero h2 {
  margin: 0;
  font-size: var(--font-size-title2);
  line-height: 32px;
  font-weight: 700;
  color: var(--color-foreground);
}
@media (min-width: 1024px) {
  .tp-ai-health-hero h2 { font-size: var(--font-size-title); line-height: 36px; }
}
.tp-ai-health-hero .meta {
  font-size: var(--font-size-footnote);
  line-height: 20px;
  color: var(--color-muted);
}
.tp-ai-health-hero .meta.is-active { color: var(--color-accent); }

.tp-ai-health-poi-counts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.tp-ai-health-poi-tag {
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: var(--radius-full);
  background: var(--color-tertiary); color: var(--color-foreground);
  font-size: var(--font-size-caption); line-height: 16px; font-weight: 600;
}

/* Empty CTA */
.tp-ai-health-empty {
  display: grid;
  place-items: center;
  gap: 16px;
  padding: 40px 16px;
  text-align: center;
}
.tp-ai-health-empty .icon-bubble {
  width: 72px; height: 72px;
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground);
  border-radius: var(--radius-lg);
  display: grid; place-items: center;
}
.tp-ai-health-empty .icon-bubble .svg-icon {
  width: 32px; height: 32px;
}
.tp-ai-health-empty h2 {
  margin: 0;
  font-size: var(--font-size-headline);
  line-height: 24px;
  font-weight: 700;
}
.tp-ai-health-empty .sub {
  font-size: var(--font-size-footnote);
  line-height: 22px;
  color: var(--color-muted);
  max-width: 360px;
}
/* Severity counts */
.tp-ai-health-counts {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.tp-ai-health-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: var(--radius-full);
  font-size: var(--font-size-caption);
  line-height: 16px;
  font-weight: 600;
}
.tp-ai-health-count .dot {
  width: 6px; height: 6px;
  border-radius: var(--radius-full);
}
.tp-ai-health-count.is-high { background: var(--color-priority-high-bg); color: var(--color-priority-high-dot); }
.tp-ai-health-count.is-high .dot { background: var(--color-priority-high-dot); }
.tp-ai-health-count.is-medium { background: var(--color-priority-medium-bg); color: var(--color-priority-medium-dot); }
.tp-ai-health-count.is-medium .dot { background: var(--color-priority-medium-dot); }
.tp-ai-health-count.is-low { background: var(--color-priority-low-bg); color: var(--color-priority-low-dot); }
.tp-ai-health-count.is-low .dot { background: var(--color-priority-low-dot); }

/* Severity groups */
.tp-ai-health-group {
  margin-bottom: 20px;
}
.tp-ai-health-group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.tp-ai-health-group-head .pill {
  background: var(--color-tertiary);
  color: var(--color-muted);
  border-radius: var(--radius-full);
  padding: 2px 8px;
  font-size: var(--font-size-caption2);
  line-height: 14px;
  font-weight: 600;
}
.tp-ai-health-findings {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tp-ai-health-finding {
  display: grid;
  grid-template-columns: 6px 1fr;
  gap: 12px;
  padding: 12px;
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}
.tp-ai-health-finding .bar {
  border-radius: var(--radius-full);
}
.tp-ai-health-finding.is-high .bar { background: var(--color-priority-high-dot); }
.tp-ai-health-finding.is-medium .bar { background: var(--color-priority-medium-dot); }
.tp-ai-health-finding.is-low .bar { background: var(--color-priority-low-dot); }
.tp-ai-health-finding .body .head-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.tp-ai-health-finding .body .title {
  font-size: var(--font-size-footnote);
  line-height: 20px;
  font-weight: 700;
}
.tp-ai-health-finding .body .dimension-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: var(--radius-full);
  background: var(--color-tertiary);
  color: var(--color-muted);
  font-size: var(--font-size-caption2);
  line-height: 16px;
  font-weight: 600;
}
.tp-ai-health-finding .body .desc {
  font-size: var(--font-size-footnote);
  line-height: 20px;
  color: var(--color-muted);
  margin: 4px 0 8px;
}
.tp-ai-health-finding .body .suggestion {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px;
  align-items: baseline;
  padding: 8px 10px;
  margin: 4px 0 8px;
  background: var(--color-accent-subtle);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-footnote);
  line-height: 20px;
  color: var(--color-accent-deep);
}
.tp-ai-health-finding .body .suggestion .label {
  font-size: var(--font-size-caption2);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-accent);
  white-space: nowrap;
}
.tp-ai-health-finding .body .actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tp-ai-health-finding .body .action {
  background: transparent;
  border: 1px solid var(--color-border);
  color: var(--color-foreground);
  padding: 6px 12px;
  border-radius: var(--radius-full);
  font-size: var(--font-size-caption);
  line-height: 16px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: var(--spacing-tap-min);
}
.tp-ai-health-finding .body .action:hover {
  background: var(--color-hover);
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.tp-ai-health-finding .body .action.is-primary {
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground);
  border-color: var(--color-accent-fill);
}
.tp-ai-health-finding .body .action.is-primary:hover {
  background: var(--color-accent-deep);
  border-color: var(--color-accent-deep);
}

.tp-ai-health-notice {
  background: color-mix(in srgb, var(--color-tertiary-bg, var(--color-background)) 70%, transparent);
  border-left: 3px solid var(--color-accent);
  border-radius: var(--radius-md);
  padding: 12px 14px;
  margin-bottom: 16px;
  font-size: var(--font-size-footnote);
  line-height: 20px;
  color: var(--color-foreground);
}
.tp-ai-health-retry {
  display: block;
  min-height: var(--spacing-tap-min);
  margin-top: 8px;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: var(--color-accent-deep);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.tp-ai-health-retry:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }

/* Footnote */
.tp-ai-health-footnote {
  font-size: var(--font-size-caption2);
  line-height: 16px;
  color: var(--color-muted);
  margin-top: 16px;
  text-align: center;
}

/* Skeleton row */
.tp-ai-health-skel {
  background: linear-gradient(90deg, var(--color-tertiary) 25%, var(--color-secondary) 50%, var(--color-tertiary) 75%);
  background-size: 200% 100%;
  border-radius: var(--radius-sm);
  animation: tp-aih-shimmer 1.4s infinite;
}
@keyframes tp-aih-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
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
    navigate(`${routes.trip(tripId)}?day=${day}`);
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
  const counts: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
  for (const f of findings) counts[f.severity]++;
  const grouped: Record<Severity, Finding[]> = { high: [], medium: [], low: [] };
  for (const f of findings) grouped[f.severity].push(f);

  const hasResults = findings.length > 0;
  const hasNoIssues = !hasResults && visibleReport?.status === 'completed';
  const hasReport = hasResults || hasNoIssues;
  const reportTime = visibleReport?.generatedAt || visibleReport?.completedAt || visibleReport?.createdAt;
  const source = hasReport ? formatBotAttribution(visibleReport?.sourceBotName, reportTime) : null;

  const bodyContent = (
    <>
      <style>{SCOPED_STYLES}</style>

      <div className="tp-ai-health-body">
        {readStatus === 'error' && (
          <div className="tp-ai-health-notice" role="status" data-testid="ai-health-read-error">
            無法讀取最新的健檢報告；{hasReport ? '下方保留上次取得的報告。' : '請稍後再試。'}
            <button type="button" className="tp-ai-health-retry" onClick={() => void loadReport()}>
              重試讀取健檢報告
            </button>
          </div>
        )}
        <div className="tp-ai-health-hero">
          <div className="eyebrow">行程建議</div>
          {/* #1445 F11：頁面 h1 交給 OperationShell 的面板標題（手機）／中欄行程詳情（桌機），hero 降為 h2 */}
          <h2 data-testid="ai-health-title">{tripTitle}</h2>
          {initialLoading ? (
            <div className="meta">載入中…</div>
          ) : hasReport ? (
            <div className="meta">
              {source && <span data-testid="ai-health-source">{source}</span>}
              {hasResults ? ` · 共 ${findings.length} 項建議` : ''}
            </div>
          ) : readStatus === 'error' ? (
            <div className="meta">報告狀態待確認</div>
          ) : (
            <div className="meta">尚未有健檢報告</div>
          )}
          {poiHealth.status === 'ready' && poiHealth.data.closed + poiHealth.data.missing > 0 && (
            <div className="tp-ai-health-poi-counts" data-testid="ai-health-poi-counts">
              {(['closed', 'missing'] as const).map((status) => poiHealth.data[status] > 0 && (
                <span key={status} className="tp-ai-health-poi-tag">{POI_HEALTH_LABEL[status]} {poiHealth.data[status]}</span>
              ))}
            </div>
          )}
        </div>

        {canEdit && (
          <AskBotPanel
            command={`幫我健檢『${tripTitle}』`}
            hint="把這句話貼給你的 Bot，它會讀取行程、找出問題，並把報告寫回這裡。"
            testId="ai-health-ask-bot"
          />
        )}

        {initialLoading && (
          <div data-testid="ai-health-skeleton" aria-busy="true">
            <div className="tp-ai-health-skel" style={{ height: 16, width: '40%', marginBottom: 12 }} />
            <div className="tp-ai-health-skel" style={{ height: 64, marginBottom: 12 }} />
            <div className="tp-ai-health-skel" style={{ height: 64 }} />
          </div>
        )}

        {!initialLoading && readStatus === 'fresh' && !hasReport && (
          <div className="tp-ai-health-empty" data-testid="ai-health-empty">
            <div className="icon-bubble" aria-hidden="true">
              <Icon name="sparkle" />
            </div>
            {canEdit ? (
              <>
                <h2>尚未健檢過此行程</h2>
                <div className="sub">請你的 Bot 檢視整份行程，找出時間衝突、距離過遠、漏掉必排景點等問題，報告會顯示在這裡。</div>
              </>
            ) : (
              <h2>尚未有健檢報告</h2>
            )}
          </div>
        )}

        {hasNoIssues && (
          <div className="tp-ai-health-empty" data-testid="ai-health-noissues">
            <div className="icon-bubble" aria-hidden="true" style={{ background: 'var(--color-success)' }}>
              <Icon name="check" />
            </div>
            <h2>看起來沒有問題</h2>
            <div className="sub">健檢沒有找到需要修正的地方。行程安排良好！</div>
          </div>
        )}

        {hasResults && (
          <div className="tp-ai-health-results" data-testid="ai-health-results">
            <div className="tp-ai-health-counts">
              {SEVERITY_ORDER.map((sev) =>
                counts[sev] > 0 ? (
                  <span key={sev} className={`tp-ai-health-count is-${sev}`}>
                    <span className="dot" />
                    {severityLabel(sev)} {counts[sev]}
                  </span>
                ) : null,
              )}
            </div>

            {SEVERITY_ORDER.map((sev) => {
              if (grouped[sev].length === 0) return null;
              return (
                <section key={sev} className="tp-ai-health-group" data-testid={`ai-health-group-${sev}`}>
                  <div className="tp-ai-health-group-head">
                    <span className={`tp-ai-health-count is-${sev}`}>
                      <span className="dot" />
                      {severityHeading(sev)}
                    </span>
                    <span className="pill">{grouped[sev].length} 項</span>
                  </div>
                  <div className="tp-ai-health-findings">
                    {grouped[sev].map((f, idx) => (
                      <article
                        key={`${sev}-${idx}`}
                        className={`tp-ai-health-finding is-${sev}`}
                        data-testid={`ai-health-finding-${sev}-${idx}`}
                      >
                        <div className="bar" aria-hidden="true" />
                        <div className="body">
                          <div className="head-row">
                            <div className="title">{f.title}</div>
                            {f.dimension && (
                              <span
                                className="dimension-chip"
                                data-testid={`ai-health-finding-dimension-${sev}-${idx}`}
                              >
                                {DIMENSION_LABEL[f.dimension]}
                              </span>
                            )}
                          </div>
                          {f.description && <div className="desc">{f.description}</div>}
                          {f.suggestion && (
                            <div
                              className="suggestion"
                              data-testid={`ai-health-finding-suggestion-${sev}-${idx}`}
                            >
                              <span className="label">建議</span>
                              <span>{f.suggestion}</span>
                            </div>
                          )}
                          <div className="actions">
                            {typeof f.actionTarget?.entryId === 'number' && (
                              <button
                                type="button"
                                className="action is-primary"
                                onClick={() => goToEntry(f.actionTarget!.entryId!, f.actionTarget!.day)}
                                data-testid={`ai-health-finding-goto-entry-${sev}-${idx}`}
                              >
                                前往景點
                              </button>
                            )}
                            {typeof f.actionTarget?.day === 'number'
                              && typeof f.actionTarget?.entryId !== 'number' && (
                              <button
                                type="button"
                                className="action is-primary"
                                onClick={() => goToDay(f.actionTarget!.day!)}
                              >
                                前往 Day {f.actionTarget.day}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}

            <div className="tp-ai-health-footnote">僅供參考</div>
          </div>
        )}

        {!initialLoading && (
          <PoiHealthSection
            read={poiHealth}
            onRetry={() => void poiHealth.reload()}
            stopLink={(stop) => entryLink(stop.entryId, stop.dayNum)}
          />
        )}
      </div>
    </>
  );

  return (
    <OperationShell
      shellClassName="tp-ai-health-shell"
      testId="ai-health-page"
      title="行程健檢"
      back={handleBack}
      bottomNav={<GlobalBottomNav authed={user !== null} />}
    >
      {bodyContent}
    </OperationShell>
  );
}

function severityLabel(sev: Severity): string {
  return sev === 'high' ? '高' : sev === 'medium' ? '中' : '低';
}

function severityHeading(sev: Severity): string {
  return sev === 'high' ? '高優先' : sev === 'medium' ? '中等' : '低';
}
