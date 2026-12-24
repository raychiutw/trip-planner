import BrandHero from '../shared/BrandHero';
import { FormGroup, FormRow } from '../form/FormRows';
import { apportion } from '../../lib/splitCore';
import { categoryLabel, dateLabel, memberName, nameWithMe, splitSummary, UNTITLED_EXPENSE, userName } from '../../lib/expense/ledgerView';
import { formatMoney } from '../../lib/expense/money';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger, LedgerExpense } from '../../lib/expense/types';

export function Avatar({ name, linked }: { name: string; linked: boolean }) {
  return <span className="tp-xp-av" data-linked={String(linked)} aria-hidden="true">{[...name][0] ?? '?'}</span>;
}

export function MemberAvatar({ ledger, id }: { ledger: ExpenseLedger; id: string }) {
  return <Avatar name={memberName(ledger, id)} linked={!!ledger.members.find((m) => m.id === id)?.userId} />;
}

function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ExpenseDetail({ expense, ledger, currencies, pending, canWrite, onCopy, onDelete }: {
  expense: LedgerExpense;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  pending: boolean;
  canWrite: boolean;
  onCopy?: () => void;
  onDelete?: () => void;
}) {
  const money = (n: number) => formatMoney(n, expense.currency, currencies);
  const who = (userId: string | null, bot: LedgerExpense['createdByBot']) => bot ? `${bot.name}（Bot）` : userName(ledger, userId) ?? '旅伴';
  const record = expense.version === 0
    ? canWrite && '這筆還沒同步，同步後才能修改或刪除。'
    : (
      <>
        {who(expense.createdBy, expense.createdByBot)}記錄 · {stamp(expense.createdAt)}
        {expense.updatedAt !== expense.createdAt && <><br />{who(expense.updatedBy, expense.updatedByBot)}最後修改 · {stamp(expense.updatedAt)}</>}
      </>
    );
  return (
    <div className="tp-xp-op" data-testid="expense-detail" data-expense-id={expense.id}>
      <BrandHero
        testId="expense-detail-hero"
        titleLevel={2}
        eyebrowIcon="nav-split"
        eyebrow={[categoryLabel(expense.category), dateLabel(expense.date), pending ? '尚未同步' : null].filter(Boolean).join(' · ')}
        title={expense.title || UNTITLED_EXPENSE}
        subtitle={<span className="tp-xp-hero-amount">{money(expense.amount)}</span>}
      />
      <FormGroup>
        <FormRow label={`${nameWithMe(ledger, expense.payerId)}付了`} value={money(expense.amount)} />
      </FormGroup>
      <FormGroup title={splitSummary(expense)} note={!expense.note && record}>
        {apportion(expense).map((s) => <FormRow key={s.memberId} label={nameWithMe(ledger, s.memberId)} value={money(s.amount)} />)}
      </FormGroup>
      {expense.note && (
        <FormGroup title="備註" note={record}>
          <FormRow label={<span className="tp-xp-note">{expense.note}</span>} />
        </FormGroup>
      )}
      {onCopy && <FormGroup><FormRow action label="複製一筆" onPress={onCopy} testId="expense-copy" /></FormGroup>}
      {onDelete && <FormGroup><FormRow action danger label="刪除支出" onPress={onDelete} testId="expense-delete" /></FormGroup>}
    </div>
  );
}
