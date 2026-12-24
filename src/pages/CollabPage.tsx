/**
 * CollabPage — 共編 `/trip/:tripId/collab`：主區整頁（#1922），手機從右推入。
 */
import { useNavigate, useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { typedApi, unwrap } from '../lib/api/typed';
import type { CollabRole } from '../types/api';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import TitleBar from '../components/shell/TitleBar';
import { FormGroup, FormRow } from '../components/form/FormRows';
import { routes } from '../lib/routes';
import CollabPanel from '../components/trip/CollabPanel';
import ToastContainer from '../components/shared/Toast';
import PageErrorState from '../components/shared/PageErrorState';

const SCOPED_STYLES = `
.tp-collab-shell { min-height: 100dvh; background: var(--color-background); }
.tp-collab-inner { max-width: 640px; margin: 0 auto; padding: 16px 16px calc(24px + var(--nav-overlay-h, 0px)); }
.tp-collab-trip { margin: 0 16px 4px; font-size: var(--font-size-headline); font-weight: 600; color: var(--color-foreground); overflow-wrap: anywhere; }
.tp-collab-ability { margin: 0 16px 22px; font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-muted); }
.tp-collab-inner .tp-select--menu { flex-shrink: 0; }
`;

interface TripMeta {
  tripId: string;
  title?: string | null;
  name?: string | null;
  role: CollabRole;
}

const ABILITY: Record<CollabRole, string> = {
  owner: '你是擁有者，可以邀請、變更角色與移除成員。',
  member: '你是共編成員，可以檢視與編輯此行程。只有擁有者能管理邀請與成員。',
  viewer: '你是檢視成員，只能檢視此行程。只有擁有者能管理邀請與成員。',
};

export default function CollabPage() {
  const auth = useRequireAuth();
  useReturnFocus();
  const { tripId } = useParams<{ tripId: string }>();
  const navigate = useNavigate();

  const [tripResult, setTripResult] = useState<{ tripId: string; trip?: TripMeta; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!auth.user || !tripId) return;
    let cancelled = false;
    setTripResult(null);
    // /my-trips contains both the trip's display name and this user's authoritative role.
    typedApi.get('/api/my-trips')
      .then((res) => {
        const trips: unknown = unwrap(res);
        if (cancelled) return;
        const trip = Array.isArray(trips) ? (trips as TripMeta[]).find((item) => item.tripId === tripId) : undefined;
        setTripResult((trip?.role === 'owner' || trip?.role === 'member' || trip?.role === 'viewer') && (trip.title || trip.name)
          ? { tripId, trip }
          : { tripId, error: '無法確認此行程或你的權限，請返回行程清單後重試。' });
      })
      .catch(() => {
        if (!cancelled) setTripResult({ tripId, error: '無法確認要管理的行程，請重試。' });
      });
    return () => { cancelled = true; };
  }, [auth.user, tripId, retry]);

  // v2.33.139: 拔 history.back 改 explicit URL (對齊 useNavigateBack hook
  // 的新行為)。回 trip detail（/trips?selected=:id）或 /trips fallback。
  const handleBack = () => {
    if (tripId) {
      navigate(`/trips?selected=${encodeURIComponent(tripId)}`);
    } else {
      navigate('/trips');
    }
  };

  if (!auth.user) return null;

  const current = tripResult?.tripId === tripId ? tripResult : null;
  const trip = current?.trip;
  const tripName = trip?.title || trip?.name;

  return (
    <>
      <style>{SCOPED_STYLES}</style>
      <ToastContainer />
      <AppShell
        sidebar={<DesktopSidebarConnected />}
        bottomNav={<GlobalBottomNav authed />}
        main={(
          <div className="tp-collab-shell" data-testid="collab-page">
            <TitleBar title="共編" back={handleBack} backLabel="行程" />
            <div className="tp-collab-inner">
              {!tripId && <p className="tp-form-status">無效的行程 ID</p>}
              {tripName && <h2 className="tp-collab-trip">{tripName}</h2>}
              {trip && <p className="tp-collab-ability">{ABILITY[trip.role]}</p>}
              {tripId && !current && <p className="tp-form-status" role="status">正在確認行程…</p>}
              {current?.error && (
                <PageErrorState
                  title="無法確認行程"
                  message={`${current.error}（ID：${tripId}）`}
                  onRetry={() => setRetry((value) => value + 1)}
                  testId="collab-page-error"
                />
              )}
              {tripId && trip?.role === 'owner' && <CollabPanel tripId={tripId} myEmail={auth.user.email} />}
              {tripId && trip && trip.role !== 'viewer' && (
                <FormGroup>
                  <FormRow label="分享連結" onPress={() => navigate(routes.tripShare(tripId), { state: { depth: 2 } })} testId="collab-share" />
                </FormGroup>
              )}
            </div>
          </div>
        )}
      />
    </>
  );
}
