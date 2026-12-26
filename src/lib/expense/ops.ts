import type { OfflineOpSpec } from '../offline/queueEngine';
import { validateExpense, validateRepayment, type Expense, type Repayment } from '../splitCore';

export const EXPENSE_MONEY_FIELDS = ['amount', 'currency', 'splitMethod', 'splits'] as const;

export const REPAYMENT_MONEY_FIELDS = ['amount', 'currency', 'fromId', 'toId'] as const;

export const FIELD_GROUPS: Record<'expense' | 'expenseMember' | 'repayment', readonly (readonly string[])[]> = {
  expense: [EXPENSE_MONEY_FIELDS],
  expenseMember: [],
  repayment: [REPAYMENT_MONEY_FIELDS],
};

const fitsAsExpense = (row: Record<string, unknown>) => {
  const { splitMethod, splits } = row as unknown as Expense;
  if (!splitMethod || !splits) return true;
  return !['SPLIT_VALUE_INVALID', 'SPLIT_SUM_MISMATCH'].includes(validateExpense({ ...row, payerId: splits[0]?.memberId, splits } as Expense, { memberIds: splits.map((s) => s.memberId), allowedCurrencies: [row.currency as string] }) ?? '');
};

const fitsAsRepayment = (row: Record<string, unknown>) => {
  const { fromId, toId, currency } = row as unknown as Repayment;
  return validateRepayment(row as unknown as Repayment, { memberIds: [fromId, toId], allowedCurrencies: [currency] }) !== 'SAME_MEMBER';
};

const FITS: Partial<Record<string, (row: Record<string, unknown>) => boolean>> = { expense: fitsAsExpense, repayment: fitsAsRepayment };

const MUST_SHARE_SCREEN: Partial<Record<string, readonly (readonly string[])[]>> = { expense: [['splitMethod', 'splits']] };

export const EXPENSE_OFFLINE_OPS: readonly OfflineOpSpec[] = Object.entries(FIELD_GROUPS).flatMap(([entity, fieldGroups]) => [
  { type: `${entity}.put`, keepWhenRejected: true, editType: `${entity}.patch` },
  { type: `${entity}.patch`, keepWhenRejected: true, rebase: { fieldGroups, mustShareScreen: MUST_SHARE_SCREEN[entity], fits: FITS[entity] } },
  { type: `${entity}.delete`, keepWhenRejected: true },
]);
