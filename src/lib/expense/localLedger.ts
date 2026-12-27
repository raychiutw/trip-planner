import { ApiError } from '../errors';
import type { OfflineQueue } from '../offline/queueEngine';
import type { QueuedOp } from '../offline/queueStore';
import { overlaidFields } from '../offline/rebase';
import { applyPendingOps, parseLedgerPath } from './applyPending';
import type { LedgerSnapshotStore } from './ledgerStore';
import type { ExpenseLedger, ExpenseMember, LedgerExpense, LedgerRepayment } from './types';

export type LocalLedgerStatus = 'loading' | 'ready' | 'needsOnline' | 'denied' | 'error';

export interface LocalLedgerState {
  status: LocalLedgerStatus;
  ledger: ExpenseLedger | null;
  canWrite: boolean;
  pending: number;
  pendingIds: readonly string[];
}

type ExpenseFields = Omit<LedgerExpense, 'id' | 'createdBy' | 'updatedBy' | 'createdByBot' | 'updatedByBot' | 'version' | 'createdAt' | 'updatedAt'>;
type ExpenseCreate = Pick<ExpenseFields, 'currency' | 'amount' | 'payerId' | 'splitMethod' | 'splits'> & Partial<ExpenseFields>;
type RepaymentFields = Pick<LedgerRepayment, 'currency' | 'amount' | 'fromId' | 'toId' | 'date' | 'note'>;
type RepaymentCreate = Omit<RepaymentFields, 'note'> & { date: string; note?: string | null };
type MemberFields = Omit<ExpenseMember, 'id' | 'version'>;
type MemberCreate = Pick<MemberFields, 'name'> & Partial<MemberFields>;

export type LedgerOp =
  | { type: 'expense.put'; id: string; body: ExpenseCreate; base?: Record<string, unknown> }
  | { type: 'expense.patch'; id: string; expectedVersion: number; body: Partial<ExpenseFields>; base?: LedgerExpense }
  | { type: 'expense.delete'; id: string; expectedVersion: number }
  | { type: 'expenseMember.put'; id: string; body: MemberCreate }
  | { type: 'expenseMember.patch'; id: string; expectedVersion: number; body: Partial<MemberFields>; base?: ExpenseMember }
  | { type: 'expenseMember.delete'; id: string; expectedVersion: number }
  | { type: 'repayment.put'; id: string; body: RepaymentCreate; base?: Record<string, unknown> }
  | { type: 'repayment.patch'; id: string; expectedVersion: number; body: Partial<RepaymentFields>; base?: LedgerRepayment }
  | { type: 'repayment.delete'; id: string; expectedVersion: number };

export type LedgerQueue = Pick<OfflineQueue, 'enqueue' | 'flush' | 'listPending' | 'subscribe' | 'getSnapshot'>;

export interface LocalLedgerHubOptions {
  store: LedgerSnapshotStore;
  queue: LedgerQueue;
  fetchLedger: (tripId: string) => Promise<ExpenseLedger>;
}

export interface LocalLedger {
  getSnapshot(): LocalLedgerState;
  subscribe(listener: () => void): () => void;
  refresh(): Promise<void>;
  submit(op: LedgerOp): Promise<void>;
  whenIdle(): Promise<void>;
}

const LOADING: LocalLedgerState = { status: 'loading', ledger: null, canWrite: false, pending: 0, pendingIds: [] };

function currentRecord(ledger: ExpenseLedger | null, op: LedgerOp): Record<string, unknown> | undefined {
  if (!ledger || op.type.endsWith('.put')) return undefined;
  const rows: readonly { id: string }[] = op.type.startsWith('expenseMember.') ? ledger.members : op.type.startsWith('repayment.') ? ledger.repayments : ledger.expenses;
  const row = rows.find((r) => r.id === op.id);
  return row ? { ...row } : undefined;
}

function toRequest(tripId: string, op: LedgerOp, base?: Record<string, unknown>) {
  const collection = op.type.startsWith('expenseMember.') ? 'expense-members' : op.type.startsWith('repayment.') ? 'repayments' : 'expenses';
  const path = `/api/trips/${encodeURIComponent(tripId)}/${collection}/${encodeURIComponent(op.id)}`;
  switch (op.type) {
    case 'expense.put':
    case 'expenseMember.put':
    case 'repayment.put':
      return { type: op.type, method: 'PUT' as const, path, body: op.body, ...('base' in op && op.base ? { base: op.base } : {}) };
    case 'expense.patch':
    case 'expenseMember.patch':
    case 'repayment.patch':
      return { type: op.type, method: 'PATCH' as const, path, body: { ...op.body, expectedVersion: op.expectedVersion }, ...(base ? { base } : {}) };
    case 'expense.delete':
    case 'expenseMember.delete':
    case 'repayment.delete':
      return { type: op.type, method: 'DELETE' as const, path: `${path}?expectedVersion=${op.expectedVersion}`, ...(base ? { base } : {}) };
  }
}

function createLocalLedger(accountId: string, tripId: string, { store, queue, fetchLedger }: LocalLedgerHubOptions): LocalLedger & { dispose(): void } {
  const listeners = new Set<() => void>();
  let state = LOADING;
  let server: ExpenseLedger | null = null;
  let ops: QueuedOp[] = [];
  let tail: Promise<void> = Promise.resolve();
  let disposed = false;

  const enqueueWork = (work: () => Promise<void>): Promise<void> => {
    const run = tail.then(work, work);
    tail = run.catch(() => undefined);
    return run;
  };

  const emit = (next: Partial<LocalLedgerState>) => {
    if (disposed) return;
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };

  const project = (status: LocalLedgerStatus = state.status) => {
    const ledger = server ? applyPendingOps(server, ops) : null;
    emit({
      status,
      ledger,
      canWrite: server?.canWrite ?? false,
      pending: ops.length,
      pendingIds: [...new Set(ops.map((op) => parseLedgerPath(op.path)!.id))],
    });
  };

  const readPending = async () => {
    if (queue.getSnapshot().accountId !== accountId) return [];
    return (await queue.listPending()).filter((op) => parseLedgerPath(op.path)?.tripId === tripId);
  };

  const fetchServer = async () => {
    const isAbandoned = () => disposed || ![null, accountId].includes(queue.getSnapshot().accountId);
    if (isAbandoned()) return;
    try {
      const fetched = await fetchLedger(tripId);
      if (isAbandoned()) return;
      server = fetched;
      await store.put(accountId, server).catch(() => undefined);
      ops = await readPending();
      project('ready');
    } catch (error) {
      if (isAbandoned()) return;
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        server = null;
        await store.remove(accountId, tripId).catch(() => undefined);
        project('denied');
      } else if (server) {
        project('ready');
      } else {
        project(error instanceof ApiError && error.status === 0 ? 'needsOnline' : 'error');
      }
    }
  };

  const load = async () => {
    server = await store.get(accountId, tripId).catch(() => null);
    ops = await readPending();
    if (server) project('ready');
    await fetchServer();
  };

  const sync = async () => {
    const result = await queue.flush().catch(() => null);
    if (result && (result.synced > 0 || result.rejected.length > 0)) await fetchServer();
  };

  const unsubscribeQueue = queue.subscribe(() => {
    void enqueueWork(async () => {
      const before = ops.length;
      ops = await readPending();
      project();
      if (ops.length < before) await fetchServer();
    });
  });

  void enqueueWork(load);

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh: () => enqueueWork(fetchServer),
    async submit(op) {
      await enqueueWork(async () => {
        if (!state.canWrite) throw new Error('沒有這趟行程分帳的寫入權限');
        const shown = 'base' in op && op.base ? { ...op.base } : currentRecord(state.ledger, op);
        const overlaid = overlaidFields(shown, currentRecord(server, op));
        await queue.enqueue({ ...toRequest(tripId, op, shown), ...(overlaid.length > 0 && { overlaid }) }, accountId);
        ops = await readPending();
        project();
      });
      void enqueueWork(sync);
    },
    whenIdle: () => enqueueWork(async () => undefined),
    dispose() {
      disposed = true;
      unsubscribeQueue();
      listeners.clear();
    },
  };
}

export function createLocalLedgerHub(options: LocalLedgerHubOptions) {
  const ledgers = new Map<string, ReturnType<typeof createLocalLedger>>();
  return {
    open(accountId: string, tripId: string): LocalLedger {
      const key = JSON.stringify([accountId, tripId]);
      let ledger = ledgers.get(key);
      if (!ledger) {
        ledger = createLocalLedger(accountId, tripId, options);
        ledgers.set(key, ledger);
      }
      return ledger;
    },
    async clear(accountId?: string): Promise<void> {
      for (const ledger of ledgers.values()) ledger.dispose();
      ledgers.clear();
      await (accountId ? options.store.clear(accountId) : options.store.clearAll());
    },
  };
}

export type LocalLedgerHub = ReturnType<typeof createLocalLedgerHub>;
