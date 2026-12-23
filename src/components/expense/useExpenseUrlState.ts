import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export type ExpenseOp = '' | 'expense' | 'edit' | 'detail' | 'members' | 'settle' | 'currencies';
const OPS: ExpenseOp[] = ['expense', 'edit', 'detail', 'members', 'settle', 'currencies'];

export type ExpenseUrlPatch = Record<string, string | null>;

export function isPaneOp(op: ExpenseOp): boolean {
  return op === 'detail' || op === 'members' || op === 'settle' || op === 'currencies';
}

export interface ExpenseUrlState {
  params: URLSearchParams;
  op: ExpenseOp;
  sel: string | null;
  copyId: string | null;
  conflictId: string | null;
  go: (next: ExpenseUrlPatch, options?: { push?: boolean }) => void;
  close: (fallback: ExpenseUrlPatch) => void;
  closeAll: () => void;
}

export function useExpenseUrlState(): ExpenseUrlState {
  const [params, setParams] = useSearchParams();
  const rawOp = params.get('op') ?? '';
  const op: ExpenseOp = (OPS as string[]).includes(rawOp) ? (rawOp as ExpenseOp) : '';

  const go = useCallback((next: ExpenseUrlPatch, { push = true }: { push?: boolean } = {}) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, push ? undefined : { replace: true });
  }, [params, setParams]);

  const close = useCallback((fallback: ExpenseUrlPatch) => go(fallback, { push: false }), [go]);

  const closeAll = useCallback(() => go({ op: null, sel: null, copy: null }, { push: false }), [go]);

  return { params, op, sel: params.get('sel'), copyId: params.get('copy'), conflictId: params.get('conflict'), go, close, closeAll };
}
