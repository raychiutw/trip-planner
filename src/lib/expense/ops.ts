import type { OfflineOpSpec } from '../offline/queueEngine';

export const EXPENSE_MONEY_FIELDS = ['amount', 'currency', 'splitMethod', 'splits'] as const;

export const REPAYMENT_MONEY_FIELDS = ['amount', 'currency', 'fromId', 'toId'] as const;

export const FIELD_GROUPS: Record<'expense' | 'expenseMember' | 'repayment', readonly (readonly string[])[]> = {
  expense: [EXPENSE_MONEY_FIELDS],
  expenseMember: [],
  repayment: [REPAYMENT_MONEY_FIELDS],
};

export const EXPENSE_OFFLINE_OPS: readonly OfflineOpSpec[] = Object.entries(FIELD_GROUPS).flatMap(([entity, fieldGroups]) => [
  { type: `${entity}.put`, keepWhenRejected: true, editType: `${entity}.patch` },
  { type: `${entity}.patch`, keepWhenRejected: true, rebase: { fieldGroups } },
  { type: `${entity}.delete`, keepWhenRejected: true },
]);
