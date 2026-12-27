import { useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { onOfflineConflict } from '../lib/offline';
import { routes } from '../lib/routes';
import { showToast } from '../lib/toastBus';

export function useStopConflictToast(tripId: string | null | undefined, bannerInView: () => boolean): void {
  const navigate = useNavigate();
  const bannerInViewRef = useRef(bannerInView);
  useLayoutEffect(() => { bannerInViewRef.current = bannerInView; });
  useEffect(() => onOfflineConflict((op, conflict) => {
    if (conflict.errorCode === 'PERM_DENIED' || !op.type.startsWith('entry.') || !tripId || op.args?.tripId !== tripId) return;
    if (bannerInViewRef.current()) return;
    showToast('離線時改的停留點有同步衝突', 'error', 10_000, { label: '檢視', onClick: () => navigate(routes.tripSyncConflicts(tripId)) });
  }), [tripId, navigate]);
}
