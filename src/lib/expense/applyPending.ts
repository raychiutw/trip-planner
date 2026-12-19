import type { ExpenseLedger, ExpenseMember, LedgerExpense, LedgerRepayment } from './types';

export interface PendingLedgerOp {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  createdAt: string;
  accountId: string;
}

const COLLECTIONS = { expenses: 'expenses', 'expense-members': 'members', repayments: 'repayments' } as const;
type Collection = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

const PATH = /^\/api\/trips\/([^/?]+)\/(expenses|expense-members|repayments)\/([^/?]+)(?:\?.*)?$/;

export function parseLedgerPath(path: string): { tripId: string; collection: Collection; id: string } | null {
  const match = PATH.exec(path);
  if (!match) return null;
  return { tripId: decodeURIComponent(match[1]!), collection: COLLECTIONS[match[2] as keyof typeof COLLECTIONS], id: decodeURIComponent(match[3]!) };
}

type Fields = Record<string, unknown>;

function withoutVersion(body: unknown): Fields {
  const { expectedVersion: _ignored, ...rest } = (body ?? {}) as Fields;
  return rest;
}

function createExpense(id: string, op: PendingLedgerOp): LedgerExpense {
  const fields = withoutVersion(op.body);
  return {
    title: null, date: null, category: null, note: null,
    ...fields,
    id,
    createdBy: op.accountId, updatedBy: op.accountId, createdByBot: null, updatedByBot: null,
    version: 0, createdAt: op.createdAt, updatedAt: op.createdAt,
  } as LedgerExpense;
}

function createRepayment(id: string, op: PendingLedgerOp): LedgerRepayment {
  return {
    date: null, note: null,
    ...withoutVersion(op.body),
    id,
    createdBy: op.accountId, updatedBy: op.accountId, createdByBot: null, updatedByBot: null,
    version: 0, createdAt: op.createdAt, updatedAt: op.createdAt,
  } as LedgerRepayment;
}

function patchExpense(expense: LedgerExpense, op: PendingLedgerOp): LedgerExpense {
  return { ...expense, ...withoutVersion(op.body), updatedBy: op.accountId, updatedByBot: null, updatedAt: op.createdAt } as LedgerExpense;
}

function createMember(id: string, op: PendingLedgerOp, members: ExpenseMember[]): ExpenseMember {
  const sortOrder = members.reduce((max, m) => Math.max(max, m.sortOrder + 1), 0);
  return { userId: null, defaultIncluded: true, defaultShares: 1, sortOrder, ...withoutVersion(op.body), id, version: 0 } as ExpenseMember;
}

function patchMember(member: ExpenseMember, op: PendingLedgerOp): ExpenseMember {
  return { ...member, ...withoutVersion(op.body) } as ExpenseMember;
}

function compareExpenses(a: Pick<LedgerExpense, 'id' | 'date' | 'createdAt'>, b: Pick<LedgerExpense, 'id' | 'date' | 'createdAt'>): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? -1 : 1;
  }
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function compareMembers(a: ExpenseMember, b: ExpenseMember): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function applyPendingOps(snapshot: ExpenseLedger, ops: readonly PendingLedgerOp[]): ExpenseLedger {
  let expenses = snapshot.expenses;
  let members = snapshot.members;
  let repayments = snapshot.repayments ?? [];
  for (const op of ops) {
    const target = parseLedgerPath(op.path);
    if (!target || target.tripId !== snapshot.tripId) continue;
    const { id } = target;
    if (target.collection === 'expenses') {
      const current = expenses.find((e) => e.id === id);
      if (op.method === 'PUT' && !current) expenses = [...expenses, createExpense(id, op)];
      else if (op.method === 'PATCH' && current) expenses = expenses.map((e) => (e.id === id ? patchExpense(e, op) : e));
      else if (op.method === 'DELETE') expenses = expenses.filter((e) => e.id !== id);
    } else if (target.collection === 'repayments') {
      const current = repayments.find((r) => r.id === id);
      if (op.method === 'PUT' && !current) repayments = [...repayments, createRepayment(id, op)];
      else if (op.method === 'PATCH' && current) repayments = repayments.map((r) => (r.id === id ? { ...r, ...withoutVersion(op.body), updatedBy: op.accountId, updatedByBot: null, updatedAt: op.createdAt } as LedgerRepayment : r));
      else if (op.method === 'DELETE') repayments = repayments.filter((r) => r.id !== id);
    } else {
      const current = members.find((m) => m.id === id);
      if (op.method === 'PUT' && !current) members = [...members, createMember(id, op, members)];
      else if (op.method === 'PATCH' && current) members = members.map((m) => (m.id === id ? patchMember(m, op) : m));
      else if (op.method === 'DELETE') members = members.filter((m) => m.id !== id);
    }
  }
  if (expenses === snapshot.expenses && members === snapshot.members && repayments === snapshot.repayments) return snapshot;
  return { ...snapshot, expenses: [...expenses].sort(compareExpenses), members: [...members].sort(compareMembers), repayments: [...repayments].sort(compareExpenses) };
}
