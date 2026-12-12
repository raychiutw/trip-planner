/**
 * ConnectedAppsPage — V2-P5 user-side OAuth grant management
 *
 * Route: /settings/connected-apps
 * 列出 current user 授權的 OAuth client_apps 與 MCP OAuth client（CIMD）+ 撤銷功能。
 * 每列展開顯示存取範圍、行程範圍（只有 MCP client 有）與授權時間（#1776，簽核 prototype #1766 變體 A）。
 *
 * Auth required (依賴 /api/account/connected-apps requireSession)。
 *
 * 安全 UX：撤銷必須二次確認（modal）— 破壞性操作。
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useMyTrips, type MyTrip } from '../hooks/useMyTrips';
import { isWriteScope, scopeLabel } from '../lib/accessScopes';
import { routes } from '../lib/routes';
import type { components } from '../api/schema';
import { typedApi, unwrap } from '../lib/api/typed';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import ErrorBanner from '../components/shared/ErrorBanner';
import ConfirmModal from '../components/shared/ConfirmModal';
import AiAuthorizeCard from '../components/AiAuthorizeCard';

const SCOPED_STYLES = `
.tp-settings-shell {
  min-height: 100dvh; padding: 32px 16px 64px;
  background: var(--color-secondary);
}
.tp-settings-inner {
  max-width: 720px; margin: 0 auto;
}
/* page heading 改用統一 <TitleBar> + .tp-page-eyebrow / .tp-page-meta inline (2026-05-03 PageHeader 退役)。 */

.tp-section {
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  margin-bottom: 16px;
  overflow: hidden;
}
.tp-section-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--color-border);
  display: flex; align-items: center; justify-content: space-between;
}
.tp-section-header h2 {
  font-size: var(--font-size-headline); font-weight: 700;
  margin: 0;
}
.tp-section-count {
  font-size: var(--font-size-caption2); font-weight: 600;
  color: var(--color-muted);
  padding: 2px 8px;
  background: var(--color-tertiary);
  border-radius: var(--radius-full);
}
/* #1423：muted 疊 tertiary pill 只有深色不足（4.41）；淺色已過，維持 muted 的次要層級，只在深色提亮。 */
body.dark .tp-section-count { color: var(--color-foreground); }

.tp-app-row {
  display: flex; align-items: flex-start; gap: 16px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--color-border);
}
.tp-app-row:last-child { border-bottom: none; }
.tp-app-logo {
  width: 48px; height: 48px;
  border-radius: var(--radius-md);
  background: var(--color-accent-subtle);
  color: var(--color-accent);
  display: grid; place-items: center;
  font-weight: 700; font-size: var(--font-size-headline);
  flex-shrink: 0;
}
.tp-app-info { flex: 1; min-width: 0; }
.tp-app-name {
  font-size: var(--font-size-callout); font-weight: 700;
  margin-bottom: 2px;
}
.tp-app-desc {
  font-weight: 400; font-size: var(--font-size-caption); color: var(--color-muted);
}
/* #1776 變體 A：存取範圍／行程範圍／授權於 三欄說明清單 */
.tp-app-details {
  margin: 8px 0 0;
  display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 12px;
  font-size: var(--font-size-footnote);
}
.tp-app-details dt { color: var(--color-muted); white-space: nowrap; }
.tp-app-details dd { margin: 0; overflow-wrap: anywhere; }
.tp-app-scopes { display: flex; gap: 4px; flex-wrap: wrap; }
.tp-scope-pill {
  display: inline-flex; align-items: center;
  background: var(--color-tertiary); padding: 2px 6px;
  border-radius: var(--radius-xs);
  font-size: var(--font-size-caption2); font-weight: 600;
  color: var(--color-foreground);
}
.tp-scope-pill.is-write { background: var(--color-warning-bg); }
.tp-app-actions {
  display: flex; gap: 8px; flex-shrink: 0;
}

/* .tp-btn family 移到 css/tokens.css 共用。 */

.tp-empty {
  padding: 48px 24px; text-align: center;
}
.tp-empty-icon-circle {
  width: 56px; height: 56px;
  border-radius: var(--radius-full);
  background: var(--color-tertiary);
  color: var(--color-muted);
  display: grid; place-items: center;
  margin: 0 auto 16px;
}
.tp-empty-icon-circle svg { width: 28px; height: 28px; }
.tp-empty h3 {
  font-size: var(--font-size-headline); font-weight: 700;
  margin: 0 0 6px;
}
.tp-empty p {
  font-size: var(--font-size-footnote); color: var(--color-muted);
  margin: 0;
}

/* 2026-05-03 P3 confirm-modal cleanup: tp-modal-* CSS (backdrop / shell /
 * header / icon-circle / body / footer) 已退役。撤銷確認 dialog 改用
 * 標準化 <ConfirmModal>，視覺由 ConfirmModal SCOPED_STYLES 統一管。 */

.tp-loading, .tp-error-banner {
  padding: 32px; text-align: center;
  color: var(--color-muted);
}
.tp-error-banner { color: var(--color-destructive); }
`;

type ConnectedApp = components['schemas']['Account_ConnectedApp'];
type TripRange = NonNullable<ConnectedApp['trip_range']>;

/** 行程範圍文案：指定行程顯示名稱，不在自己行程清單（已退出／刪除，或清單還沒載入）的退回行程 id。 */
function tripRangeText(range: TripRange, trips: MyTrip[] | undefined): string {
  if (range.kind === 'all') return '全部行程';
  return range.tripIds
    .map((id) => {
      const trip = trips?.find((t) => t.tripId === id);
      return trip?.title || trip?.name || id;
    })
    .join('、');
}

export default function ConnectedAppsPage() {
  const { user } = useRequireAuth(); // V2 sole-auth: redirect to /login if no tripline_session
  const navigate = useNavigate();
  const { trips } = useMyTrips(user?.id);
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  async function load() {
    setError(null);
    try {
      const json = unwrap(await typedApi.get('/api/account/connected-apps'));
      setApps(json.apps);
    } catch (err) {
      setError(err instanceof Error ? '無法載入已連結的應用程式，請重新整理頁面。' : '網路連線失敗，請重新整理頁面。');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function confirmRevoke(clientId: string) {
    setRevokeError(null);
    setRevokeBusy(true);
    try {
      const result = unwrap(await typedApi.delete('/api/account/connected-apps/{client_id}', {
        path: { client_id: clientId },
      })) as { ok: boolean; revoked_client_id: string };
      if (result.ok !== true || result.revoked_client_id !== clientId) {
        throw new Error('Revoke not confirmed by server');
      }
      setApps((prev) => prev?.filter((a) => a.client_id !== clientId) ?? null);
      setRevokingId(null);
    } catch {
      setRevokeError('撤銷失敗，請重試。');
    } finally {
      setRevokeBusy(false);
    }
  }

  const target = apps?.find((a) => a.client_id === revokingId);

  return (
    <AppShell
      sidebar={<DesktopSidebarConnected />}
      bottomNav={<GlobalBottomNav authed={user !== null} />}
      main={<>
      <style>{SCOPED_STYLES}</style>
      <div className="tp-settings-shell" data-testid="connected-apps-page">
      <TitleBar title="已連結的應用程式" back={() => navigate('/account')} />
      <div className="tp-settings-inner">
        <p className="tp-page-eyebrow">設定</p>
        <p className="tp-page-meta">這些應用程式可以使用你的 Tripline 帳號。撤銷後該應用程式將立即失去存取權。只能帶固定 header 的工具（例如 MuseBot）改用<Link to={routes.accountAccessTokens()} style={{ color: 'inherit', textDecoration: 'underline' }} data-testid="connected-apps-access-tokens-link">存取權杖</Link>。</p>

        {/* Tripline AI 排程就地授權入口 —— 讓「行程已存在、只用 AI 聊天」的 owner 在設定頁
            也能授權（不只 NewTripPage / 聊天送出當下）。撤銷仍走下方應用列的「撤銷」。 */}
        <div style={{ marginBottom: 16 }}>
          <AiAuthorizeCard />
        </div>

        {error && <ErrorBanner message={error} testId="connected-apps-error" />}

        {apps === null && !error && (
          <div className="tp-loading" data-testid="connected-apps-loading">載入中…</div>
        )}

        {apps !== null && apps.length === 0 && (
          <div className="tp-section">
            <div className="tp-empty" data-testid="connected-apps-empty">
              <div className="tp-empty-icon-circle" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                </svg>
              </div>
              <h3>還沒有任何應用連結到你的帳號</h3>
              <p>當你第一次用「Sign in with Tripline」登入第三方應用程式時，會出現在這裡。</p>
            </div>
          </div>
        )}

        {apps !== null && apps.length > 0 && (
          <div className="tp-section">
            <div className="tp-section-header">
              <h2>授權中</h2>
              <span className="tp-section-count">{apps.length} 個</span>
            </div>
            {apps.map((app) => {
              const grantedAt = new Date(app.granted_at);
              const hasGrantTime = typeof app.granted_at === 'number' && Number.isFinite(grantedAt.getTime());
              return (
                <div className="tp-app-row" key={app.client_id} data-testid={`connected-apps-row-${app.client_id}`}>
                  <div className="tp-app-logo" aria-hidden="true">
                    {app.app_name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="tp-app-info">
                    <div className="tp-app-name">
                      {app.app_name}
                      {app.app_description && <> <span className="tp-app-desc">{app.app_description}</span></>}
                    </div>
                    <dl className="tp-app-details">
                      <dt>存取範圍</dt>
                      <dd className="tp-app-scopes">
                        {app.scopes.length > 0
                          ? app.scopes.map((s) => (
                            <span className={`tp-scope-pill${isWriteScope(s) ? ' is-write' : ''}`} key={s} title={s}>{scopeLabel(s)}</span>
                          ))
                          : <span>無</span>}
                      </dd>
                      {app.trip_range && (
                        <>
                          <dt>行程範圍</dt>
                          <dd>{tripRangeText(app.trip_range, trips)}</dd>
                        </>
                      )}
                      <dt>授權於</dt>
                      <dd>
                        {hasGrantTime ? (
                          <time dateTime={grantedAt.toISOString()}>
                            {grantedAt.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' })}
                          </time>
                        ) : '未知'}
                      </dd>
                    </dl>
                  </div>
                  <div className="tp-app-actions">
                    <button
                      className="tp-btn tp-btn-destructive"
                      onClick={() => { setRevokeError(null); setRevokingId(app.client_id); }}
                      data-testid={`connected-apps-revoke-${app.client_id}`}
                    >
                      撤銷
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      </div>

      {/* 2026-05-03 P3 confirm-modal cleanup: 取代手刻 tp-modal-backdrop。
        * ConfirmModal 提供 portal + ESC + focus trap + alertdialog a11y +
        * V2 Terracotta destructive 紅色 confirm button + body 自動 ESC dismiss。
        * 對齊 mockup S22 Dialogs system. e2e/unit testid 從 connected-apps-*-revoke
        * 改為 ConfirmModal 標準 testid (confirm-modal-confirm / -cancel)。 */}
      <ConfirmModal
        open={!!revokingId && !!target}
        title={target ? `撤銷 ${target.app_name} 的存取權？` : ''}
        message={target
          ? `撤銷後 ${target.app_name} 會立即失去${target.scopes.length ? `${target.scopes.map(scopeLabel).join('、')}的存取範圍` : '目前的所有授權'}。之後想再用，要在 ${target.app_name} 重新連結並同意。`
          : ''}
        warning={revokeError ?? undefined}
        confirmLabel="確認撤銷"
        cancelLabel="取消"
        busy={revokeBusy}
        onConfirm={() => { if (revokingId) confirmRevoke(revokingId); }}
        onCancel={() => { setRevokeError(null); setRevokingId(null); }}
      />
      </>}
    />
  );
}
