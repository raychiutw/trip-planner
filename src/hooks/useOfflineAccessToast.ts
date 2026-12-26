import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { parseConflictPath } from '../lib/expenseConflictView';
import { onOfflineConflict } from '../lib/offline';
import { routes } from '../lib/routes';
import { dismissToast, showToast } from '../lib/toastBus';

export function useOfflineAccessToast(): void {
  const navigate = useNavigate();
  const shown = useRef(new Map<string, number>());
  useEffect(() => onOfflineConflict((_op, { path, errorCode }) => {
    const { tripId } = parseConflictPath(path);
    if (errorCode !== 'PERM_DENIED' || !tripId) return;
    const before = shown.current.get(tripId);
    if (before !== undefined) dismissToast(before);
    shown.current.set(tripId, showToast('離線時的變更沒有存進去：你沒有編輯這趟行程的權限。', 'error', 10_000, {
      label: '檢視', onClick: () => navigate(routes.tripSyncConflicts(tripId)),
    }));
  }), [navigate]);
}
