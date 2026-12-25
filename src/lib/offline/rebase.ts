import type { ConflictAwareSpec } from './conflictSpec';
import type { Edit } from './editHistory';
import { pick, rebaseMerge, sameValue, type Fields } from './fieldMerge';
import type { QueuedOp } from './queueStore';
import { withoutVersion } from './rowVersion';

export function staleFields(op: Edit, theirs: Fields, spec: ConflictAwareSpec): string[] {
  const ours = withoutVersion(op.body);
  if (!op.base) return Object.keys(ours).filter((f) => !sameValue(ours[f], theirs[f]));
  return rebaseMerge(op.base, ours, theirs, spec.rebase?.fieldGroups ?? []);
}

export function rebaseOnto({ body }: Edit, fields: string[], theirs: Fields): Pick<QueuedOp, 'body' | 'base'> {
  return { body: { ...pick(withoutVersion(body), fields), expectedVersion: theirs.version }, base: theirs };
}
