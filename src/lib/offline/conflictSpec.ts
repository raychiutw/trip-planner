import type { Fields } from './fieldMerge';

interface OfflineRebaseSpec {
  fieldGroups?: readonly (readonly string[])[];
  latestFrom?: (response: unknown) => Fields | null;
}

export interface ConflictAwareSpec {
  keepWhenRejected?: boolean;
  editType?: string;
  rebase?: OfflineRebaseSpec;
}
