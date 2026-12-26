import type { ConflictAwareSpec } from './conflictSpec';
import type { OfflineConflictStore } from './conflictStore';
import type { OfflineQueueStore } from './queueStore';

export interface OfflineRecords {
  store: OfflineQueueStore;
  conflicts?: OfflineConflictStore;
  specOf: (type: string) => ConflictAwareSpec | undefined;
}
