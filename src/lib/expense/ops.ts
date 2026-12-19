export const EXPENSE_OFFLINE_OPS = [
  { type: 'expense.put' },
  { type: 'expense.patch' },
  { type: 'expense.delete' },
  { type: 'expenseMember.put' },
  { type: 'expenseMember.patch' },
  { type: 'expenseMember.delete' },
] as const;
