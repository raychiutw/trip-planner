import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSheetBehavior } from '../../hooks/useSheetBehavior';
import ConfirmModal from '../shared/ConfirmModal';
import Icon from '../shared/Icon';
import { allowedCurrencies, evaluateDraft, type DraftError, type DraftEvaluation, type DraftRow, type ExpenseDraft } from '../../lib/expense/expenseDraft';
import { CATEGORIES, SPLIT_METHODS } from '../../lib/expense/ledgerView';
import { formatMoney } from '../../lib/expense/money';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger } from '../../lib/expense/types';
import type { SplitMethod } from '../../lib/splitCore';

export interface ExpenseSheetProps {
  mode: 'new' | 'edit' | 'fix';
  initialDraft: ExpenseDraft;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  desktop: boolean;
  onSubmit: (draft: ExpenseDraft, evaluation: DraftEvaluation) => void;
  onClose: () => void;
}

function errorText(error: DraftError | null, draft: ExpenseDraft, currency: CatalogCurrency | undefined): string | null {
  switch (error) {
    case null:
    case 'SPLIT_SUM_MISMATCH':
      return null;
    case 'AMOUNT_FORMAT': {
      const input = draft.amount.trim();
      if (input === '') return null;
      if (!currency) return '無法辨識這個幣別';
      if (/^[\d,]*\.\d*$/.test(input)) return currency.decimals === 0 ? `${currency.name}不能有小數` : `${currency.name}最多 ${currency.decimals} 位小數`;
      return '請輸入大於 0 的金額';
    }
    case 'AMOUNT_INVALID': return '金額超出範圍';
    case 'SPLIT_EMPTY': return '至少要有一位分攤的人';
    case 'SPLIT_VALUE_FORMAT':
    case 'SPLIT_VALUE_INVALID': return '分攤的數字格式不對';
    case 'CURRENCY_NOT_ALLOWED': return '這個幣別不在這趟行程的幣別裡';
    case 'PAYER_UNKNOWN': return '請選付款人';
    default: return '這筆支出的分攤不正確';
  }
}

function percentText(n: number): string {
  return `${Math.floor(Math.abs(n) / 100)}${Math.abs(n) % 100 ? `.${String(Math.abs(n) % 100).padStart(2, '0').replace(/0$/, '')}` : ''}%`;
}

export function ExpenseForm({ draft, onChange, ledger, currencies, evaluation }: {
  draft: ExpenseDraft;
  onChange: (next: ExpenseDraft) => void;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  evaluation: DraftEvaluation;
}) {
  const currency = currencies.find((c) => c.code === draft.currency);
  const money = (n: number) => formatMoney(n, draft.currency, currencies);
  const options = allowedCurrencies(ledger).includes(draft.currency) ? allowedCurrencies(ledger) : [draft.currency, ...allowedCurrencies(ledger)];
  const nameOf = (id: string) => ledger.members.find((m) => m.id === id)?.name ?? '已移除的成員';
  const setRow = (memberId: string, patch: Partial<DraftRow>) => onChange({ ...draft, rows: draft.rows.map((r) => (r.memberId === memberId ? { ...r, ...patch } : r)) });
  const included = draft.rows.filter((r) => r.included);
  const amounts = evaluation.preview.filter((p) => p.amount !== null).map((p) => p.amount!);
  const error = errorText(evaluation.error, draft, currency);

  let summary: React.ReactNode = null;
  if (draft.splitMethod === 'equal' && included.length > 0) {
    summary = amounts.length > 0 && amounts.every((a) => a === amounts[0])
      ? `${included.length} 人均分，每人 ${money(amounts[0]!)}`
      : `${included.length} 人均分`;
  } else if ((draft.splitMethod === 'exact' || draft.splitMethod === 'percent') && evaluation.remaining !== null && draft.amount.trim() !== '') {
    const r = evaluation.remaining;
    const fmt = draft.splitMethod === 'exact' ? money : percentText;
    summary = r === 0
      ? (draft.splitMethod === 'exact' ? '已全部分完' : '合計 100%')
      : <span className="tp-xp-diff" role="status">{r > 0 ? `還差 ${fmt(r)}` : `多了 ${fmt(-r)}`}</span>;
  } else if (draft.splitMethod === 'shares' && included.length > 0) {
    summary = `${included.length} 人依份數分攤`;
  }

  const meName = (id: string) => `${nameOf(id)}${id === ledger.myMemberId ? '（你）' : ''}`;

  return (
    <div className="tp-xp-op">
      <div className="tp-xp-group">
        <div className="tp-xp-field">
          <input className="tp-xp-amount" aria-label="金額" placeholder="0" inputMode="decimal" autoComplete="off" value={draft.amount}
            aria-invalid={error && evaluation.error === 'AMOUNT_FORMAT' ? true : undefined}
            onChange={(e) => onChange({ ...draft, amount: e.target.value })} data-testid="expense-amount" />
          <select className="tp-xp-pop" aria-label="幣別" value={draft.currency} onChange={(e) => onChange({ ...draft, currency: e.target.value })} data-testid="expense-currency">
            {options.map((code) => <option key={code} value={code}>{currencies.find((c) => c.code === code)?.name ?? code}</option>)}
          </select>
        </div>
        <div className="tp-xp-field">
          <label htmlFor="tp-xp-title">名稱</label>
          <input id="tp-xp-title" className="tp-xp-text" placeholder="例如：晚餐" maxLength={100} value={draft.title} onChange={(e) => onChange({ ...draft, title: e.target.value })} data-testid="expense-title" />
        </div>
        <div className="tp-xp-field">
          <span className="tp-xp-label">付款人</span>
          <select className="tp-xp-pop" aria-label="付款人" value={draft.payerId} onChange={(e) => onChange({ ...draft, payerId: e.target.value })} data-testid="expense-payer">
            {draft.rows.map((r) => <option key={r.memberId} value={r.memberId}>{meName(r.memberId)}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="tp-xp-error" role="alert">{error}</p>}

      <div className="tp-xp-seg tp-segment" role="radiogroup" aria-label="分攤方式">
        {SPLIT_METHODS.map((m) => (
          <button key={m.value} type="button" role="radio" aria-checked={draft.splitMethod === m.value}
            onClick={() => onChange({ ...draft, splitMethod: m.value as SplitMethod })} data-testid={`expense-split-${m.value}`}>{m.label}</button>
        ))}
      </div>

      <div className="tp-xp-group" data-testid="expense-split-rows">
        {draft.rows.map((r) => {
          const preview = evaluation.preview.find((p) => p.memberId === r.memberId)?.amount ?? null;
          const name = nameOf(r.memberId);
          return (
            <div className="tp-xp-field" key={r.memberId}>
              <label className="tp-xp-checkrow">
                <input type="checkbox" checked={r.included} onChange={(e) => setRow(r.memberId, { included: e.target.checked })} />
                <span className="tp-xp-box" aria-hidden="true"><Icon name="check" /></span>
                <span>{meName(r.memberId)}</span>
              </label>
              {r.included && draft.splitMethod === 'exact' && (
                <input className="tp-xp-num" aria-label={`${name}的金額`} inputMode="decimal" placeholder="0" value={r.exact} onChange={(e) => setRow(r.memberId, { exact: e.target.value })} />
              )}
              {r.included && draft.splitMethod === 'percent' && (
                <input className="tp-xp-num" aria-label={`${name}的比例`} inputMode="decimal" placeholder="%" value={r.percent} onChange={(e) => setRow(r.memberId, { percent: e.target.value })} />
              )}
              {r.included && draft.splitMethod === 'shares' && (
                <input className="tp-xp-num" aria-label={`${name}的份數`} inputMode="numeric" value={r.shares} onChange={(e) => setRow(r.memberId, { shares: e.target.value })} />
              )}
              <span className="tp-xp-sub tp-xp-amt" style={{ minWidth: '5.5em' }}>{r.included ? (preview !== null ? money(preview) : '—') : '不參與'}</span>
            </div>
          );
        })}
        {summary && <div className="tp-xp-field"><span className="tp-xp-sub" data-testid="expense-split-summary">{summary}</span></div>}
      </div>

      <div className="tp-xp-group">
        <div className="tp-xp-field">
          <label htmlFor="tp-xp-date">日期</label>
          <input id="tp-xp-date" type="date" className="tp-xp-dateinput" value={draft.date} onChange={(e) => onChange({ ...draft, date: e.target.value })} />
        </div>
        <div className="tp-xp-field">
          <span className="tp-xp-label">分類</span>
          <select className="tp-xp-pop" aria-label="分類" value={draft.category} onChange={(e) => onChange({ ...draft, category: e.target.value })}>
            <option value="">未分類</option>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div className="tp-xp-field">
          <label htmlFor="tp-xp-note">備註</label>
          <input id="tp-xp-note" className="tp-xp-text" placeholder="選填" maxLength={2000} value={draft.note} onChange={(e) => onChange({ ...draft, note: e.target.value })} />
        </div>
      </div>
    </div>
  );
}

export default function ExpenseSheet({ mode, initialDraft, ledger, currencies, desktop, onSubmit, onClose }: ExpenseSheetProps) {
  const [draft, setDraft] = useState(initialDraft);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const evaluation = useMemo(() => evaluateDraft(draft, ledger, currencies), [draft, ledger, currencies]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);
  const requestClose = () => { if (dirty) setConfirmDiscard(true); else onClose(); };
  const { panelRef, backdropRef, handlePanelKeyDown } = useSheetBehavior(true, requestClose, { canDismiss: !confirmDiscard });
  const title = mode === 'new' ? '新增支出' : mode === 'fix' ? '修正支出' : '編輯支出';
  const submitLabel = mode === 'new' ? '加入' : '完成';
  const canSubmit = evaluation.error === null && evaluation.expense !== null;
  const submit = () => { if (canSubmit) onSubmit(draft, evaluation); };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      <div ref={backdropRef} className="tp-xp-sheet-backdrop" role="presentation" onClick={(e) => { if (desktop && e.target === e.currentTarget) requestClose(); }}>
        <div ref={panelRef} className="tp-xp-sheet" data-desk={String(desktop)} role="dialog" aria-modal="true" aria-labelledby="tp-xp-sheet-title"
          tabIndex={-1} onKeyDown={handlePanelKeyDown} data-testid="expense-sheet">
          <form style={{ display: 'contents' }} onSubmit={(e) => { e.preventDefault(); submit(); }}>
            {desktop ? (
              <h2 id="tp-xp-sheet-title" className="tp-xp-sheet-title">{title}</h2>
            ) : (
              <div className="tp-xp-sheet-head">
                <button type="button" className="tp-xp-headbtn tp-btn" onClick={requestClose}>取消</button>
                <h2 id="tp-xp-sheet-title">{title}</h2>
                <button type="submit" className={submitLabel === '完成' ? 'tp-xp-headbtn tp-btn tp-btn-primary tp-btn-circle' : 'tp-xp-headbtn tp-btn tp-btn-primary'} disabled={!canSubmit} aria-label={submitLabel === '完成' ? '完成' : undefined} data-testid="expense-submit">
                  {submitLabel === '完成' ? <Icon name="check" /> : submitLabel}
                </button>
              </div>
            )}
            <div className="tp-xp-sheet-body">
              <ExpenseForm draft={draft} onChange={setDraft} ledger={ledger} currencies={currencies} evaluation={evaluation} />
            </div>
            {desktop && (
              <div className="tp-xp-sheet-foot">
                <button type="button" className="tp-btn" onClick={requestClose}>取消</button>
                <button type="submit" className="tp-btn tp-btn-primary" disabled={!canSubmit} data-testid="expense-submit">{submitLabel}</button>
              </div>
            )}
          </form>
        </div>
      </div>
      <ConfirmModal
        open={confirmDiscard}
        title={mode === 'new' ? '捨棄這筆支出？' : '捨棄修改？'}
        message={mode === 'new' ? '剛才輸入的內容不會存下來。' : '這筆支出會維持修改前的內容。'}
        confirmLabel="捨棄"
        cancelLabel="繼續編輯"
        onConfirm={() => { setConfirmDiscard(false); onClose(); }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </>,
    document.body,
  );
}
