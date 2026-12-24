import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSheetBehavior } from '../../hooks/useSheetBehavior';
import ConfirmModal from '../shared/ConfirmModal';
import { allowedCurrencies, visibleMembers } from '../../lib/expense/expenseDraft';
import { evaluateRepayment, type RepaymentDraft, type RepaymentDraftError } from '../../lib/expense/repaymentDraft';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger } from '../../lib/expense/types';
import type { Repayment } from '../../lib/splitCore';
import { nameWithMe } from './ExpenseSettlement';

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

export default function RepaymentSheet({ initialDraft, suggestedCurrency, ledger, currencies, desktop, onSubmit, onClose }: {
  initialDraft: RepaymentDraft;
  suggestedCurrency: string | null;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  desktop: boolean;
  onSubmit: (draft: RepaymentDraft, repayment: Repayment) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const evaluation = useMemo(() => evaluateRepayment(draft, ledger, currencies), [draft, ledger, currencies]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);
  const requestClose = () => { if (dirty) setConfirmDiscard(true); else onClose(); };
  const { panelRef, backdropRef, handlePanelKeyDown } = useSheetBehavior(true, requestClose, { canDismiss: !confirmDiscard });
  const canSubmit = evaluation.repayment !== null;
  const submit = () => { if (evaluation.repayment) onSubmit(draft, evaluation.repayment); };
  const currency = currencies.find((c) => c.code === draft.currency);
  const nameOfCurrency = (code: string) => currencies.find((c) => c.code === code)?.name ?? code;
  const error = errorText(evaluation.error, draft, currency);
  const options = allowedCurrencies(ledger).includes(draft.currency) ? allowedCurrencies(ledger) : [draft.currency, ...allowedCurrencies(ledger)];
  const members = visibleMembers(ledger);
  const memberOptions = (selected: string) => (members.some((m) => m.id === selected) || !selected ? members.map((m) => m.id) : [selected, ...members.map((m) => m.id)]);
  const crossCurrency = suggestedCurrency !== null && draft.currency !== suggestedCurrency;

  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      <div ref={backdropRef} className="tp-xp-sheet-backdrop" role="presentation" onClick={(e) => { if (desktop && e.target === e.currentTarget) requestClose(); }}>
        <div ref={panelRef} className="tp-xp-sheet" data-desk={String(desktop)} role="dialog" aria-modal="true" aria-labelledby="tp-xp-repay-title"
          tabIndex={-1} onKeyDown={handlePanelKeyDown} data-testid="repayment-sheet">
          <form style={{ display: 'contents' }} onSubmit={(e) => { e.preventDefault(); submit(); }}>
            {desktop ? (
              <h2 id="tp-xp-repay-title" className="tp-xp-sheet-title">新增還款</h2>
            ) : (
              <div className="tp-xp-sheet-head">
                <button type="button" className="tp-xp-headbtn tp-btn" onClick={requestClose}>取消</button>
                <h2 id="tp-xp-repay-title">新增還款</h2>
                <button type="submit" className="tp-xp-headbtn tp-btn tp-btn-primary" disabled={!canSubmit} data-testid="repayment-submit">加入</button>
              </div>
            )}
            <div className="tp-xp-sheet-body">
              <div className="tp-xp-op">
                {suggestedCurrency !== null && <p className="tp-xp-sub" style={{ margin: '0 4px' }}>已依結算建議帶入，可以改金額或幣別。</p>}
                <div className="tp-xp-group">
                  <div className="tp-xp-field">
                    <span className="tp-xp-label">付錢的人</span>
                    <select className="tp-xp-pop" aria-label="付錢的人" value={draft.fromId} onChange={(e) => setDraft({ ...draft, fromId: e.target.value })} data-testid="repayment-from">
                      {memberOptions(draft.fromId).map((id) => <option key={id} value={id}>{nameWithMe(ledger, id)}</option>)}
                    </select>
                  </div>
                  <div className="tp-xp-field">
                    <span className="tp-xp-label">收錢的人</span>
                    <select className="tp-xp-pop" aria-label="收錢的人" value={draft.toId} onChange={(e) => setDraft({ ...draft, toId: e.target.value })} data-testid="repayment-to">
                      {memberOptions(draft.toId).map((id) => <option key={id} value={id}>{nameWithMe(ledger, id)}</option>)}
                    </select>
                  </div>
                </div>
                <div className="tp-xp-group">
                  <div className="tp-xp-field">
                    <input className="tp-xp-amount" aria-label="金額" placeholder="0" inputMode="decimal" autoComplete="off" value={draft.amount}
                      aria-invalid={error && evaluation.error === 'AMOUNT_FORMAT' ? true : undefined}
                      onChange={(e) => setDraft({ ...draft, amount: e.target.value })} data-testid="repayment-amount" />
                    <select className="tp-xp-pop" aria-label="幣別" value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} data-testid="repayment-currency">
                      {options.map((code) => <option key={code} value={code}>{nameOfCurrency(code)}</option>)}
                    </select>
                  </div>
                  <div className="tp-xp-field">
                    <label htmlFor="tp-xp-repay-date">日期</label>
                    <input id="tp-xp-repay-date" type="date" className="tp-xp-dateinput" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
                  </div>
                  <div className="tp-xp-field">
                    <label htmlFor="tp-xp-repay-note">備註</label>
                    <input id="tp-xp-repay-note" className="tp-xp-text" placeholder="選填" maxLength={2000} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
                  </div>
                </div>
                {error && <p className="tp-xp-error" role="alert">{error}</p>}
                {suggestedCurrency === null && options.length > 1 && (
                  <p className="tp-xp-sub" style={{ margin: '0 4px' }}>各幣別分開結算，還款只會沖抵同一幣別的債。</p>
                )}
                {crossCurrency && (
                  <p className="tp-xp-sub" style={{ margin: '0 4px' }} data-testid="repayment-cross-currency">
                    用{nameOfCurrency(draft.currency)}還，不會沖抵{nameOfCurrency(suggestedCurrency)}的債：各幣別分開結算時兩邊都會留著，要看合併結算才會互抵。
                  </p>
                )}
              </div>
            </div>
            {desktop && (
              <div className="tp-xp-sheet-foot">
                <button type="button" className="tp-btn" onClick={requestClose}>取消</button>
                <button type="submit" className="tp-btn tp-btn-primary" disabled={!canSubmit} data-testid="repayment-submit">加入</button>
              </div>
            )}
          </form>
        </div>
      </div>
      <ConfirmModal
        open={confirmDiscard}
        title="捨棄這筆還款？"
        message="剛才輸入的內容不會存下來。"
        confirmLabel="捨棄"
        cancelLabel="繼續編輯"
        onConfirm={() => { setConfirmDiscard(false); onClose(); }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </>,
    document.body,
  );
}
