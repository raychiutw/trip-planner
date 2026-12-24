import { apportion } from '../../lib/splitCore';
import { categoryLabel, dateLabel, memberName, splitSummary, UNTITLED_EXPENSE, userName } from '../../lib/expense/ledgerView';
import { formatMoney } from '../../lib/expense/money';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger, LedgerExpense } from '../../lib/expense/types';

function Avatar({ name, linked }: { name: string; linked: boolean }) {
  return <span className="tp-xp-av" data-linked={String(linked)} aria-hidden="true">{[...name][0] ?? '?'}</span>;
}

export { Avatar };

function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ExpenseDetail({ expense, ledger, currencies, pending, onDelete }: {
  expense: LedgerExpense;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  pending: boolean;
  onDelete?: () => void;
}) {
  const money = (n: number) => formatMoney(n, expense.currency, currencies);
  const shares = apportion(expense);
  const linked = (id: string) => !!ledger.members.find((m) => m.id === id)?.userId;
  const who = (userId: string | null, bot: LedgerExpense['createdByBot']) => bot ? `${bot.name}（Bot）` : userName(ledger, userId) ?? '旅伴';
  const meta = [categoryLabel(expense.category), dateLabel(expense.date)].filter(Boolean).join(' · ');
  return (
    <div className="tp-xp-op" data-testid="expense-detail" data-expense-id={expense.id}>
      <div>
        <div style={{ fontSize: 'var(--font-size-title3)', fontWeight: 700 }}>{expense.title || UNTITLED_EXPENSE}</div>
        <div className="tp-xp-amt" style={{ textAlign: 'left', fontSize: 'var(--font-size-title1, 28px)', fontWeight: 700 }}>{money(expense.amount)}</div>
        <div className="tp-xp-sub">{meta}{pending ? ' · 尚未同步' : ''}</div>
      </div>
      <div className="tp-xp-group">
        <div className="tp-xp-field">
          <Avatar name={memberName(ledger, expense.payerId)} linked={linked(expense.payerId)} />
          <span className="tp-xp-label">{memberName(ledger, expense.payerId)} 付了</span>
          <span className="tp-xp-amt">{money(expense.amount)}</span>
        </div>
      </div>
      <div className="tp-xp-sec">{splitSummary(expense)}</div>
      <div className="tp-xp-group">
        {shares.map((s) => (
          <div className="tp-xp-field" key={s.memberId}>
            <Avatar name={memberName(ledger, s.memberId)} linked={linked(s.memberId)} />
            <span className="tp-xp-label">{memberName(ledger, s.memberId)}{s.memberId === ledger.myMemberId ? '（你）' : ''}</span>
            <span className="tp-xp-amt">{money(s.amount)}</span>
          </div>
        ))}
      </div>
      {expense.note && <div className="tp-xp-group"><div className="tp-xp-field"><span className="tp-xp-label" style={{ whiteSpace: 'pre-wrap' }}>{expense.note}</span></div></div>}
      {expense.version > 0 && (
        <div className="tp-xp-sub">
          {who(expense.createdBy, expense.createdByBot)}記錄 · {stamp(expense.createdAt)}
          {expense.updatedAt !== expense.createdAt && <><br />{who(expense.updatedBy, expense.updatedByBot)}最後修改 · {stamp(expense.updatedAt)}</>}
        </div>
      )}
      {onDelete && (
        <div className="tp-xp-group">
          <button type="button" className="tp-xp-destructive tp-btn tp-btn-destructive tp-btn-block" onClick={onDelete} data-testid="expense-delete">刪除支出</button>
        </div>
      )}
    </div>
  );
}
