import type { ConflictRecord } from './conflictStore';
import { unitsOf } from './editHistory';
import { pick, reapply, rebaseMerge, sameValue, type Fields } from './fieldMerge';
import { versionOf, withoutVersion } from './rowVersion';

export function reopenConflict(record: ConflictRecord, current: Fields | null, groups: readonly (readonly string[])[]): { fields: Fields; clashes: string[] } | null {
  const ours = withoutVersion(record.body);
  if (record.method === 'PUT') return { fields: ours, clashes: [] };
  if (!current) return null;
  const { mine, conflicts } = reapply(record.base, ours, current, groups);
  return { fields: { ...current, ...mine }, clashes: conflicts.filter((f) => f in mine && !sameValue(mine[f], current[f])) };
}

export interface ReopenedEdit<Row> {
  base: Row;
  changes: Fields;
  clashes: string[];
}

export function reopenedOnLatest<Row extends object>(opened: { base: Row; clashes?: readonly string[]; fix?: ConflictRecord | null }, form: Fields, current: Row | null, groups: readonly (readonly string[])[]): ReopenedEdit<Row> {
  const changedFrom = (row: object, fields: Fields) => Object.keys(fields).filter((f) => !sameValue(fields[f] ?? null, (row as Fields)[f] ?? null));
  const version = (row: object) => versionOf((row as Fields).version) ?? 0;
  const latest = current && version(current) > version(opened.base) ? current : opened.base;
  const typed = changedFrom(opened.base, form);
  const backToStart = changedFrom(latest, pick(form, Object.keys(withoutVersion(opened.fix?.body)))).filter((f) => !typed.includes(f));
  const contested = [...(opened.clashes ?? []), ...unitsOf(backToStart, groups).flat(), ...rebaseMerge(opened.base as Fields, pick(form, typed), latest as Fields, groups)];
  const mine = pick(form, [...new Set([...typed, ...contested])]);
  const changed = changedFrom(latest, mine);
  return { base: latest, changes: pick(mine, changed), clashes: changed.filter((f) => contested.includes(f)) };
}
