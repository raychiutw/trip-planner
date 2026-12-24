/**
 * SessionsPage — V2-P6 multi-device session management UI
 *
 * Route: /settings/sessions
 * 配 mockup section 6「多裝置登入管理」。
 *
 * Features:
 *   - List user's active sessions (current marked highlighted)
 *   - 點一台裝置進入裝置詳情，在那裡登出它
 *   - 「登出其他所有裝置」mass revoke（除當前外），要輸入目前密碼
 *   - 異地裝置警示（不同 ip_hash_prefix → 警示樣式）— optional V2-P6 future
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { typedApiRaw } from '../lib/api/typed';
import { clearApiCache } from '../lib/logout';
import { fetchSessions, localDateTime, relativeTime, sessionName, type SessionRow } from '../lib/sessions';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import ThemeToggle from '../components/shared/ThemeToggle';
import ErrorBanner from '../components/shared/ErrorBanner';
import PageErrorState from '../components/shared/PageErrorState';
import Icon from '../components/shared/Icon';
import ToastContainer, { showToast } from '../components/shared/Toast';
import RevokeSessionsDialog from '../components/account/RevokeSessionsDialog';
import { writeAuthHint } from '../lib/authHint';

const SCOPED_STYLES = `
.tp-sessions-shell {
  min-height: 100dvh; padding: 32px 16px 64px;
  background: var(--color-background);
}
.tp-sessions-inner { max-width: 920px; margin: 0 auto; }

/* page heading 改用統一 <TitleBar> + .tp-page-eyebrow / .tp-page-meta inline (2026-05-03 PageHeader 退役)。 */

.tp-list {
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}
.tp-list > :first-child { border-top-left-radius: var(--radius-lg); border-top-right-radius: var(--radius-lg); }
.tp-list > :last-child { border-bottom-left-radius: var(--radius-lg); border-bottom-right-radius: var(--radius-lg); }
.tp-row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 16px;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--color-border);
}
.tp-row:last-child { border-bottom: none; }
.tp-row-header {
  background: var(--color-tertiary);
  font-size: var(--font-size-caption2);
  font-weight: 700; letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--color-muted);
}
.tp-row-link { color: inherit; text-decoration: none; }
.tp-row-link:focus-visible { position: relative; z-index: 1; outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-row-action { display: grid; color: var(--color-muted); }
.tp-row-action .svg-icon { width: 16px; height: 16px; }
@media (hover: hover) { .tp-row-link:hover { background: var(--color-hover); } }
.tp-row-current {
  background: var(--color-accent-bg);
}

.tp-device-info { display: flex; align-items: center; gap: 12px; }
.tp-device-icon {
  width: 36px; height: 36px;
  border-radius: var(--radius-md);
  background: var(--color-tertiary);
  color: var(--color-foreground);
  display: grid; place-items: center;
  flex-shrink: 0;
}
.tp-device-icon svg { width: 18px; height: 18px; }
.tp-device-icon-current {
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground);
}
.tp-device-meta { font-size: var(--font-size-subheadline); }
.tp-device-name { font-weight: 600; display: flex; align-items: center; gap: 8px; }
.tp-pill {
  display: inline-flex; padding: 2px 8px;
  border-radius: var(--radius-xs);
  font-size: var(--font-size-caption2);
  font-weight: 700; letter-spacing: 0.04em;
  text-transform: uppercase;
}
.tp-pill-current { background: var(--color-success-bg); color: var(--color-foreground); flex-shrink: 0; white-space: nowrap; }
.tp-device-detail {
  font-size: var(--font-size-caption); color: var(--color-muted);
  margin-top: 2px;
}

.tp-time { font-size: var(--font-size-footnote); color: var(--color-foreground); }
.tp-time-absolute { margin-top: 2px; color: var(--color-muted); font-size: var(--font-size-caption); font-variant-numeric: tabular-nums; }
@media (max-width: 760px) {
  .tp-sessions-shell { padding-bottom: 96px; }
  .tp-row:not(.tp-row-header) { grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
  .tp-row:not(.tp-row-header) .tp-time { grid-column: 1; grid-row: 2; margin-left: 48px; }
  .tp-row-action { grid-column: 2; grid-row: 1 / 3; }
  .tp-row-header { display: none; }
  .tp-row-header + .tp-row { border-top-left-radius: var(--radius-lg); border-top-right-radius: var(--radius-lg); }
  .tp-sessions-load-frame .tp-row-header { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  .tp-sessions-load-frame .tp-row-header div:last-child { display: none; }
  .tp-device-info { min-width: 0; }
  .tp-device-name, .tp-device-detail { overflow-wrap: anywhere; }
}

/* .tp-btn family 移到 css/tokens.css 共用。 */

.tp-sessions-error { margin-top: 16px; }
.tp-banner {
  display: flex; gap: 12px;
  padding: 14px 16px;
  border-radius: var(--radius-md);
  font-size: var(--font-size-subheadline); line-height: 1.5;
  margin-top: 16px;
}
/* 底是同色系淡底（tonal）→ 走 --color-accent-text（DESIGN.md §Color Approach 通則），不用 --color-accent。
 * 全 codebase 只有本檔 :330 真的 render 這個 class —— LoginPage / ResetPasswordPage 也各有
 * 一份同名規則但沒有對應 JSX，那兩份已在本次刪除（見 #1157）。 */
.tp-banner-info { background: var(--color-accent-bg); color: var(--color-accent-text); }
/* #1445 F1：banner 內的文字連結沿用 banner 的字色（accent-text，與底色成對）+ 底線。
 * 原本是瀏覽器預設藍 #0000EE，手動選「深色」（UA 仍是淺色 color-scheme）時疊深底只有 1.63:1。 */
.tp-banner-info a { color: inherit; font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
.tp-banner-error { background: var(--color-destructive-bg); color: var(--color-destructive); }
.tp-banner svg { flex-shrink: 0; width: 20px; height: 20px; margin-top: 1px; }

.tp-loading, .tp-empty {
  padding: 32px; text-align: center;
  color: var(--color-muted);
}
.tp-sessions-load-error { display: flex; justify-content: center; flex-wrap: wrap; gap: 12px; padding: 32px 24px; text-align: center; }
.tp-sessions-load-error-title { flex-basis: 100%; margin: 0; font-size: var(--font-size-headline); font-weight: 700; }
.tp-sessions-load-error-desc { flex-basis: 100%; margin: 0 0 4px; font-size: var(--font-size-footnote); color: var(--color-muted); }

/* PR-O 2026-04-26：登出區搬到頁面最下方（user 指示）+ 簡化為純 logout button。
 * 深淺模式 toggle 仍留在帳號頁但移到 logout 上方，跟 logout 共用同一容器。 */
.tp-account-footer {
  margin-top: 32px;
  padding: 20px;
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  display: flex; flex-direction: column; gap: 16px;
}
.tp-account-footer-row {
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; flex-wrap: wrap;
}
.tp-account-footer-label {
  font-size: var(--font-size-callout);
  font-weight: 600;
  color: var(--color-foreground);
}
`;

export default function SessionsPage() {
  useRequireAuth(); // V2 sole-auth: redirect to /login if no tripline_session
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useCurrentUser();
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 上一個失敗的動作；橫幅的「重試」重跑它
  const [retryAction, setRetryAction] = useState<(() => void) | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(false);
  const loadPending = useRef(false);
  const retryRequested = useRef(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const [revokeAllConfirmOpen, setRevokeAllConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function load() {
    if (loadPending.current) return;
    loadPending.current = true;
    setLoading(true);
    setError(null);
    try {
      setSessions(await fetchSessions());
      setLoadError(false);
      if (retryRequested.current) {
        retryRequested.current = false;
        requestAnimationFrame(() => {
          pageRef.current?.querySelector<HTMLButtonElement>('[data-testid="titlebar"] .tp-titlebar-back')?.focus();
        });
      }
    } catch {
      setSessions(null);
      setLoadError(true);
    } finally {
      loadPending.current = false;
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  // 登出此帳號。失敗時橫幅都帶「重試」（重跑同一個動作）；進行中 loggingOut 停用按鈕，不重複送出。
  async function logoutAccount() {
    if (loggingOut) return;
    setLoggingOut(true);
    setError(null);
    setRetryAction(null);
    const failed = (message: string) => { setError(message); setRetryAction(() => () => void logoutAccount()); };
    try {
      const response = await typedApiRaw.post('/api/oauth/logout');
      if (!response.ok) throw new Error('Logout failed');
      writeAuthHint(false);
      void clearApiCache();
      navigate('/login', { replace: true });
    } catch {
      // The server may have revoked the session even if its response was lost.
      try {
        const status = await typedApiRaw.get('/api/oauth/userinfo');
        if (status.status === 401) {
          writeAuthHint(false);
          navigate('/login', { replace: true });
          return;
        }
        if (status.ok) {
          failed('登出失敗，你目前仍保持登入。');
          return;
        }
      } catch {
        // The session result remains unknown until connectivity returns.
      }
      failed('無法確認登出結果，目前不確定是否仍登入。請檢查連線後再試。');
    } finally {
      setLoggingOut(false);
    }
  }

  const otherSessions = sessions?.filter((s) => !s.is_current) ?? [];

  return (
    <AppShell
      sidebar={<DesktopSidebarConnected />}
      bottomNav={<GlobalBottomNav authed={user !== null} />}
      main={<>
      <style>{SCOPED_STYLES}</style>
      <ToastContainer />
      <div className="tp-sessions-shell" data-testid="sessions-page" ref={pageRef}>
      <TitleBar
        title="登入裝置"
        back={() => navigate('/account')}
        backLabel="帳號"
        actions={otherSessions.length > 0 && (
          <button
            type="button"
            className="tp-titlebar-action"
            onClick={() => setRevokeAllConfirmOpen(true)}
            title="登出其他所有裝置"
            data-testid="sessions-revoke-all"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span className="tp-titlebar-action-label">登出其他所有裝置</span>
          </button>
        )}
      />
      <div className="tp-sessions-inner">
        <p className="tp-page-eyebrow">帳號</p>
        {user?.email && <p className="tp-page-meta" data-testid="sessions-user-email">{user.email}</p>}

        {sessions === null && !loadError && (
          <div className="tp-loading" data-testid="sessions-loading">載入中…</div>
        )}

        {loadError && (
          <div className="tp-list tp-sessions-load-frame">
            <div className="tp-row tp-row-header">
              <div>裝置</div><div>上次活動</div><div></div>
            </div>
            <PageErrorState
              className="tp-sessions-load-error"
              title="無法載入登入裝置"
              message="目前無法確認登入裝置；登入狀態尚未改變。"
              retryLabel={loading ? '載入中…' : '重新載入裝置'}
              onRetry={() => { retryRequested.current = true; void load(); }}
              testId="sessions-load-error"
            >
              <button type="button" className="tp-btn" onClick={() => navigate('/account')}>返回帳號</button>
            </PageErrorState>
          </div>
        )}

        {sessions !== null && sessions.length === 0 && (
          <div className="tp-list">
            <div className="tp-empty" data-testid="sessions-empty">
              目前沒有登入裝置紀錄。
            </div>
          </div>
        )}

        {sessions !== null && sessions.length > 0 && (
          <div className="tp-list">
            <div className="tp-row tp-row-header">
              <div>裝置</div>
              <div>上次活動</div>
              <div></div>
            </div>
            {sessions.map((s) => (
              <Link
                to={`${pathname.startsWith('/settings') ? '/settings' : '/account'}/sessions/${encodeURIComponent(s.sid)}`}
                className={`tp-row tp-row-link ${s.is_current ? 'tp-row-current' : ''}`}
                key={s.sid}
                data-testid={`sessions-row-${s.sid}`}
              >
                <div className="tp-device-info">
                  <div
                    className={`tp-device-icon ${s.is_current ? 'tp-device-icon-current' : ''}`}
                    aria-hidden="true"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <rect x="2" y="3" width="20" height="14" rx="2" />
                      <line x1="8" y1="21" x2="16" y2="21" />
                      <line x1="12" y1="17" x2="12" y2="21" />
                    </svg>
                  </div>
                  <div>
                    <div className="tp-device-name">
                      {sessionName(s)}
                      {s.is_current && (
                        <span className="tp-pill tp-pill-current">目前</span>
                      )}
                    </div>
                    <div className="tp-device-detail">
                      建立 {localDateTime(s.created_at)}
                      {s.ip_hash_prefix && (
                        <span title="IP 位址的雜湊前綴（privacy）— 同一網路下相同">
                          {' · 裝置 ID '}{s.ip_hash_prefix}…
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="tp-time">
                  <div>{relativeTime(s.last_seen_at)}</div>
                  <div className="tp-time-absolute">{localDateTime(s.last_seen_at)}</div>
                </div>
                <span className="tp-row-action" aria-hidden="true"><Icon name="chevron-right" /></span>
              </Link>
            ))}
          </div>
        )}

        {error && (
          <ErrorBanner
            className="tp-sessions-error"
            message={error}
            testId="sessions-error"
            action={retryAction ? { label: '重試', onClick: retryAction, disabled: loggingOut } : undefined}
          />
        )}

        <div className="tp-banner tp-banner-info">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <div>
            登出某裝置後，該裝置上的 Tripline 會立即跳回登入畫面。
            登入授權與存取權杖不受影響（請至 Bot 分頁的「<a href="/bot">我的 Bot</a>」管理）。
          </div>
        </div>

        {/* PR-O 2026-04-26：深淺模式 + 登出搬到頁面最下方（user 指示）。 */}
        <div className="tp-account-footer" data-testid="account-footer">
          <div className="tp-account-footer-row">
            <span className="tp-account-footer-label">深淺模式</span>
            <ThemeToggle testId="sessions-theme" />
          </div>
          {/* v2.33.46 round 7a security audit: 改 POST button — 之前 <a href>
              是 GET-trigger state-changing endpoint，任何 forum 內 <img src=
              "/api/oauth/logout"> 即可登出 victim (CSRF logout DoS)。對齊
              AccountPage 既有 POST pattern。 */}
          <button
            type="button"
            className="tp-account-logout-btn tp-btn tp-btn-destructive tp-btn-block"
            data-testid="sessions-logout"
            disabled={loggingOut}
            onClick={() => void logoutAccount()}
          >
            {loggingOut ? '登出中…' : '登出此帳號'}
          </button>
        </div>
      </div>
      </div>
      {revokeAllConfirmOpen && (
        <RevokeSessionsDialog
          onRevoked={() => {
            setRevokeAllConfirmOpen(false);
            setSessions((prev) => prev?.filter((s) => s.is_current) ?? null);
            showToast('已登出其他所有裝置', 'success');
          }}
          onCancel={() => setRevokeAllConfirmOpen(false)}
        />
      )}
      </>}
    />
  );
}
