import type { SplitMethod } from '../splitCore';

export interface ExpenseSettings {
  tripId: string;
  homeCurrency: string;
  travelCurrencies: string[];
  settlementCurrency: string | null;
  rates: Record<string, string>;
  version: number;
  updatedAt: string | null;
}

export interface ExpenseMember {
  id: string;
  name: string;
  userId: string | null;
  defaultIncluded: boolean;
  defaultShares: number;
  sortOrder: number;
  version: number;
}

export interface BotSource {
  name: string;
  credentialId: string;
}

export interface LedgerExpense {
  id: string;
  currency: string;
  amount: number;
  payerId: string;
  splitMethod: SplitMethod;
  splits: { memberId: string; value?: number }[];
  title: string | null;
  date: string | null;
  category: string | null;
  note: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdByBot: BotSource | null;
  updatedByBot: BotSource | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerRepayment {
  id: string;
  currency: string;
  amount: number;
  fromId: string;
  toId: string;
  date: string | null;
  note: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdByBot: BotSource | null;
  updatedByBot: BotSource | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseLedger {
  tripId: string;
  settings: ExpenseSettings;
  members: ExpenseMember[];
  expenses: LedgerExpense[];
  repayments: LedgerRepayment[];
  myMemberId: string | null;
  canWrite: boolean;
}
