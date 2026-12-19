import { useOfflineQueueSync } from '../hooks/useOfflineQueueSync';
import { useOfflineRejectionToast } from '../hooks/useOfflineRejectionToast';
import type { OfflineQueue } from '../lib/offline/queueEngine';
import { ServerStatusBanner } from './ServerStatusBanner';

export function OfflineQueueStatus({ queue, userId }: { queue: OfflineQueue; userId: string | null | undefined }): React.JSX.Element | null {
  const pending = useOfflineQueueSync(queue, userId);
  useOfflineRejectionToast();
  return <ServerStatusBanner pendingCount={pending} />;
}
