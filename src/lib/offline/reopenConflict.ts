import type { ConflictRecord } from './conflictStore';
import { reapply, sameValue, type Fields } from './fieldMerge';
import { withoutVersion } from './rowVersion';

export function reopenConflict(record: ConflictRecord, current: Fields | null, groups: readonly (readonly string[])[]): { fields: Fields; clashes: string[] } | null {
  const ours = withoutVersion(record.body);
  if (record.method === 'PUT') return { fields: ours, clashes: [] };
  if (!current) return null;
  const { mine, conflicts } = reapply(record.base, ours, current, groups);
  return { fields: { ...current, ...mine }, clashes: conflicts.filter((f) => f in mine && !sameValue(mine[f], current[f])) };
}
