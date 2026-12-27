import type { ConflictAwareSpec } from './conflictSpec';
import { changedFields, unitsOf, unsentFields, type Edit } from './editHistory';
import { asFields, pick, rebaseMerge, sameValue, type Fields } from './fieldMerge';
import type { NewQueuedOp, QueuedOp } from './queueStore';
import { bodyVersion, pathVersion, versionOf, withPathVersion, withoutVersion } from './rowVersion';

export function staleFields(op: Edit, theirs: Fields, spec: ConflictAwareSpec): string[] {
  const ours = withoutVersion(op.body);
  if (!op.base) return Object.keys(ours).filter((f) => !sameValue(ours[f], theirs[f]));
  const groups = spec.rebase?.fieldGroups ?? [];
  const mine = { ...op.base, ...ours };
  const unseen = unitsOf((op.unseen ?? []).filter((f) => f in ours), groups).filter((unit) => unit.some((f) => !sameValue(mine[f], theirs[f])));
  return [...new Set([...rebaseMerge(op.base, ours, theirs, groups), ...unseen.flat()])];
}

const VERSION_NEVER_REACHED = 2_147_483_647;

export function overlaidFields(shown: object | undefined, cloud: object | undefined): string[] {
  const [mine, theirs] = [(shown ?? {}) as Fields, (cloud ?? {}) as Fields];
  if (versionOf(mine.version) === null || versionOf(mine.version) !== versionOf(theirs.version)) return [];
  return Object.keys(theirs).filter((f) => !sameValue(mine[f], theirs[f]));
}

const groupsOfChangedFields = (op: NewQueuedOp, spec: ConflictAwareSpec) => unitsOf(changedFields(op), spec.rebase?.fieldGroups ?? []).flat();

function hasUnseenContent(op: NewQueuedOp, spec: ConflictAwareSpec): boolean {
  const { unseen = [], overlaid = [] } = op;
  if (op.method === 'DELETE') return unseen.length > 0 || overlaid.length > 0;
  if (changedFields(op).some((f) => unseen.includes(f))) return true;
  return op.method === 'PATCH' && groupsOfChangedFields(op, spec).some((f) => overlaid.includes(f));
}

export function withStaleVersionIfUnseen(op: NewQueuedOp, spec?: ConflictAwareSpec): Pick<QueuedOp, 'path' | 'body'> {
  const { path, body } = op;
  const isDelete = op.method === 'DELETE';
  const version = isDelete ? pathVersion(path) : bodyVersion(body);
  if (!spec || version === null || !hasUnseenContent(op, spec)) return { path, body };
  const stale = version > 1 ? version - 1 : VERSION_NEVER_REACHED;
  if (isDelete) return { path: withPathVersion(path, stale), body };
  return { path, body: op.method === 'PATCH' && spec.rebase ? { ...asFields(body), expectedVersion: stale } : body };
}

export function withoutLanded<T extends Edit>(edit: T, theirs: Fields, clashing: readonly string[]): T {
  return { ...edit, body: pick(asFields(edit.body) ?? {}, ['expectedVersion', ...new Set([...unsentFields(edit, theirs), ...clashing])]) };
}

export function rebaseOnto({ body }: Edit, fields: string[], theirs: Fields): Pick<QueuedOp, 'body' | 'base' | 'seenVersions' | 'unseen' | 'overlaid'> {
  return { body: { ...pick(withoutVersion(body), fields), expectedVersion: theirs.version }, base: theirs, seenVersions: undefined, unseen: [], overlaid: undefined };
}
