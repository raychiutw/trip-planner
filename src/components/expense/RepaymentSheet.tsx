import { useMemo, useState } from 'react';
import FormSheet from '../form/FormSheet';
import KeepMineModal, { clashNotice } from '../shared/KeepMineModal';
import { FormDateRow, FormGroup, FormRow, FormTextAreaRow } from '../form/FormRows';
import { TripSelect } from '../TripSelect';
import { allowedCurrencies, visibleMembers } from '../../lib/expense/expenseDraft';
import { evaluateRepayment, type RepaymentDraft, type RepaymentDraftError } from '../../lib/expense/repaymentDraft';
import { nameWithMe } from '../../lib/expense/ledgerView';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger } from '../../lib/expense/types';
import type { Repayment } from '../../lib/splitCore';
import { currencyOptions, SAVE_FAILED } from './ExpenseSheet';

function errorText(error: RepaymentDraftError | null, draft: RepaymentDraft, currency: CatalogCurrency | undefined): string | null {
  switch (error) {
    case null: return null;
    case 'SAME_MEMBER': return '付錢和收錢的人不能是同一位';
    case 'AMOUNT_FORMAT': {
      const input = draft.amount.trim();
      if (input === '') return null;
      if (currency && /^[\d,]*\.\d*$/.test(input)) return currency.decimals === 0 ? `${currency.name}不能有小數` : `${currency.name}最多 ${currency.decimals} 位小數`;
      return '請輸入大於 0 的金額';
    }
    case 'AMOUNT_INVALID': return '金額超出範圍';
    case 'DATE_MISSING': return '請選日期';
    case 'CURRENCY_NOT_ALLOWED': return '這個幣別不在這趟行程的幣別裡';
    case 'MEMBER_UNKNOWN': return '請選付錢和收錢的人';
  }
}

export default function RepaymentSheet({ mode, initialDraft, suggestedCurrency, ledger, currencies, clashesOf, onSubmit, onClose }: {
  mode: 'new' | 'fix';
  initialDraft: RepaymentDraft;
  suggestedCurrency: string | null;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  clashesOf?: (draft: RepaymentDraft, repayment: Repayment | null) => string;
  onSubmit: (draft: RepaymentDraft, repayment: Repayment) => Promise<boolean>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const evaluation = useMemo(() => evaluateRepayment(draft, ledger, currencies), [draft, ledger, currencies]);
  const set = (patch: Partial<RepaymentDraft>) => setDraft({ ...draft, ...patch });
  const [confirmingKeep, setConfirmingKeep] = useState(false);
  const clashes = clashesOf?.(draft, evaluation.repayment) ?? '';
  const submit = async (keepMine = false) => {
    if (!evaluation.repayment || busy) return;
    setConfirmingKeep(!!clashes && !keepMine);
    if (clashes && !keepMine) return;
    setBusy(true);
    setSaveError(null);
    if (await onSubmit(draft, evaluation.repayment)) return;
    setBusy(false);
    setSaveError(SAVE_FAILED);
  };

  const nameOfCurrency = (code: string) => currencies.find((c) => c.code === code)?.name ?? code;
  const error = errorText(evaluation.error, draft, currencies.find((c) => c.code === draft.currency));
  const memberError = evaluation.error === 'SAME_MEMBER' || evaluation.error === 'MEMBER_UNKNOWN' ? error : null;
  const amountError = memberError ? null : error;
  const members = visibleMembers(ledger).map((m) => m.id);
  const memberOptions = (selected: string) => (members.includes(selected) || !selected ? members : [selected, ...members]).map((id) => ({ value: id, label: nameWithMe(ledger, id) }));

  const hint = mode === 'fix' ? '修正後，結算會重新計算。' : suggestedCurrency !== null ? '已依結算建議帶入，可以修改。' : null;
  const currencyHint = suggestedCurrency !== null && draft.currency !== suggestedCurrency
    ? `用${nameOfCurrency(draft.currency)}還，不會沖抵${nameOfCurrency(suggestedCurrency)}的債；合併結算時才會互抵。`
    : suggestedCurrency === null && allowedCurrencies(ledger).length > 1 ? '各幣別分開結算，還款只會沖抵同一幣別的債。' : null;

  return (
    <>
      <FormSheet
        title={mode === 'fix' ? '修正還款' : '記還款'}
        testId="repayment-sheet"
        onClose={onClose}
        submit={{ label: mode === 'fix' ? '儲存' : '加入', onSubmit: () => void submit(), disabled: !evaluation.repayment, busy, testId: 'repayment-submit' }}
        dirty={JSON.stringify(draft) !== JSON.stringify(initialDraft)}
        error={saveError ?? (clashes ? clashNotice(clashes) : null)}
        errorTestId="repayment-sheet-error"
      >
        <FormGroup note={memberError ?? hint} noteTone={memberError ? 'error' : undefined}>
          <FormRow label="付錢的人" testId="repayment-from" accessory={
            <TripSelect variant="menu" ariaLabel="付錢的人" value={draft.fromId} options={memberOptions(draft.fromId)} onChange={(fromId) => set({ fromId })} />
          } />
          <FormRow label="收錢的人" testId="repayment-to" accessory={
            <TripSelect variant="menu" ariaLabel="收錢的人" value={draft.toId} options={memberOptions(draft.toId)} onChange={(toId) => set({ toId })} />
          } />
        </FormGroup>
        <FormGroup note={amountError ?? currencyHint} noteTone={amountError ? 'error' : undefined}>
          <label className="tp-form-line">
            <span className="tp-form-line-label">金額</span>
            <input className="tp-xp-repay-amount" aria-label="金額" placeholder="0" inputMode="decimal" autoComplete="off" value={draft.amount}
              aria-invalid={evaluation.error === 'AMOUNT_FORMAT' && !!amountError ? true : undefined}
              onChange={(e) => set({ amount: e.target.value })} data-testid="repayment-amount" />
          </label>
          <FormRow label="幣別" testId="repayment-currency" accessory={
            <TripSelect variant="menu" ariaLabel="幣別" value={draft.currency} options={currencyOptions(draft.currency, ledger, currencies)} onChange={(currency) => set({ currency })} />
          } />
          <FormDateRow label="日期" value={draft.date} onChange={(date) => set({ date })} testId="repayment-date" />
        </FormGroup>
        <FormGroup title="備註">
          <FormTextAreaRow label="備註" placeholder="選填" maxLength={2000} value={draft.note} onChange={(note) => set({ note })} testId="repayment-note" />
        </FormGroup>
      </FormSheet>
      <KeepMineModal open={confirmingKeep} what={clashes} onConfirm={() => void submit(true)} onCancel={() => setConfirmingKeep(false)} />
    </>
  );
}
