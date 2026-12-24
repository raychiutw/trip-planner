/** 裝置詳情（#1928）：`/account/sessions/:sid` 與 `/settings/sessions/:sid`。api 沒有單筆讀取，從清單找這一台。 */
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import EmptyState from '../components/shared/EmptyState';
import PageErrorState from '../components/shared/PageErrorState';
import ToastContainer, { showToast } from '../components/shared/Toast';
import { FormGroup, FormRow } from '../components/form/FormRows';
import RevokeSessionsDialog from '../components/account/RevokeSessionsDialog';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { fetchSessions, localDateTime, relativeTime, sessionName, type SessionRow } from '../lib/sessions';

const SCOPED_STYLES = `
.tp-session-shell { min-height: 100dvh; padding-bottom: 96px; background: var(--color-background); }
.tp-session-inner { max-width: 560px; margin: 0 auto; padding: 16px; }
.tp-session-skel { height: 176px; border-radius: var(--radius-lg); background: var(--color-tertiary); }
`;

type State = { status: 'loading' | 'failed' | 'gone' } | { status: 'ready'; session: SessionRow };

export default function SessionDetailPage() {
  const { user } = useRequireAuth();
  const { sid = '' } = useParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const listPath = pathname.startsWith('/settings') ? '/settings/sessions' : '/account/sessions';
  const [state, setState] = useState<State>({ status: 'loading' });
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const session = (await fetchSessions()).find((s) => s.sid === sid);
      setState(session ? { status: 'ready', session } : { status: 'gone' });
    } catch {
      setState({ status: 'failed' });
    }
  }, [sid]);

  useEffect(() => { void load(); }, [load]);

  const session = state.status === 'ready' ? state.session : null;

  return (
    <AppShell
      sidebar={<DesktopSidebarConnected />}
      bottomNav={<GlobalBottomNav authed={user !== null} />}
      main={(
        <>
          <style>{SCOPED_STYLES}</style>
          <ToastContainer />
          <div className="tp-session-shell" data-testid="session-detail-page">
            <TitleBar title="裝置詳情" back={() => navigate(listPath)} backLabel="登入裝置" />
            <div className="tp-session-inner">
              {state.status === 'loading' && <div className="tp-session-skel" role="status" aria-label="正在載入裝置" />}
              {state.status === 'failed' && (
                <PageErrorState title="無法載入裝置" message="目前無法確認登入裝置；登入狀態尚未改變。" onRetry={() => void load()} testId="session-detail-error" />
              )}
              {state.status === 'gone' && (
                <EmptyState
                  title="這台裝置已經登出"
                  message="它的登入狀態已經移除，要重新登入才能使用。"
                  ctaLabel="回到登入裝置"
                  onCta={() => navigate(listPath, { replace: true })}
                  testId="session-detail-gone"
                />
              )}
              {session && (
                <>
                  <FormGroup testId="session-detail-card">
                    <FormRow label={<b>{sessionName(session)}</b>} value={session.is_current ? '目前裝置' : undefined} />
                    {session.last_seen_at && (
                      <FormRow label="最近活動" detail={relativeTime(session.last_seen_at) ?? undefined} value={localDateTime(session.last_seen_at)} />
                    )}
                    {session.created_at && session.created_at !== session.last_seen_at && (
                      <FormRow label="首次登入" value={localDateTime(session.created_at)} />
                    )}
                    {session.ip_hash_prefix && <FormRow label="安全識別碼" value={session.ip_hash_prefix} />}
                  </FormGroup>
                  {!session.is_current && (
                    <FormGroup>
                      <FormRow label="登出此裝置" action danger onPress={() => setConfirming(true)} testId="session-detail-revoke" />
                    </FormGroup>
                  )}
                </>
              )}
            </div>
          </div>
          {confirming && session && (
            <RevokeSessionsDialog
              device={{ sid: session.sid, name: sessionName(session) }}
              onRevoked={() => { showToast('已登出該裝置', 'success'); navigate(listPath, { replace: true }); }}
              onGone={() => { setConfirming(false); setState({ status: 'gone' }); }}
              onCancel={() => setConfirming(false)}
            />
          )}
        </>
      )}
    />
  );
}
