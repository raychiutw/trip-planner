import type { Fields } from './fieldMerge';

export interface OfflineRebaseSpec {
  fieldGroups?: readonly (readonly string[])[];
  fits?: (row: Fields) => boolean;
  latestFrom?: (response: unknown) => Fields | null;
}

export interface ConflictAwareSpec {
  keepWhenRejected?: boolean;
  editType?: string;
  rebase?: OfflineRebaseSpec;
}
