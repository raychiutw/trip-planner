/**
 * DesktopSidebarConnected — auto-fetch 行程清單。
 *
 * Connected variant：useTripSelection 填 `trips` 與
 * ActiveTripContext 偏好；明確 URL（/trips?selected=<id> 或 /trip/:id）優先標示。
 *
 * Pure <DesktopSidebar/>（prop-driven）保留給測試 / explicit override。
 *
 * Loading state：trips 還沒 resolve 時保持 neutral skeleton，避免清單 flicker。
 */
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import DesktopSidebar, { type DesktopSidebarProps, type SidebarTripMenu } from './DesktopSidebar';
import { useTripLifecycleConfirm } from '../../hooks/useTripLifecycleConfirm';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useTripMenuActions } from '../../hooks/useTripMenuActions';
import { useTripSelection } from '../../hooks/useMyTrips';
import ShareLinkModal from '../share/ShareLinkModal';

export type DesktopSidebarConnectedProps = Omit<DesktopSidebarProps, 'trips' | 'tripsStatus' | 'activeTripId' | 'tripMenu'>;

export default function DesktopSidebarConnected(props: DesktopSidebarConnectedProps) {
  const { user } = useCurrentUser();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { trips, status: tripsStatus, activeTripId: preferredTripId } = useTripSelection(user?.id, { fallback: false });

  const activeTripId = useMemo(() => {
    const sel = new URLSearchParams(search).get('selected');
    if (sel) return sel;
    const m = pathname.match(/^\/trip\/([^/]+)/);
    return m ? m[1] : preferredTripId;
  }, [pathname, search, preferredTripId]);

  // 刪掉正在看的行程 → 離開已不存在的詳情
  const { requestDelete, requestArchive, dialog } = useTripLifecycleConfirm((kind, tripId) => {
    if (kind === 'delete' && activeTripId === tripId && new URLSearchParams(search).get('selected') === tripId) navigate('/trips', { replace: true });
  });

  // #1695：行程列右鍵選單 = 行程卡 ⋯ 同一個 TripCardMenu；刪除 / 歸檔 owner-only（沒傳＝選單項與 Delete 鍵都沒有）。
  const [shareTripId, setShareTripId] = useState<string | null>(null);
  const labelOf = (id: string) => { const t = trips?.find((x) => x.tripId === id); return t?.title || t?.name || id; };
  const tripMenuActions = useTripMenuActions({
    userId: user?.id,
    onShare: setShareTripId,
    onArchive: (id) => requestArchive(id, labelOf(id), trips?.find((t) => t.tripId === id)?.archivedAt != null),
    onDelete: (id) => requestDelete(id, labelOf(id)),
  });
  const tripMenu: SidebarTripMenu = (t) => {
    const actions = tripMenuActions(t);
    return { ...actions, onDeleteKey: actions.onDelete && (() => actions.onDelete!(t.tripId)) };
  };

  return (
    <>
      {dialog}
      {shareTripId && <ShareLinkModal tripId={shareTripId} open onClose={() => setShareTripId(null)} />}
      <DesktopSidebar {...props} trips={trips} tripsStatus={tripsStatus} activeTripId={activeTripId} tripMenu={tripMenu} />
    </>
  );
}
