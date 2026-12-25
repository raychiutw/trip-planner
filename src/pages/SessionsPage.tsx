/**
 * SessionsPage — V2-P6 multi-device session management UI
 *
 * Route: /settings/sessions
 * 配 mockup section 6「多裝置登入管理」。
 *
 * Features:
 *   - List user's active sessions (current marked 目前裝置)
 *   - 點一台裝置進入裝置詳情，在那裡登出它
 *   - 「登出其他所有裝置」mass revoke（除當前外），要輸入目前密碼
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { typedApiRaw } from '../lib/api/typed';
import { clearApiCache } from '../lib/logout';
import { accountTime, fetchSessions, sessionName, type SessionRow } from '../lib/sessions';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import ErrorBanner from '../components/shared/ErrorBanner';
import PageErrorState from '../components/shared/PageErrorState';
import { FormGroup, FormRow } from '../components/form/FormRows';
import Icon from '../components/shared/Icon';
import ToastContainer, { showToast } from '../components/shared/Toast';
import RevokeSessionsDialog from '../components/account/RevokeSessionsDialog';
import { writeAuthHint } from '../lib/authHint';

const SCOPED_STYLES = `
.tp-sessions-shell { min-height: 100dvh; padding-bottom: 96px; background: var(--color-background); }
.tp-sessions-inner { max-width: 560px; margin: 0 auto; padding: 16px; }
.tp-sessions-email { margin: 0 16px 16px; font-size: var(--font-size-footnote); color: var(--color-muted); overflow-wrap: anywhere; }
.tp-sessions-row { text-decoration: none; }
.tp-sessions-row:focus-visible { z-index: 1; outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
@media (hover: hover) { .tp-sessions-row:hover { background: var(--color-hover); } }
.tp-sessions-current {
  flex: none; padding: 3px 10px;
  border-radius: var(--radius-full);
  background: var(--color-accent-bg); color: var(--color-selected-fg);
  font-size: var(--font-size-footnote); font-weight: 600;
}
.tp-sessions-error { margin: 0 0 22px; }
.tp-sessions-skel { height: 176px; margin: 0 0 22px; border-radius: var(--radius-grouped); background: var(--color-tertiary); }
`;

const timesOf = (s: SessionRow) => [
  s.last_seen_at && `最近活動：${accountTime(s.last_seen_at)}`,
  s.created_at && `首次登入：${accountTime(s.created_at)}`,
].filter(Boolean);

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
      <TitleBar title="登入裝置" back={() => navigate('/account')} backLabel="帳號" />
      <div className="tp-sessions-inner">
        {user?.email && <p className="tp-sessions-email" data-testid="sessions-user-email">{user.email}</p>}

        {sessions === null && !loadError && (
          <div className="tp-sessions-skel" role="status" aria-label="正在載入登入裝置" data-testid="sessions-loading" />
        )}

        {loadError && (
          <PageErrorState
            title="無法載入登入裝置"
            message="目前無法確認登入裝置；登入狀態尚未改變。"
            retryLabel={loading ? '載入中…' : '重新載入裝置'}
            onRetry={() => { retryRequested.current = true; void load(); }}
            testId="sessions-load-error"
          >
            <button type="button" className="tp-btn" onClick={() => navigate('/account')}>返回帳號</button>
          </PageErrorState>
        )}

        {sessions !== null && (
          <FormGroup testId="sessions-list">
            {sessions.length === 0 && <p className="tp-form-status" data-testid="sessions-empty">目前沒有登入裝置紀錄。</p>}
            {sessions.map((s) => (
              <Link
                to={`${pathname.startsWith('/settings') ? '/settings' : '/account'}/sessions/${encodeURIComponent(s.sid)}`}
                className="tp-form-line tp-sessions-row"
                key={s.sid}
                data-testid={`sessions-row-${s.sid}`}
              >
                <span className="tp-form-line-icon" aria-hidden="true"><Icon name={s.is_current ? 'device' : 'laptop'} /></span>
                <span className="tp-form-line-label">
                  {sessionName(s)}
                  {timesOf(s).length === 0 && <small>沒有活動時間</small>}
                  {timesOf(s).map((time) => <small key={time}>{time}</small>)}
                </span>
                {s.is_current
                  ? <span className="tp-sessions-current">目前裝置</span>
                  : <span className="tp-form-line-chevron" aria-hidden="true"><Icon name="chevron-right" /></span>}
              </Link>
            ))}
          </FormGroup>
        )}

        {otherSessions.length > 0 && (
          <FormGroup>
            <FormRow label="登出其他所有裝置" action danger onPress={() => setRevokeAllConfirmOpen(true)} testId="sessions-revoke-all" />
          </FormGroup>
        )}

        <FormGroup title="第三方工具不受影響" note="登出裝置只會移除瀏覽器或手機的登入狀態；接上的 Bot 請到 Bot 分頁的「我的 Bot」管理。">
          <Link to="/bot" className="tp-form-line tp-sessions-row">
            <span className="tp-form-line-label">前往我的 Bot</span>
            <span className="tp-form-line-chevron" aria-hidden="true"><Icon name="chevron-right" /></span>
          </Link>
        </FormGroup>

        {error && (
          <ErrorBanner
            className="tp-sessions-error"
            message={error}
            testId="sessions-error"
            action={retryAction ? { label: '重試', onClick: retryAction, disabled: loggingOut } : undefined}
          />
        )}

        <FormGroup>
          <FormRow label={loggingOut ? '登出中…' : '登出此帳號'} action danger disabled={loggingOut} onPress={() => void logoutAccount()} testId="sessions-logout" />
        </FormGroup>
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
