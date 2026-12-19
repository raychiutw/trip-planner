import { useEffect, useSyncExternalStore } from 'react';
import type { OfflineQueue } from '../lib/offline/queueEngine';
import { useOnlineStatus } from './useOnlineStatus';

export function useOfflineQueueSync(queue: OfflineQueue, userId: string | null | undefined): number {
  const pending = useSyncExternalStore(queue.subscribe, () => queue.getSnapshot().pending);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    queue.restore().catch(() => undefined);
  }, [queue]);

  useEffect(() => {
    if (userId === undefined) return;
    queue.setAccount(userId).then(() => (userId ? queue.flush() : undefined)).catch(() => undefined);
  }, [queue, userId]);

  useEffect(() => {
    if (isOnline && queue.getSnapshot().pending > 0) queue.flush().catch(() => undefined);
  }, [queue, isOnline]);

  return pending;
}
