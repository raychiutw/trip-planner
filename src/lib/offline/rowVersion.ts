import type { ConflictRecord } from './conflictStore';
import { sameValue, type Fields } from './fieldMerge';
import type { NewQueuedOp, QueuedOp } from './queueStore';

export function asFields(value: unknown): Fields | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : null;
}

export const versionOf = (value: unknown) => (typeof value === 'number' ? value : null);
export const rowPath = (path: string) => path.split('?')[0]!;

export function withPathVersion(path: string, version: number): string {
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('expectedVersion', String(version));
  return `${base}?${params.toString()}`;
}

export function withoutVersion(body: unknown): Fields {
  const { expectedVersion: _v, ...rest } = asFields(body) ?? {};
  return rest;
}

const META = ['version', 'createdAt', 'updatedAt', 'updatedBy', 'updatedByBot'];

function withoutMeta(row: Fields | null | undefined): Fields | null {
  return row ? Object.fromEntries(Object.entries(row).filter(([f]) => !META.includes(f))) : null;
}

export function sameRow(seen: Fields, now: Fields): boolean {
  return Object.entries(withoutMeta(seen)!).every(([f, value]) => sameValue(value ?? null, now[f] ?? null));
}

export function sameContent(a: ConflictRecord, b: ConflictRecord): boolean {
  const content = (c: ConflictRecord) => ({ kind: c.kind, method: c.method, path: rowPath(c.path), body: withoutVersion(c.body), theirs: withoutMeta(c.theirs), fields: [...c.fields].sort() });
  return sameValue(content(a), content(b));
}

export function seenBeforeEdits(op: NewQueuedOp, queued: readonly QueuedOp[]): NewQueuedOp {
  const seen = Number(new URLSearchParams(op.path.split('?')[1]).get('expectedVersion'));
  if (op.method !== 'DELETE' || !seen) return op;
  const edited = queued.filter((q) => q.method === 'PATCH' && q.path === rowPath(op.path)).map((q) => versionOf(asFields(q.body)?.expectedVersion) ?? seen);
  const first = Math.min(seen, ...edited);
  return first === seen ? op : { ...op, path: withPathVersion(op.path, first) };
}
