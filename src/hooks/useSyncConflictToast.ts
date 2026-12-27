import { useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { findScrollContainer } from '../lib/scrollContainer';
import { onOfflineConflict } from '../lib/offline';
import { routes } from '../lib/routes';
import { showToast } from '../lib/toastBus';

const BANNER_SCROLL_SLACK = 8;
const CHANGED: Record<string, string> = { entry: '停留點', note: '筆記' };

export function isScrolledToTop(el: HTMLElement): boolean {
  const scroller = findScrollContainer(el);
  return ('scrollY' in scroller ? scroller.scrollY : scroller.scrollTop) <= BANNER_SCROLL_SLACK;
}

export function useSyncConflictToast(tripId: string | null | undefined, bannerInView: () => boolean): void {
  const navigate = useNavigate();
  const bannerInViewRef = useRef(bannerInView);
  useLayoutEffect(() => { bannerInViewRef.current = bannerInView; });
  useEffect(() => onOfflineConflict((op, conflict) => {
    const changed = CHANGED[op.type.split('.')[0]!];
    if (conflict.errorCode === 'PERM_DENIED' || !changed || !tripId || op.args?.tripId !== tripId) return;
    if (bannerInViewRef.current()) return;
    showToast(`離線時改的${changed}有同步衝突`, 'error', 10_000, { label: '檢視', onClick: () => navigate(routes.tripSyncConflicts(tripId)) });
  }), [tripId, navigate]);
}
