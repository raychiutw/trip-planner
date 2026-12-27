import type { Fields } from './fieldMerge';
import type { QueuedOp } from './queueStore';

export interface OfflineRebaseSpec {
  fieldGroups?: readonly (readonly string[])[];
  mustShareScreen?: readonly (readonly string[])[];
  fits?: (row: Fields) => boolean;
  latestPath?: (op: QueuedOp) => string;
  latestFrom?: (response: unknown, op: QueuedOp) => Fields | null;
}

export interface ConflictAwareSpec {
  keepWhenRejected?: boolean;
  editType?: string;
  rebase?: OfflineRebaseSpec;
}

export interface SyncedRow {
  id: number;
  version?: number;
  previousVersion?: number;
}

export interface OfflineOpSpec extends ConflictAwareSpec {
  type: string;
  syncedRow?: (op: QueuedOp, response: unknown) => SyncedRow | null | undefined;
  cacheKeys?: (op: QueuedOp) => string[];
  patch?: (cached: unknown, op: QueuedOp, key: string) => unknown;
}
