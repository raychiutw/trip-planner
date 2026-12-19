import { useEffect } from 'react';
import { onOfflineRejected } from '../lib/offline';
import type { OfflineRejection } from '../lib/offline/queueEngine';
import { showToast } from '../lib/toastBus';

type Subscribe = (listener: (rejection: OfflineRejection) => void) => () => void;

export function useOfflineRejectionToast(subscribe: Subscribe = onOfflineRejected): void {
  useEffect(() => subscribe(({ error }) => {
    showToast(`離線時的變更沒有存進去：${error.message}`, 'error', 6000);
  }), [subscribe]);
}
