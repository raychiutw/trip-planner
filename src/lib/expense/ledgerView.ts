import { apportion, type SplitMethod } from '../splitCore';
import type { ExpenseLedger, LedgerExpense } from './types';

export const CATEGORIES = [
  { value: 'food', label: '餐飲' },
  { value: 'transport', label: '交通' },
  { value: 'lodging', label: '住宿' },
  { value: 'ticket', label: '門票' },
  { value: 'shopping', label: '購物' },
  { value: 'other', label: '其他' },
] as const;

export const UNTITLED_EXPENSE = '未命名支出';

export const SPLIT_METHODS: { value: SplitMethod; label: string }[] = [
  { value: 'equal', label: '均分' },
  { value: 'exact', label: '金額' },
  { value: 'percent', label: '比例' },
  { value: 'shares', label: '份數' },
];

const METHOD_SUMMARY: Record<SplitMethod, string> = { equal: '均分', exact: '指定金額', percent: '依比例', shares: '依份數' };

export function categoryLabel(value: string | null): string | null {
  return CATEGORIES.find((c) => c.value === value)?.label ?? null;
}

const CATEGORY_LOOK: Record<string, { icon: string; tone: 'accent' | 'caramel' | 'cocoa' }> = {
  food: { icon: 'utensils', tone: 'cocoa' },
  transport: { icon: 'car', tone: 'caramel' },
  lodging: { icon: 'hotel', tone: 'caramel' },
  ticket: { icon: 'ticket', tone: 'accent' },
  shopping: { icon: 'shopping', tone: 'accent' },
};

export function categoryLook(value: string | null): { icon: string; tone: 'accent' | 'caramel' | 'cocoa' } {
  return CATEGORY_LOOK[value ?? ''] ?? { icon: 'wallet', tone: 'accent' };
}

export function splitSummary(expense: Pick<LedgerExpense, 'splitMethod' | 'splits'>): string {
  return `${expense.splits.length} 人${METHOD_SUMMARY[expense.splitMethod]}`;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function dateLabel(date: string | null): string {
  if (!date) return '沒有日期';
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  return `${m}/${d}（${WEEKDAYS[weekday]}）`;
}

export function memberName(ledger: ExpenseLedger, id: string): string {
  return ledger.members.find((m) => m.id === id)?.name ?? '已移除的成員';
}

export function nameWithMe(ledger: ExpenseLedger, id: string): string {
  return `${memberName(ledger, id)}${id === ledger.myMemberId ? '（你）' : ''}`;
}

export function userName(ledger: ExpenseLedger, userId: string | null): string | null {
  if (!userId) return null;
  return ledger.members.find((m) => m.userId === userId)?.name ?? null;
}

export function myShare(expense: LedgerExpense, myMemberId: string | null): number {
  return myMemberId ? apportion(expense).find((s) => s.memberId === myMemberId)?.amount ?? 0 : 0;
}

export type MyPart = { kind: 'lent'; amount: number } | { kind: 'share'; amount: number } | null;

export function myPart(expense: LedgerExpense, myMemberId: string | null): MyPart {
  if (!myMemberId) return null;
  const share = myShare(expense, myMemberId);
  if (expense.payerId === myMemberId) return { kind: 'lent', amount: expense.amount - share };
  return share > 0 ? { kind: 'share', amount: share } : null;
}

export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function changedFields<T extends Record<string, unknown>>(before: T, after: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)) out[key] = after[key];
  }
  return out;
}
