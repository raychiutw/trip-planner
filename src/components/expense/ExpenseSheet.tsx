import { useMemo, useState } from 'react';
import FormSheet from '../form/FormSheet';
import KeepMineModal, { clashNotice } from '../shared/KeepMineModal';
import { FormDateRow, FormGroup, FormRow, FormTextAreaRow, FormTextRow } from '../form/FormRows';
import { TripSelect } from '../TripSelect';
import Icon from '../shared/Icon';
import { allowedCurrencies, evaluateDraft, type DraftError, type DraftEvaluation, type DraftRow, type ExpenseDraft } from '../../lib/expense/expenseDraft';
import { CATEGORIES, memberName, nameWithMe, SPLIT_METHODS } from '../../lib/expense/ledgerView';
import { formatMoney, symbolOf } from '../../lib/expense/money';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger } from '../../lib/expense/types';
import type { SplitMethod } from '../../lib/splitCore';

export const SAVE_FAILED = '沒有存到，輸入的內容還在。可能是沒有這趟行程分帳的修改權限，請再試一次。';

export interface ExpenseSheetProps {
  mode: 'new' | 'edit' | 'fix';
  initialDraft: ExpenseDraft;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  clashesOf?: (draft: ExpenseDraft, evaluation: DraftEvaluation) => string;
  onSubmit: (draft: ExpenseDraft, evaluation: DraftEvaluation) => Promise<boolean>;
  onClose: () => void;
}

const TITLE = { new: '記支出', edit: '編輯支出', fix: '修正支出' } as const;

function errorText(error: DraftError | null, draft: ExpenseDraft, currency: CatalogCurrency | undefined): string | null {
  switch (error) {
    case null:
    case 'SPLIT_SUM_MISMATCH':
    case 'SPLIT_EMPTY':
    case 'SPLIT_VALUE_FORMAT':
    case 'SPLIT_VALUE_INVALID':
      return null;
    case 'AMOUNT_FORMAT': {
      const input = draft.amount.trim();
      if (input === '') return null;
      if (!currency) return '無法辨識這個幣別';
      if (/^[\d,]*\.\d*$/.test(input)) return currency.decimals === 0 ? `${currency.name}不能有小數` : `${currency.name}最多 ${currency.decimals} 位小數`;
      return '請輸入大於 0 的金額';
    }
    case 'AMOUNT_INVALID': return '金額超出範圍';
    case 'CURRENCY_NOT_ALLOWED': return '這個幣別不在這趟行程的幣別裡';
    case 'PAYER_UNKNOWN': return '請選付款人';
    default: return '這筆支出的分攤不正確';
  }
}

function percentText(n: number): string {
  return `${Math.floor(Math.abs(n) / 100)}${Math.abs(n) % 100 ? `.${String(Math.abs(n) % 100).padStart(2, '0').replace(/0$/, '')}` : ''}%`;
}

export function currencyOptions(selected: string, ledger: ExpenseLedger, currencies: readonly CatalogCurrency[]) {
  const allowed = allowedCurrencies(ledger);
  return (allowed.includes(selected) ? allowed : [selected, ...allowed]).map((code) => {
    const name = currencies.find((c) => c.code === code)?.name;
    return { value: code, label: name ? `${name} ${code}` : code };
  });
}

function splitNote(draft: ExpenseDraft, evaluation: DraftEvaluation, money: (n: number) => string): { text: string; error?: boolean } | null {
  const included = draft.rows.filter((r) => r.included);
  if (included.length === 0) return { text: '至少選一位。', error: true };
  if (draft.amount.trim() === '') return null;
  if (evaluation.error === 'SPLIT_VALUE_FORMAT' || evaluation.error === 'SPLIT_VALUE_INVALID') return { text: '分攤的數字格式不對。', error: true };
  if (draft.splitMethod === 'equal') {
    const amounts = evaluation.preview.flatMap((p) => (p.amount === null ? [] : [p.amount]));
    if (amounts.length === 0) return { text: `${included.length} 人均分` };
    return { text: `${included.length} 人均分，每人${amounts.every((a) => a === amounts[0]) ? '' : '約'} ${money(amounts[0]!)}` };
  }
  if (draft.splitMethod === 'shares') return { text: `共 ${included.reduce((t, r) => t + Number(r.shares), 0)} 份` };
  if (evaluation.remaining === null) return null;
  const format = draft.splitMethod === 'exact' ? money : percentText;
  if (evaluation.remaining > 0) return { text: `還差 ${format(evaluation.remaining)} 未分配`, error: true };
  if (evaluation.remaining < 0) return { text: `超出 ${format(-evaluation.remaining)}`, error: true };
  return { text: draft.splitMethod === 'percent' ? '合計 100%' : evaluation.expense ? `合計 ${money(evaluation.expense.amount)}` : '已全部分完' };
}

function amountSize(text: string): 'l' | 'm' | 's' {
  if (text.length <= 7) return 'l';
  return text.length <= 10 ? 'm' : 's';
}

export function ExpenseForm({ draft, onChange, ledger, currencies, evaluation }: {
  draft: ExpenseDraft;
  onChange: (next: ExpenseDraft) => void;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  evaluation: DraftEvaluation;
}) {
  const set = (patch: Partial<ExpenseDraft>) => onChange({ ...draft, ...patch });
  const setRow = (memberId: string, patch: Partial<DraftRow>) => set({ rows: draft.rows.map((r) => (r.memberId === memberId ? { ...r, ...patch } : r)) });
  const money = (n: number) => formatMoney(n, draft.currency, currencies);
  const currency = currencies.find((c) => c.code === draft.currency);
  const error = errorText(evaluation.error, draft, currency);
  const note = splitNote(draft, evaluation, money);

  return (
    <>
      <div className="tp-xp-amount-head">
        <div className="tp-xp-amount-line">
          <TripSelect variant="value" ariaLabel="幣別" display={symbolOf(draft.currency)} value={draft.currency} options={currencyOptions(draft.currency, ledger, currencies)} onChange={(code) => set({ currency: code })} />
          <input
            className="tp-xp-amount"
            data-size={amountSize(draft.amount)}
            style={{ width: `calc(${Math.max(1, draft.amount.length)}ch + 8px)` }}
            aria-label="金額"
            placeholder="0"
            inputMode="decimal"
            autoComplete="off"
            value={draft.amount}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'tp-xp-amount-error' : undefined}
            onChange={(e) => set({ amount: e.target.value })}
            data-testid="expense-amount"
          />
        </div>
        {error && <p id="tp-xp-amount-error" className="tp-xp-error" role="alert">{error}</p>}
      </div>

      <FormGroup>
        <FormTextRow label="名稱" placeholder="名稱，例如 午餐" maxLength={100} value={draft.title} onChange={(title) => set({ title })} testId="expense-title" />
        <FormRow label="分類" testId="expense-category" accessory={
          <TripSelect variant="menu" ariaLabel="分類" value={draft.category} options={[{ value: '', label: '未分類' }, ...CATEGORIES]} onChange={(category) => set({ category })} />
        } />
        <FormRow label="付款人" testId="expense-payer" accessory={
          <TripSelect variant="menu" ariaLabel="付款人" value={draft.payerId} options={draft.rows.map((r) => ({ value: r.memberId, label: nameWithMe(ledger, r.memberId) }))} onChange={(payerId) => set({ payerId })} />
        } />
        <FormDateRow label="日期" value={draft.date} onChange={(date) => set({ date })} testId="expense-date" />
      </FormGroup>

      <FormGroup title="分攤" testId="expense-split-rows" noteTone={note?.error ? 'error' : undefined} note={note && <span data-testid="expense-split-summary">{note.text}</span>}>
        <div className="tp-xp-split-method">
          <div className="tp-segment" role="radiogroup" aria-label="分攤方式">
            {SPLIT_METHODS.map((m) => (
              <button key={m.value} type="button" role="radio" aria-checked={draft.splitMethod === m.value}
                onClick={() => set({ splitMethod: m.value as SplitMethod })} data-testid={`expense-split-${m.value}`}>{m.label}</button>
            ))}
          </div>
        </div>
        {draft.rows.map((r) => (
          <SplitRow key={r.memberId} row={r} name={memberName(ledger, r.memberId)} label={nameWithMe(ledger, r.memberId)} method={draft.splitMethod}
            amount={amountOf(evaluation, r.memberId, money)} onChange={(patch) => setRow(r.memberId, patch)} />
        ))}
      </FormGroup>

      <FormGroup>
        <FormTextAreaRow label="備註" placeholder="備註（選填）" maxLength={2000} value={draft.note} onChange={(text) => set({ note: text })} testId="expense-note" />
      </FormGroup>
    </>
  );
}

function amountOf(evaluation: DraftEvaluation, memberId: string, money: (n: number) => string): string | null {
  const amount = evaluation.preview.find((p) => p.memberId === memberId)?.amount ?? null;
  return amount === null ? null : money(amount);
}

function SplitRow({ row, name, label, method, amount, onChange }: {
  row: DraftRow;
  name: string;
  label: string;
  method: SplitMethod;
  amount: string | null;
  onChange: (patch: Partial<DraftRow>) => void;
}) {
  const shares = Number(row.shares);
  const below = row.included && (method === 'percent' || method === 'shares') ? amount : null;
  let trailing: React.ReactNode;
  if (!row.included) trailing = <span className="tp-form-line-value">不參與</span>;
  else if (method === 'equal') trailing = amount && <span className="tp-form-line-value tp-xp-amt">{amount}</span>;
  else if (method === 'exact') {
    trailing = <input className="tp-xp-split-input" aria-label={`${name}的金額`} inputMode="decimal" autoComplete="off" placeholder="0" value={row.exact} onChange={(e) => onChange({ exact: e.target.value })} />;
  } else if (method === 'percent') {
    trailing = <><input className="tp-xp-split-input" aria-label={`${name}的比例`} inputMode="decimal" autoComplete="off" placeholder="0" value={row.percent} onChange={(e) => onChange({ percent: e.target.value })} /><span className="tp-form-line-value" aria-hidden="true">%</span></>;
  } else {
    trailing = (
      <>
        <button type="button" className="tp-form-step tp-btn tp-btn-inline" disabled={shares <= 1} onClick={() => onChange({ shares: String(shares - 1) })} aria-label={`${name}的份數 減 1 份`}><Icon name="minus" /></button>
        <span className="tp-form-step-value" aria-live="polite">{shares} 份</span>
        <button type="button" className="tp-form-step tp-btn tp-btn-inline" onClick={() => onChange({ shares: String(shares + 1) })} aria-label={`${name}的份數 加 1 份`}><Icon name="plus" /></button>
      </>
    );
  }
  return (
    <div className="tp-form-line" data-testid={`expense-split-${row.memberId}`}>
      <label className="tp-xp-who">
        <input type="checkbox" className="tp-form-check" aria-label={label} checked={row.included} onChange={(e) => onChange({ included: e.target.checked })} />
        <span className="tp-form-check-mark" aria-hidden="true"><Icon name="check" /></span>
        <span className="tp-form-line-label">{label}{below && <small>{below}</small>}</span>
      </label>
      {trailing}
    </div>
  );
}

export default function ExpenseSheet({ mode, initialDraft, ledger, currencies, clashesOf, onSubmit, onClose }: ExpenseSheetProps) {
  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingKeep, setConfirmingKeep] = useState(false);
  const evaluation = useMemo(() => evaluateDraft(draft, ledger, currencies), [draft, ledger, currencies]);
  const canSubmit = evaluation.error === null && evaluation.expense !== null;
  const clashes = clashesOf?.(draft, evaluation) ?? '';
  const submit = async (keepMine = false) => {
    if (!canSubmit || busy) return;
    setConfirmingKeep(!!clashes && !keepMine);
    if (clashes && !keepMine) return;
    setBusy(true);
    setError(null);
    if (await onSubmit(draft, evaluation)) return;
    setBusy(false);
    setError(SAVE_FAILED);
  };
  return (
    <>
      <FormSheet
        title={TITLE[mode]}
        testId="expense-sheet"
        onClose={onClose}
        submit={{ label: mode === 'new' ? '加入' : '儲存', onSubmit: () => void submit(), disabled: !canSubmit, busy, testId: 'expense-submit' }}
        dirty={JSON.stringify(draft) !== JSON.stringify(initialDraft)}
        error={error ?? (clashes ? clashNotice(clashes) : null)}
        errorTestId="expense-sheet-error"
      >
        <ExpenseForm draft={draft} onChange={setDraft} ledger={ledger} currencies={currencies} evaluation={evaluation} />
      </FormSheet>
      <KeepMineModal open={confirmingKeep} what={clashes} onConfirm={() => void submit(true)} onCancel={() => setConfirmingKeep(false)} />
    </>
  );
}
