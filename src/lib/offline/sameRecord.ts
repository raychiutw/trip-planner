import type { ConflictRecord } from './conflictStore';
import { pick, sameValue, type Fields } from './fieldMerge';
import { rowPath, withoutVersion } from './rowVersion';

const META = ['version', 'createdAt', 'updatedAt', 'updatedBy', 'updatedByBot'];

export const isMeta = (field: string) => META.includes(field);

function withoutMeta(row: Fields | null | undefined): Fields | null {
  return row ? Object.fromEntries(Object.entries(row).filter(([f]) => !isMeta(f))) : null;
}

export function sameRow(seen: Fields, now: Fields): boolean {
  return Object.entries(withoutMeta(seen)!).every(([f, value]) => sameValue(value ?? null, now[f] ?? null));
}

export function sameContent(a: ConflictRecord, b: ConflictRecord): boolean {
  const content = (c: ConflictRecord) => ({ kind: c.kind, method: c.method, path: rowPath(c.path), typed: Object.keys(withoutVersion(c.body)).sort(), body: { ...pick(c.base ?? {}, c.fields), ...withoutVersion(c.body) }, theirs: withoutMeta(c.theirs), fields: [...c.fields].sort(), earlier: [...(c.earlier ?? [])].sort() });
  return sameValue(content(a), content(b));
}
