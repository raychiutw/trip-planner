/**
 * McpConsent — MCP OAuth client 的兩步驟同意頁（#1775；owner 簽核 prototype #1766 變體 B）。
 *
 *   步驟 1：勾存取範圍。列出 api 的 scopes ∪ client 申請的 requested_scopes（含必要的「查看行程」，必勾不能取消）；
 *          預設勾選＝api 給的 scopes；會改動資料的範圍加標示。
 *   步驟 2：選行程範圍（全部行程／指定行程；指定時列出使用者的行程與角色）＋「你即將同意」摘要 → 同意。
 *
 * 頭部一律顯示回呼網址主機（MCP 規範要求）；回呼到 localhost 時加警示。拒絕＝POST deny，導回 client（error=access_denied）。
 * api 回 400（勾選不合規則）時授權請求沒被消耗：顯示 api 的訊息，使用者修正後可重送。
 * 流程（批准、拒絕、讀行程）在 hooks/useAuthorizeFlow，這裡只管勾選狀態與呈現。
 */
import { useEffect, useRef, useState } from 'react';
import ErrorBanner from '../shared/ErrorBanner';
import CheckRow, { CHECK_ROW_STYLES } from '../shared/CheckRow';
import type { McpRequestView, TripOption } from '../../hooks/useAuthorizeFlow';
import type { McpGrant } from '../../lib/auth/authorizeContract';
import { ACCESS_SCOPES, INTERSECTION_NOTE, REQUIRED_ACCESS_SCOPE, TRIP_ROLE_LABEL, isWriteScope, scopeDescription, scopeLabel, type AccessScope } from '../../lib/accessScopes';

const MAX_TRIPS = 50; // api 上限

const STYLES = `
.tp-mcp-card { width: 100%; background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 28px 24px; display: flex; flex-direction: column; gap: 18px; }
.tp-mcp-head { text-align: center; display: flex; flex-direction: column; gap: 6px; align-items: center; }
.tp-mcp-logo { width: 44px; height: 44px; border-radius: var(--radius-md); background: var(--color-accent-subtle); color: var(--color-accent-text); display: grid; place-items: center; font-weight: 700; flex-shrink: 0; }
.tp-mcp-eyebrow { font-size: var(--font-size-eyebrow); font-weight: 700; letter-spacing: .22em; color: var(--color-muted); }
.tp-mcp-title { margin: 0; font-size: var(--font-size-title2); font-weight: 700; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.tp-mcp-app { color: var(--color-accent-text); }
.tp-mcp-who { font-size: var(--font-size-footnote); color: var(--color-muted); overflow-wrap: anywhere; }
.tp-mcp-who strong { color: var(--color-foreground); font-weight: 600; }
.tp-mcp-who button { background: none; border: 0; padding: 0 2px; font: inherit; color: var(--color-accent-text); text-decoration: underline; cursor: pointer; min-height: var(--spacing-tap-min); }
.tp-mcp-h { margin: 0 0 6px; font-size: var(--font-size-callout); font-weight: 700; }
.tp-mcp-list { border: 1px solid var(--color-border); border-radius: var(--radius-lg); margin: 0; padding: 0; min-width: 0; }
.tp-mcp-list legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.tp-mcp-pill { display: inline-flex; align-items: center; background: var(--color-tertiary); color: var(--color-foreground); border-radius: var(--radius-xs); padding: 2px 6px; font-size: var(--font-size-caption2); font-weight: 600; white-space: nowrap; }
.tp-mcp-pill.write { background: var(--color-warning-bg); }
.tp-mcp-trips { padding: 0 16px 8px 48px; }
.tp-mcp-trips .tp-check { padding: 10px 0; border-radius: 0; }
.tp-mcp-info { font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; margin: 8px 0 0; }
.tp-mcp-warn { display: flex; gap: 10px; align-items: flex-start; border-radius: var(--radius-md); padding: 12px 14px; background: var(--color-warning-bg); color: var(--color-foreground); font-size: var(--font-size-footnote); line-height: 1.55; overflow-wrap: anywhere; }
.tp-mcp-warn b { display: block; font-size: var(--font-size-callout); margin-bottom: 2px; }
.tp-mcp-warn-icon { flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warning-deep, var(--color-warning)); color: var(--color-background); font-weight: 800; font-size: 0.8125rem; }
.tp-mcp-summary { display: flex; flex-direction: column; gap: 6px; font-size: var(--font-size-footnote); background: var(--color-tertiary); border-radius: var(--radius-md); padding: 12px 14px; overflow-wrap: anywhere; }
.tp-mcp-summary .muted { color: var(--color-muted); }
.tp-mcp-actions { display: flex; gap: 12px; }
.tp-mcp-actions .tp-btn { flex: 1; min-height: 48px; }
.tp-mcp-note { font-size: var(--font-size-footnote); color: var(--color-muted); text-align: center; margin: 0; }
`;

type TripsState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'ready'; trips: TripOption[] } | { kind: 'error' };

export interface McpConsentProps {
  appName: string;
  email: string;
  mcp: McpRequestView;
  busy: boolean;
  approveError?: string;
  onApprove: (grant: McpGrant) => void;
  onDeny: () => void;
  onSwitchAccount: () => void;
  loadTrips: () => Promise<TripOption[] | null>;
}

export default function McpConsent({ appName, email, mcp, busy, approveError, onApprove, onDeny, onSwitchAccount, loadTrips }: McpConsentProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [scopes, setScopes] = useState<AccessScope[]>(() => [...mcp.scopes]);
  const [rangeKind, setRangeKind] = useState<'all' | 'selected'>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [trips, setTrips] = useState<TripsState>({ kind: 'idle' });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepChanged = useRef(false);

  // 換步驟時把焦點移到該步驟的標題（螢幕閱讀器與鍵盤使用者才知道畫面換了）；初次載入不搶焦點
  useEffect(() => {
    if (stepChanged.current) headingRef.current?.focus();
  }, [step]);

  const goStep = (s: 1 | 2) => { stepChanged.current = true; setStep(s); };

  async function fetchTrips() {
    setTrips({ kind: 'loading' });
    const list = await loadTrips();
    setTrips(list ? { kind: 'ready', trips: list } : { kind: 'error' });
  }

  function chooseSelected() {
    setRangeKind('selected');
    if (trips.kind === 'idle' || trips.kind === 'error') void fetchTrips();
  }

  const toggleScope = (s: AccessScope) => {
    if (s === REQUIRED_ACCESS_SCOPE) return;
    setScopes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  };
  const toggleTrip = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const tripList = trips.kind === 'ready' ? trips.trips : [];
  // 依清單順序送出；清單裡已不存在的勾選不送
  const selectedIds = tripList.filter((t) => selected.includes(t.tripId)).map((t) => t.tripId);
  const tooMany = selectedIds.length > MAX_TRIPS;
  const canApprove = rangeKind === 'all' || (selectedIds.length > 0 && !tooMany);

  function approve() {
    if (!canApprove || busy) return;
    onApprove({
      scopes: ACCESS_SCOPES.filter((s) => scopes.includes(s)),
      trip_range: rangeKind === 'all' ? { kind: 'all' } : { kind: 'selected', tripIds: selectedIds },
    });
  }

  const scopeNames = ACCESS_SCOPES.filter((s) => scopes.includes(s)).map(scopeLabel).join('、');
  const tripSummary = rangeKind === 'all'
    ? '全部行程'
    : selectedIds.length === 0 ? '（尚未選擇）' : tripList.filter((t) => selectedIds.includes(t.tripId)).map((t) => t.name).join('、');

  return (
    <div className="tp-mcp-card" data-testid="authz-mcp-consent">
      <style>{STYLES + CHECK_ROW_STYLES}</style>
      <div className="tp-mcp-head">
        <div className="tp-mcp-logo" aria-hidden="true">{Array.from(appName)[0]?.toUpperCase()}</div>
        <div className="tp-mcp-eyebrow">步驟 {step}／2</div>
        <h1 className="tp-mcp-title" data-testid="authz-title"><span className="tp-mcp-app" data-testid="authz-app-name">{appName}</span> 想要存取你的 Tripline</h1>
        <div className="tp-mcp-who" data-testid="authz-account">
          以 {email || '此帳號'} 登入・<button type="button" onClick={onSwitchAccount} data-testid="authz-switch-account">不是你？</button>
        </div>
        <div className="tp-mcp-who" data-testid="authz-redirect-host">授權後會回到 <strong>{mcp.redirectHost}</strong></div>
      </div>

      {mcp.localhostRedirect && (
        <div className="tp-mcp-warn" data-testid="authz-localhost-warning">
          <span className="tp-mcp-warn-icon" aria-hidden="true">!</span>
          <div><b>回呼網址是本機（{mcp.redirectHost}）</b>只有在你自己的電腦上執行這個工具、而且是你剛剛發起的連線時才同意；任何程式都能冒用本機網址。</div>
        </div>
      )}

      {step === 1 ? (
        <div data-testid="authz-mcp-step1">
          <h2 className="tp-mcp-h" ref={headingRef} tabIndex={-1}>{appName} 可以做什麼？</h2>
          <fieldset className="tp-mcp-list">
            <legend>存取範圍</legend>
            {mcp.options.map((s) => {
              const required = s === REQUIRED_ACCESS_SCOPE;
              return (
                <CheckRow key={s} testId={`authz-scope-${s}`} checked={scopes.includes(s)} disabled={required} onChange={() => toggleScope(s)}
                  title={scopeLabel(s)} desc={scopeDescription(s)}
                  extra={<>{isWriteScope(s) && <span className="tp-mcp-pill write">會改動資料</span>}{required && <span className="tp-mcp-pill">必要</span>}</>} />
              );
            })}
          </fieldset>
          <p className="tp-mcp-info">已依 {appName} 的要求預設勾選，不想給的可以取消；「查看行程」是必要項目。</p>
        </div>
      ) : (
        <>
          <div data-testid="authz-mcp-step2">
            <h2 className="tp-mcp-h" ref={headingRef} tabIndex={-1}>{appName} 可以碰哪些行程？</h2>
            <fieldset className="tp-mcp-list">
              <legend>行程範圍</legend>
              <CheckRow type="radio" name="authz-trip-range" checked={rangeKind === 'all'} onChange={() => setRangeKind('all')}
                title="全部行程" desc="包含之後新建或加入的行程（每次請求時即時判定）" />
              <CheckRow type="radio" name="authz-trip-range" checked={rangeKind === 'selected'} onChange={chooseSelected}
                title="指定行程" desc="只有勾選的行程；之後新建的行程不會自動加入" />
              {rangeKind === 'selected' && (
                <div className="tp-mcp-trips" data-testid="authz-trip-list">
                  {trips.kind === 'loading' && <p className="tp-mcp-info" role="status">載入行程中…</p>}
                  {trips.kind === 'error' && (
                    <div>
                      <ErrorBanner message="無法載入你的行程，請再試一次。" testId="authz-trips-error" />
                      <button type="button" className="tp-btn" onClick={() => void fetchTrips()} style={{ marginTop: 8 }}>重試</button>
                    </div>
                  )}
                  {trips.kind === 'ready' && trips.trips.length === 0 && <p className="tp-mcp-info">你目前沒有任何行程，請改選「全部行程」。</p>}
                  {tripList.map((t) => (
                    <CheckRow key={t.tripId} testId={`authz-trip-${t.tripId}`} checked={selected.includes(t.tripId)} onChange={() => toggleTrip(t.tripId)}
                      title={t.name} extra={t.role ? <span className="tp-mcp-pill">{TRIP_ROLE_LABEL[t.role]}</span> : undefined}
                      desc={t.startDate || t.endDate ? [t.startDate, t.endDate].filter(Boolean).join(' – ') : undefined} />
                  ))}
                  {tooMany && <p className="tp-mcp-info" role="status">最多只能指定 {MAX_TRIPS} 個行程。</p>}
                </div>
              )}
            </fieldset>
          </div>
          <div className="tp-mcp-summary" data-testid="authz-mcp-summary">
            <b>你即將同意</b>
            <span data-testid="authz-summary-scopes">存取範圍：{scopeNames}</span>
            <span data-testid="authz-summary-trips">行程範圍：{tripSummary}</span>
            <span className="muted">{INTERSECTION_NOTE}</span>
          </div>
        </>
      )}

      {approveError && <ErrorBanner message={approveError} testId="authz-approve-error" />}

      {step === 1 ? (
        <div className="tp-mcp-actions">
          <button type="button" className="tp-btn" onClick={onDeny} disabled={busy} data-testid="authz-deny">拒絕</button>
          <button type="button" className="tp-btn tp-btn-primary" onClick={() => goStep(2)} disabled={busy} data-testid="authz-next">下一步</button>
        </div>
      ) : (
        <div className="tp-mcp-actions">
          <button type="button" className="tp-btn" onClick={() => goStep(1)} disabled={busy} data-testid="authz-back">上一步</button>
          <button type="button" className="tp-btn tp-btn-primary" onClick={approve} disabled={busy || !canApprove} data-testid="authz-approve">同意</button>
        </div>
      )}
      <p className="tp-mcp-note">可隨時在「帳號設定 → 已連結的應用程式」撤銷。</p>
    </div>
  );
}
