import { ApiError } from '../errors';
import type { ConflictRecord, NewConflict } from './conflictStore';
import { dirtyFields, pick, reapply, rebaseMerge, sameValue, type Fields } from './fieldMerge';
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

export function withPathVersion(path: string, version: number): string {
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('expectedVersion', String(version));
  return `${base}?${params.toString()}`;
}

function sameRow(seen: Fields, now: Fields): boolean {
  return Object.entries(withoutMeta(seen)!).every(([f, value]) => sameValue(value ?? null, now[f] ?? null));
}

export function seenBeforeEdits(op: NewQueuedOp, queued: readonly QueuedOp[]): NewQueuedOp {
  const seen = Number(new URLSearchParams(op.path.split('?')[1]).get('expectedVersion'));
  if (op.method !== 'DELETE' || !seen) return op;
  const edited = queued.filter((q) => q.method === 'PATCH' && q.path === rowPath(op.path)).map((q) => versionOf(asFields(q.body)?.expectedVersion) ?? seen);
  const first = Math.min(seen, ...edited);
  return first === seen ? op : { ...op, path: withPathVersion(op.path, first) };
}

export function sameContent(a: ConflictRecord, b: ConflictRecord): boolean {
  const content = (c: ConflictRecord) => ({ kind: c.kind, method: c.method, path: rowPath(c.path), body: withoutVersion(c.body), theirs: withoutMeta(c.theirs), fields: [...c.fields].sort() });
  return sameValue(content(a), content(b));
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  const { status, code } = error;
  return status === 0 || status >= 500 || status === 401 || status === 403 || status === 429 || code.startsWith('SYS_');
}

type Edit = Pick<QueuedOp, 'body'> & { base?: Fields | null };
type StampedEdit = Edit & { entered: EnteredAt };
type HistoryEdit = StampedEdit & Pick<NewQueuedOp, 'refusedAt'>;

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
const isRefusedCreate = (c: NewConflict) => c.kind === 'rejected' && c.method === 'PUT';

const versionOf = (value: unknown) => (typeof value === 'number' ? value : null);
const seenVersion = (e: HistoryEdit) => versionOf(e.base?.version) ?? versionOf(asFields(e.body)?.expectedVersion);
const refusalOf = (c: NewConflict) => versionOf(c.theirs?.version) ?? undefined;
const recordedEdit = (c: ConflictRecord): HistoryEdit => ({ ...stampedConflict(c), refusedAt: refusalOf(c) });

function sawRefusal(edit: HistoryEdit, previous: HistoryEdit): boolean {
  const seen = seenVersion(edit);
  return previous.refusedAt !== undefined && seen !== null && seen >= previous.refusedAt;
}

function latestOf(edits: readonly HistoryEdit[], field: string): HistoryEdit | undefined {
  return edits.filter((e) => field in e.entered).reduce<HistoryEdit | undefined>((latest, e) => (latest && latest.entered[field]! > e.entered[field]! ? latest : e), undefined);
}

function startOf(edits: readonly HistoryEdit[], edit: HistoryEdit, field: string): Fields {
  const at = edit.entered[field] ?? Math.max(...Object.values(edit.entered));
  const index = edits.indexOf(edit);
  const earlier = edits.filter((e, i) => e !== edit && (e.entered[field]! < at || (e.entered[field] === at && i < index)));
  const previous = latestOf(earlier, field);
  const start = pick(edit.base ?? {}, [field]);
  const follows = !!previous && (!(field in start) || (!sawRefusal(edit, previous) && sameValue(start[field], (previous.body as Fields)[field])));
  return follows ? startOf(earlier, previous, field) : start;
}

function combineEdits(edits: readonly HistoryEdit[], theirs: Fields | null = null, groups: readonly (readonly string[])[] = []): StampedEdit {
  const body: Fields = {};
  const entered: EnteredAt = {};
  const latest: Record<string, HistoryEdit> = {};
  for (const f of new Set(edits.flatMap((e) => Object.keys(e.entered)))) {
    latest[f] = latestOf(edits, f)!;
    body[f] = (latest[f].body as Fields)[f];
    entered[f] = latest[f].entered[f]!;
  }
  const original = edits.find((e) => e.base)?.base;
  if (!original) return { body, base: null, entered };

  const base = { ...original };
  const restart = (fields: Fields, replaced: readonly string[]) => {
    for (const f of replaced) delete base[f];
    Object.assign(base, fields);
  };
  for (const f of Object.keys(body)) restart(startOf(edits, latest[f]!, f), [f]);
  for (const group of groups) {
    const touched = group.filter((f) => f in body).sort((a, b) => entered[a]! - entered[b]!);
    if (touched.length === 0) continue;
    const starts = touched.map((f) => Object.assign({}, ...group.map((g) => startOf(edits, latest[f]!, g))) as Fields);
    restart(pick(starts[starts.length - 1]!, group.filter((f) => !(f in body))), []);
    const clashes = (from: Fields) => rebaseMerge(from, pick(body, group), theirs!, [group]).length > 0;
    const clashing = theirs && !clashes(base) && starts.find((start) => clashes({ ...base, ...start }));
    if (clashing) restart(clashing, group);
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

function laterEdits(op: QueuedOp, queued: readonly QueuedOp[]): { absorbed: QueuedOp[]; deletion: QueuedOp | null } {
  const absorbed: QueuedOp[] = [];
  const patchType = op.type.replace(/\.put$/, '.patch');
  for (const later of queued) {
    if (later.seq <= op.seq || rowPath(later.path) !== op.path) continue;
    if (later.method === 'DELETE') return { absorbed, deletion: later };
    if (later.method !== 'PATCH' || later.type !== patchType) break;
    absorbed.push(later);
  }
  return { absorbed, deletion: null };
}

const undoneEdit = (undone: NewQueuedOp | undefined): HistoryEdit[] => (undone ? [withEntered(undone, 0)] : []);

const editOp = ({ type, method, path, args }: Pick<NewQueuedOp, 'type' | 'method' | 'path' | 'args'>, { body, base, entered }: StampedEdit): NewQueuedOp => ({ type, method, path, args, body, base: base ?? undefined, entered });

export function combineConflict(op: QueuedOp, conflict: NewConflict, queued: readonly QueuedOp[], existing: readonly ConflictRecord[], spec: ConflictAwareSpec): CombinedConflict {
  const sameRow = existing.filter((c) => rowPath(c.path) === rowPath(op.path));
  if (conflict.kind === 'deleteStale') {
    const replaced = sameRow.filter(canCombine);
    const [last] = replaced.slice(-1);
    const edit = combineEdits([...replaced.map(recordedEdit), ...undoneEdit(op.undone)]);
    const undone = last ? { ...editOp(last, { ...edit, body: { ...(last.body as Fields), ...(edit.body as Fields) } }), refusedAt: refusalOf(last) } : op.undone;
    return { absorbed: [], replaced, conflict: { ...conflict, undone } };
  }
  if (isRefusedCreate(conflict)) {
    const { absorbed } = laterEdits(op, queued);
    if (absorbed.length === 0) return { absorbed, replaced: [], conflict };
    return { absorbed, replaced: [], conflict: { ...conflict, body: combineEdits([withEntered(conflict, 0), ...absorbed.map(stampedOp)]).body } };
  }
  if (!canCombine(conflict)) return { absorbed: [], replaced: [], conflict };

  const { absorbed, deletion } = laterEdits(op, queued);
  const refusedCreate = isGone(conflict) ? sameRow.find(isRefusedCreate) : undefined;
  if (refusedCreate) {
    const { body } = combineEdits([withEntered(refusedCreate, 0), withEntered(conflict, 0), ...absorbed.map(stampedOp)]);
    return { absorbed, replaced: [refusedCreate], conflict: { ...refusedCreate, body } };
  }
  const replaced = sameRow.filter((c) => c.type === op.type && canCombine(c));
  if (!deletion && absorbed.length === 0 && replaced.length === 0) return { absorbed, replaced, conflict };

  const { theirs = null } = conflict;
  const merged = combineEdits([...undoneEdit(deletion?.undone), ...replaced.map(recordedEdit), withEntered(conflict, 0), ...absorbed.map(stampedOp)], theirs, spec.rebase?.fieldGroups);
  const edit = { ...merged, body: { ...(op.body as Fields), ...(merged.body as Fields) } };
  if (deletion) {
    const base = edit.base && { ...(deletion.base ?? edit.base), ...pick(edit.base, Object.keys(edit.entered)) };
    return { absorbed, replaced, requeue: { ...deletion, base: base ?? deletion.base, undone: { ...editOp(op, edit), refusedAt: refusalOf(conflict) } } };
  }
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
  const clashing = rest.theirs ? unsentFields(rest, rest.theirs) : left;
  const fields = record.fields.filter((f) => groupOf(f, spec).some((g) => clashing.includes(g)));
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

export function reopenConflict(record: ConflictRecord, current: Fields | null, groups: readonly (readonly string[])[]): { fields: Fields; clashes: string[] } | null {
  const ours = withoutVersion(record.body);
  if (record.method === 'PUT') return { fields: ours, clashes: [] };
  if (!current) return null;
  const { mine, conflicts } = reapply(record.base, ours, current, groups);
  return { fields: { ...current, ...mine }, clashes: conflicts.filter((f) => f in mine && !sameValue(mine[f], current[f])) };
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

const MAX_RESENDS = 3;

const isStale = (error: ApiError) => error.status === 409 && error.code === 'STALE_ENTRY';

export async function settleRejection(op: QueuedOp, rejection: ApiError, spec: ConflictAwareSpec, send: Send): Promise<RejectionOutcome> {
  let error = rejection;
  for (let resends = 0; isStale(error); resends += 1) {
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
    const isDelete = op.method === 'DELETE';
    if (!theirs || typeof theirs.version !== 'number') return conflict(isDelete ? 'deleteStale' : 'stale', []);
    let resend: QueuedOp;
    if (isDelete) {
      if (!op.base || !sameRow(op.base, theirs)) return conflict('deleteStale', []);
      resend = { ...op, path: withPathVersion(op.path, theirs.version) };
    } else {
      const fields = staleFields(op, theirs, spec);
      const unsent = unsentFields(op, theirs);
      if (op.method === 'PATCH' && fields.length === 0 && unsent.length === 0) return { outcome: 'synced' };
      if (fields.length > 0 || op.method !== 'PATCH' || !op.base || !spec.rebase) return conflict('stale', fields);
      resend = { ...op, ...rebaseOnto(op, unsent, theirs) };
    }
    if (resends === MAX_RESENDS) return { outcome: 'retryLater', error };
    try {
      await send(resend);
      return { outcome: 'synced' };
    } catch (e) {
      if (isDelete && (e as ApiError).status === 404) return { outcome: 'synced' };
      if (isRetryable(e)) return { outcome: 'retryLater', error: e };
      error = e as ApiError;
    }
  }
  return refused(op, error, spec);
}
