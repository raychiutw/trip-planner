import { ApiError } from '../errors';
import type { ConflictRecord, NewConflict } from './conflictStore';
import { dirtyFields, rebaseMerge, sameValue, type Fields } from './fieldMerge';
import type { EnteredAt, NewQueuedOp, QueuedOp } from './queueStore';

export interface OfflineRebaseSpec {
  fieldGroups?: readonly (readonly string[])[];
  latestFrom?: (response: unknown) => Fields | null;
}

export interface ConflictAwareSpec {
  keepWhenRejected?: boolean;
  rebase?: OfflineRebaseSpec;
}

export type RejectionOutcome =
  | { outcome: 'synced' }
  | { outcome: 'retryLater'; error: unknown }
  | { outcome: 'conflict'; conflict: NewConflict }
  | { outcome: 'rejected'; error: ApiError };

type Send = (op: Pick<QueuedOp, 'path' | 'body'> & { method: QueuedOp['method'] | 'GET' }) => Promise<unknown>;

function errorBody(error: ApiError): Fields {
  const payload = error.payload as { error?: unknown } | undefined;
  const inner = payload?.error;
  return inner && typeof inner === 'object' ? (inner as Fields) : {};
}

function asFields(value: unknown): Fields | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : null;
}

export function withoutVersion(body: unknown): Fields {
  const { expectedVersion: _v, ...rest } = asFields(body) ?? {};
  return rest;
}

const META = ['version', 'createdAt', 'updatedAt', 'updatedBy', 'updatedByBot'];

function withoutMeta(row: Fields | null | undefined): Fields | null {
  return row ? Object.fromEntries(Object.entries(row).filter(([f]) => !META.includes(f))) : null;
}

export function sameContent(a: ConflictRecord, b: ConflictRecord): boolean {
  const content = (c: ConflictRecord) => ({ kind: c.kind, method: c.method, path: rowPath(c.path), body: withoutVersion(c.body), theirs: withoutMeta(c.theirs), fields: [...c.fields].sort() });
  return sameValue(content(a), content(b));
}

export function pick(fields: Fields, keys: readonly string[]): Fields {
  return Object.fromEntries(keys.filter((k) => k in fields).map((k) => [k, fields[k]]));
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  const { status, code } = error;
  return status === 0 || status >= 500 || status === 401 || status === 403 || status === 429 || code.startsWith('SYS_');
}

type Edit = Pick<QueuedOp, 'body'> & { base?: Fields | null };
type StampedEdit = Edit & { entered: EnteredAt };

export function withEntered<T extends { body?: unknown; entered?: EnteredAt }>(item: T, fallback: number): T & { entered: EnteredAt } {
  return { ...item, entered: Object.fromEntries(Object.keys(withoutVersion(item.body)).map((f) => [f, item.entered?.[f] ?? fallback])) };
}

export const stampedOp = (op: QueuedOp) => withEntered(op, Date.parse(op.createdAt) || 0);
export const stampedConflict = (c: ConflictRecord) => withEntered(c, c.id);

function changedFields({ body, base }: Edit): string[] {
  const ours = withoutVersion(body);
  return base ? dirtyFields(base, ours) : Object.keys(ours);
}

function unsentFields(edit: Edit, theirs: Fields): string[] {
  const ours = withoutVersion(edit.body);
  return changedFields(edit).filter((f) => !sameValue(ours[f], theirs[f]));
}

function staleFields(op: Edit, theirs: Fields, spec: ConflictAwareSpec): string[] {
  const ours = withoutVersion(op.body);
  if (!op.base) return Object.keys(ours).filter((f) => !sameValue(ours[f], theirs[f]));
  return rebaseMerge(op.base, ours, theirs, spec.rebase?.fieldGroups ?? []);
}

function rebaseOnto({ body }: Edit, fields: string[], theirs: Fields): Pick<QueuedOp, 'body' | 'base'> {
  return { body: { ...pick(withoutVersion(body), fields), expectedVersion: theirs.version }, base: theirs };
}

export const rowPath = (path: string) => path.split('?')[0]!;
const isGone = (c: NewConflict) => c.kind === 'rejected' && c.errorCode === 'DATA_NOT_FOUND';
const canCombine = (c: NewConflict) => c.method === 'PATCH' && (c.kind === 'stale' || isGone(c));

function combineEdits(edits: readonly StampedEdit[]): StampedEdit {
  const body: Fields = {};
  const entered: EnteredAt = {};
  const original = edits.find((e) => e.base)?.base;
  const base = original ? { ...original } : null;
  for (const f of new Set(edits.flatMap((e) => Object.keys(e.entered)))) {
    const history = edits.filter((e) => f in e.entered).sort((a, b) => a.entered[f]! - b.entered[f]!);
    let before: Fields = {};
    history.forEach((e, i) => {
      const followsPrevious = i > 0 && !!e.base && sameValue(e.base[f], (history[i - 1]!.body as Fields)[f]);
      if (e.base && f in e.base && !followsPrevious) before = pick(e.base, [f]);
    });
    const last = history[history.length - 1]!;
    body[f] = (last.body as Fields)[f];
    entered[f] = last.entered[f]!;
    if (base) { delete base[f]; Object.assign(base, before); }
  }
  return { body, base, entered };
}

export interface CombinedConflict {
  absorbed: QueuedOp[];
  replaced: ConflictRecord[];
  conflict?: NewConflict;
  requeue?: QueuedOp;
  saved?: StampedEdit;
}

export function combineConflict(op: QueuedOp, conflict: NewConflict, queued: readonly QueuedOp[], existing: readonly ConflictRecord[], spec: ConflictAwareSpec): CombinedConflict {
  if (!canCombine(conflict)) return { absorbed: [], replaced: [], conflict };
  const absorbed: QueuedOp[] = [];
  const replaced = existing.filter((c) => c.type === op.type && c.path === op.path && canCombine(c));
  let deletion: QueuedOp | null = null;
  for (const later of queued) {
    if (later.seq <= op.seq || rowPath(later.path) !== op.path) continue;
    if (later.method === 'DELETE') { deletion = later; break; }
    if (later.method !== 'PATCH' || later.type !== op.type) break;
    absorbed.push(later);
  }
  if (!deletion && absorbed.length === 0 && replaced.length === 0) return { absorbed, replaced, conflict };

  const undoneBefore = deletion?.undone ? [withEntered(deletion.undone, 0)] : [];
  const merged = combineEdits([...undoneBefore, ...replaced.map(stampedConflict), withEntered(conflict, 0), ...absorbed.map(stampedOp)]);
  const edit = { ...merged, body: { ...(op.body as Fields), ...(merged.body as Fields) } };
  if (deletion) {
    const base = edit.base ?? undefined;
    const undone: NewQueuedOp = { type: op.type, method: op.method, path: op.path, args: op.args, body: edit.body, base, entered: edit.entered };
    return { absorbed, replaced, requeue: { ...deletion, base: base ?? deletion.base, undone } };
  }
  const { theirs } = conflict;
  const combined = { ...conflict, ...edit };
  if (conflict.kind !== 'stale' || !theirs || typeof theirs.version !== 'number') return { absorbed, replaced, conflict: combined };
  const fields = staleFields(edit, theirs, spec);
  if (fields.length > 0) return { absorbed, replaced, conflict: { ...combined, fields } };
  const unsent = unsentFields(edit, theirs);
  if (unsent.length === 0) return { absorbed, replaced, saved: edit };
  return { absorbed, replaced, requeue: { ...(absorbed[absorbed.length - 1] ?? op), ...rebaseOnto(edit, unsent, theirs), entered: edit.entered } };
}

export function dropOlder<T extends StampedEdit>(edit: T, saved: StampedEdit): T | 'empty' | null {
  const now = withoutVersion(saved.body);
  const ours = asFields(edit.body) ?? {};
  const settled = changedFields(saved).filter((f) => f in ours && edit.entered[f]! < saved.entered[f]!);
  if (settled.length === 0) return null;
  const body = pick(ours, Object.keys(ours).filter((f) => !settled.includes(f)));
  const base = edit.base && { ...edit.base, ...pick(now, settled) };
  return changedFields({ body, base }).length === 0 ? 'empty' : { ...edit, body, base };
}

type Leftover = { keep: ConflictRecord } | { send: NewQueuedOp } | 'empty';

const groupOf = (f: string, spec?: ConflictAwareSpec) => spec?.rebase?.fieldGroups?.find((g) => g.includes(f)) ?? [f];

function leftover(record: ConflictRecord, rest: ConflictRecord & StampedEdit, spec?: ConflictAwareSpec): Leftover {
  const left = changedFields(rest);
  if (left.length === 0) return 'empty';
  const fields = record.fields.filter((f) => groupOf(f, spec).some((g) => left.includes(g)));
  const { type, method, path, args, body, base, entered } = rest;
  if (record.fields.length > 0 && fields.length === 0) return { send: { type, method, path, args, body, base: base ?? undefined, entered } };
  return { keep: { ...rest, fields } };
}

export function withoutSaved(record: ConflictRecord, saved: StampedEdit, spec?: ConflictAwareSpec): Leftover | null {
  const rest = dropOlder(stampedConflict(record), saved);
  if (!rest || rest === 'empty') return rest;
  const settled = Object.keys(withoutVersion(record.body)).filter((f) => !(f in (rest.body as Fields)));
  const theirs = record.theirs && { ...record.theirs, ...pick(withoutVersion(saved.body), settled) };
  return leftover(record, { ...rest, theirs }, spec);
}

export function withoutFixed(record: ConflictRecord, seen: ConflictRecord, spec?: ConflictAwareSpec): Leftover {
  if (record.method !== 'PATCH') return 'empty';
  const now = withoutVersion(record.body);
  const fixed = withoutVersion(seen.body);
  const isFixed = (f: string) => !(f in now) || sameValue(now[f], fixed[f]);
  const left = Object.keys(now).filter((f) => !groupOf(f, spec).every(isFixed));
  return leftover(record, { ...stampedConflict(record), body: pick(asFields(record.body) ?? {}, ['expectedVersion', ...left]) }, spec);
}

function rejectedConflict(op: QueuedOp, error: ApiError): NewConflict {
  const reason = errorBody(error).reason;
  return {
    kind: 'rejected',
    type: op.type,
    method: op.method,
    path: op.path,
    body: op.body,
    args: op.args,
    entered: op.entered,
    base: op.base ?? null,
    theirs: null,
    fields: [],
    errorCode: error.code,
    ...(typeof reason === 'string' ? { reason } : {}),
  };
}

function refused(op: QueuedOp, error: ApiError, spec: ConflictAwareSpec): RejectionOutcome {
  if (spec.keepWhenRejected) return { outcome: 'conflict', conflict: rejectedConflict(op, error) };
  return { outcome: 'rejected', error };
}

export async function settleRejection(op: QueuedOp, error: ApiError, spec: ConflictAwareSpec, send: Send, retried = false): Promise<RejectionOutcome> {
  if (error.status === 409 && error.code === 'STALE_ENTRY') {
    let theirs = asFields(errorBody(error).current);
    if (!theirs && spec.rebase?.latestFrom) {
      try {
        theirs = spec.rebase.latestFrom(await send({ method: 'GET', path: op.path }));
      } catch (e) {
        return isRetryable(e) ? { outcome: 'retryLater', error: e } : refused(op, e as ApiError, spec);
      }
    }
    const conflict = (kind: NewConflict['kind'], fields: string[]): RejectionOutcome => ({
      outcome: 'conflict',
      conflict: { kind, type: op.type, method: op.method, path: op.path, body: op.body, args: op.args, entered: op.entered, base: op.base ?? null, theirs, fields },
    });
    if (op.method === 'DELETE') return conflict('deleteStale', []);
    if (!theirs || typeof theirs.version !== 'number') return conflict('stale', []);
    const fields = staleFields(op, theirs, spec);
    const unsent = unsentFields(op, theirs);
    if (op.method === 'PATCH' && fields.length === 0 && unsent.length === 0) return { outcome: 'synced' };
    if (fields.length > 0 || retried || op.method !== 'PATCH' || !op.base || !spec.rebase) return conflict('stale', fields);
    const rebased: QueuedOp = { ...op, ...rebaseOnto(op, unsent, theirs) };
    try {
      await send(rebased);
      return { outcome: 'synced' };
    } catch (e) {
      if (isRetryable(e)) return { outcome: 'retryLater', error: e };
      return settleRejection(rebased, e as ApiError, spec, send, true).then((r) =>
        r.outcome === 'conflict' ? { outcome: 'conflict', conflict: { ...r.conflict, body: op.body, base: op.base ?? null } } : r,
      );
    }
  }
  return refused(op, error, spec);
}
