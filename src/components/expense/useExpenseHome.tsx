import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../shared/Icon';
import ConfirmModal from '../shared/ConfirmModal';
import StackPanelHeader from '../shell/StackPanelHeader';
import ExpenseSheet from './ExpenseSheet';
import RepaymentSheet from './RepaymentSheet';
import { newRepaymentDraft, repaymentBody, type RepaymentDraft, type RepaymentSuggestion } from '../../lib/expense/repaymentDraft';
import ExpenseDetail from './ExpenseDetail';
import { ExpenseMenu, LedgerList, LedgerTable, type MenuItem } from './ExpenseLedgerViews';
import { MemberEditor, MemberList, memberDraftOf, memberDraftValid, type MemberDraft } from './ExpenseMembers';
import { EXPENSE_STYLES } from './expenseStyles';
import { CurrencySettingsView, HomeSummary, SettlementView, type RepayHandler, type SaveSettlementSettings } from './ExpenseSettlement';
import { ledgerSettlement } from '../../lib/expense/settlementView';
import { isAnySheetOpen } from '../../hooks/useSheetBehavior';
import { isEditableTarget } from '../../lib/isEditableTarget';
import { shortcutAttrs, shortcutTitle } from '../../lib/globalShortcuts';
import { showToast } from '../../lib/toastBus';
import { newClientId } from '../../lib/expense/clientId';
import { draftFromExpense, expenseBody, newExpenseDraft, type DraftEvaluation, type ExpenseDraft } from '../../lib/expense/expenseDraft';
import { changedFields, todayIso, UNTITLED_EXPENSE } from '../../lib/expense/ledgerView';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { LedgerOp } from '../../lib/expense/localLedger';
import type { ExpenseLedger, ExpenseMember, LedgerExpense } from '../../lib/expense/types';
import type { ConflictRecord } from '../../lib/offline/conflictStore';
import { parseConflictPath } from '../../lib/expenseConflictView';

export interface ExpenseConflictAccess {
  items: readonly ConflictRecord[];
  resolve: (id: number, choice: 'discard') => Promise<void>;
}

export interface ExpenseHomeOptions {
  ledger: ExpenseLedger;
  canWrite: boolean;
  currencies: readonly CatalogCurrency[] | null;
  submit: (op: LedgerOp) => Promise<void>;
  desktop: boolean;
  pendingIds?: readonly string[];
  today?: string;
  banner?: ReactNode;
  conflicts?: ExpenseConflictAccess;
  saveSettings?: SaveSettlementSettings;
  currencySection?: ReactNode;
}

export interface ExpenseHome {
  main: ReactNode;
  pane: ReactNode | null;
  overlays: ReactNode;
  actions: ReactNode;
  opTitle: string | null;
  back: (() => void) | null;
}

type Op = '' | 'expense' | 'edit' | 'detail' | 'members' | 'settle' | 'currencies';
const OPS: Op[] = ['expense', 'edit', 'detail', 'members', 'settle', 'currencies'];
const NEW_MEMBER = 'new';

function isPaneOp(op: Op): boolean {
  return op === 'detail' || op === 'members' || op === 'settle' || op === 'currencies';
}

type Confirm =
  | { kind: 'expense'; expense: LedgerExpense }
  | { kind: 'member'; member: ExpenseMember }
  | null;

function fieldsOf(e: LedgerExpense) {
  return { currency: e.currency, amount: e.amount, payerId: e.payerId, splitMethod: e.splitMethod, splits: e.splits, title: e.title, date: e.date, category: e.category, note: e.note };
}

function referenced(ledger: ExpenseLedger, memberId: string): boolean {
  return ledger.expenses.some((e) => e.payerId === memberId || e.splits.some((s) => s.memberId === memberId));
}

export function useExpenseHome({ ledger, canWrite, currencies, submit, desktop, pendingIds = [], today, banner, conflicts, saveSettings, currencySection }: ExpenseHomeOptions): ExpenseHome {
  const [params, setParams] = useSearchParams();
  const rawOp = params.get('op') ?? '';
  const op: Op = (OPS as string[]).includes(rawOp) ? (rawOp as Op) : '';
  const sel = params.get('sel');
  const copyId = params.get('copy');
  const conflictId = params.get('conflict');
  const [menu, setMenu] = useState<{ id: string | null; x: number; y: number } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  const expenseById = (id: string | null) => (id ? ledger.expenses.find((e) => e.id === id) ?? null : null);
  const memberById = (id: string | null) => (id ? ledger.members.find((m) => m.id === id) ?? null : null);
  const locked = (record: { id: string; version: number } | null) => !!record && record.version === 0 && pendingIds.includes(record.id);
  const editable = (e: LedgerExpense | null) => canWrite && !!e && e.version > 0;

  const go = useCallback((next: Record<string, string | null>, { push = true }: { push?: boolean } = {}) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, push ? undefined : { replace: true });
  }, [params, setParams]);

  const close = useCallback((fallback: Record<string, string | null>) => go(fallback, { push: false }), [go]);

  const closeAll = useCallback(() => go({ op: null, sel: null, copy: null }, { push: false }), [go]);

  const run = useCallback((op: LedgerOp) => {
    submit(op).catch(() => showToast('沒有存到，你沒有這趟行程分帳的修改權限。', 'error', 5000));
  }, [submit]);

  const openNew = useCallback(() => { if (canWrite) go({ op: 'expense', copy: null }); }, [canWrite, go]);

  useEffect(() => {
    if (!desktop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat || e.defaultPrevented) return;
      if (canWrite && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'n' && !op && !params.get('repay')) {
        e.preventDefault();
        openNew();
      } else if (e.key === 'Escape' && isPaneOp(op) && !isAnySheetOpen() && !isEditableTarget(e.target) && !menu && !confirm) {
        e.preventDefault();
        closeAll();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [desktop, canWrite, op, menu, confirm, openNew, closeAll, params]);

  const fix = op === 'edit' && conflictId && sel
    ? conflicts?.items.find((c) => String(c.id) === conflictId && parseConflictPath(c.path).entity === 'expense' && parseConflictPath(c.path).entityId === sel) ?? null
    : null;
  const fixFields = (() => {
    if (!fix || !fix.body || typeof fix.body !== 'object') return null;
    const { expectedVersion: _v, ...rest } = fix.body as Record<string, unknown>;
    const current = expenseById(sel);
    if (fix.method === 'PUT') return { ...rest, id: sel, version: 0 } as unknown as LedgerExpense;
    return current ? ({ ...current, ...rest } as LedgerExpense) : null;
  })();
  const sheetKey = op === 'expense' ? `new:${copyId ?? ''}` : op === 'edit' ? `edit:${sel ?? ''}:${fix?.id ?? ''}` : null;
  const [sheet, setSheet] = useState<{ key: string; draft: ExpenseDraft } | null>(null);
  let sheetDraft: ExpenseDraft | null = null;
  if (sheetKey && currencies && canWrite) {
    if (sheet?.key === sheetKey) sheetDraft = sheet.draft;
    else {
      const day = today ?? todayIso();
      const source = op === 'edit' ? expenseById(sel) : expenseById(copyId);
      if (op === 'edit' && fixFields) sheetDraft = draftFromExpense(fixFields, ledger, currencies);
      else if (op === 'edit' && source && editable(source)) sheetDraft = draftFromExpense(source, ledger, currencies);
      else if (op === 'expense' && source) sheetDraft = { ...draftFromExpense(source, ledger, currencies), id: newClientId(), date: day };
      else if (op === 'expense') sheetDraft = newExpenseDraft(ledger, newClientId(), day);
      if (sheetDraft) setSheet({ key: sheetKey, draft: sheetDraft });
    }
  }

  const repaySuggestion: RepaymentSuggestion | null = (() => {
    const from = params.get('from');
    const to = params.get('to');
    const cur = params.get('cur');
    const amt = Number(params.get('amt'));
    return from && to && cur && Number.isSafeInteger(amt) ? { fromId: from, toId: to, currency: cur, amount: amt } : null;
  })();
  const repayKey = params.get('repay') === '1' ? `repay:${params.get('from') ?? ''}:${params.get('to') ?? ''}:${params.get('cur') ?? ''}:${params.get('amt') ?? ''}` : null;
  const [repay, setRepay] = useState<{ key: string; draft: RepaymentDraft } | null>(null);
  let repayDraft: RepaymentDraft | null = null;
  if (repayKey && currencies && canWrite) {
    if (repay?.key === repayKey) repayDraft = repay.draft;
    else {
      repayDraft = newRepaymentDraft(ledger, newClientId(), today ?? todayIso(), currencies, repaySuggestion);
      setRepay({ key: repayKey, draft: repayDraft });
    }
  }
  const closeRepay = () => close({ repay: null, from: null, to: null, cur: null, amt: null });

  const memberKey = op === 'members' && sel ? sel : null;
  const editingMember = memberKey && memberKey !== NEW_MEMBER ? memberById(memberKey) : null;
  const [memberState, setMemberState] = useState<{ key: string; draft: MemberDraft } | null>(null);
  const memberDraft = memberKey ? (memberState?.key === memberKey ? memberState.draft : memberDraftOf(editingMember)) : null;
  const memberReadOnly = !canWrite || locked(editingMember);

  const submitExpense = (draft: ExpenseDraft, evaluation: DraftEvaluation) => {
    const body = expenseBody(draft, evaluation.expense!);
    if (fix) {
      const current = expenseById(sel);
      if (fix.method === 'PUT') run({ type: 'expense.put', id: draft.id, body });
      else if (current) {
        const diff = changedFields(fieldsOf(current), body);
        if (Object.keys(diff).length > 0) run({ type: 'expense.patch', id: current.id, expectedVersion: current.version, body: diff });
      }
      void conflicts?.resolve(fix.id, 'discard');
      close({ op: null, sel: null, conflict: null });
    } else if (op === 'edit') {
      const original = expenseById(sel);
      if (original) {
        const diff = changedFields(fieldsOf(original), body);
        if (Object.keys(diff).length > 0) run({ type: 'expense.patch', id: original.id, expectedVersion: original.version, body: diff });
      }
      close({ op: 'detail' });
    } else {
      run({ type: 'expense.put', id: draft.id, body });
      close({ op: null, copy: null });
    }
  };

  const submitMember = () => {
    if (!memberDraft || !memberDraftValid(memberDraft)) return;
    const payload = { name: memberDraft.name.trim(), userId: memberDraft.userId || null, defaultIncluded: memberDraft.defaultIncluded, defaultShares: Number(memberDraft.defaultShares.trim()) };
    if (editingMember) {
      const before = { name: editingMember.name, userId: editingMember.userId, defaultIncluded: editingMember.defaultIncluded, defaultShares: editingMember.defaultShares };
      const diff = changedFields(before, payload);
      if (Object.keys(diff).length > 0) run({ type: 'expenseMember.patch', id: editingMember.id, expectedVersion: editingMember.version, body: diff });
    } else {
      const { userId: _userId, ...body } = payload;
      run({ type: 'expenseMember.put', id: newClientId(), body });
    }
    setMemberState(null);
    close({ sel: null });
  };

  const askDelete = (id: string) => {
    const e = expenseById(id);
    if (e && editable(e)) setConfirm({ kind: 'expense', expense: e });
  };

  const menuItems = (id: string): MenuItem[] => {
    const e = expenseById(id);
    const items: MenuItem[] = [];
    if (desktop) items.push({ label: '打開明細', onSelect: () => go({ op: 'detail', sel: id }, { push: false }) });
    if (canWrite && e) {
      if (editable(e)) items.push({ label: '編輯…', onSelect: () => go({ op: 'edit', sel: id }), testId: 'expense-menu-edit' });
      items.push({ label: '複製一筆', onSelect: () => go({ op: 'expense', copy: id }), testId: 'expense-menu-copy' });
      if (editable(e)) items.push({ label: '刪除', danger: true, separatorBefore: true, onSelect: () => askDelete(id), testId: 'expense-menu-delete' });
    }
    return items;
  };
  const openMenu = canWrite || desktop ? (id: string, x: number, y: number) => setMenu({ id, x, y }) : undefined;

  const settlement = useMemo(() => ledgerSettlement(ledger, currencies ?? []), [ledger, currencies]);
  const openRepay: RepayHandler | undefined = canWrite
    ? (t) => go({ repay: '1', from: t.fromId, to: t.toId, cur: t.currency, amt: String(t.amount) })
    : undefined;
  const openSettle = () => go({ op: 'settle', sel: null });
  const openCurrencies = () => go({ op: 'currencies', sel: null });

  const selected = op === 'detail' ? expenseById(sel) : null;
  const headBtn = (label: string, onClick: () => void, opts: { disabled?: boolean; testId?: string; ariaLabel?: string } = {}) => (
    <button type="button" className={desktop ? 'tp-xp-headbtn' : 'tp-titlebar-action tp-titlebar-action--labeled'} onClick={onClick} disabled={opts.disabled}
      aria-label={opts.ariaLabel} data-testid={opts.testId}>{label}</button>
  );

  let opTitle: string | null = null;
  let opBody: ReactNode = null;
  let opAction: ReactNode = null;
  let opBack: (() => void) | null = null;
  if (op === 'detail') {
    opTitle = '支出明細';
    if (selected) {
      opBody = <ExpenseDetail expense={selected} ledger={ledger} currencies={currencies ?? []} pending={pendingIds.includes(selected.id)}
        onDelete={editable(selected) ? () => askDelete(selected.id) : undefined} />;
      if (editable(selected)) opAction = headBtn('編輯', () => go({ op: 'edit', sel: selected.id }), { testId: 'expense-edit' });
      if (canWrite && selected.version === 0) opBody = <>{opBody}<p className="tp-xp-sub" style={{ margin: '0 20px' }}>這筆還沒同步，同步後才能修改或刪除。</p></>;
    } else {
      opBody = <div className="tp-xp-op"><p className="tp-xp-sub">找不到這筆支出，可能已被刪除。</p></div>;
    }
    opBack = () => close({ op: null, sel: null });
  } else if (op === 'settle') {
    opTitle = '結算';
    opBody = <SettlementView ledger={ledger} currencies={currencies ?? []} settlement={settlement} onRepay={openRepay} saveSettings={canWrite ? saveSettings : undefined} onConfirmCurrencies={canWrite ? openCurrencies : undefined} />;
    opBack = () => close({ op: null, sel: null });
  } else if (op === 'currencies') {
    opTitle = '幣別與匯率';
    opBody = <CurrencySettingsView ledger={ledger} currencies={currencies ?? []} settlement={settlement} section={currencySection} saveSettings={canWrite ? saveSettings : undefined} />;
    opBack = () => close({ op: null, sel: null });
  } else if (op === 'members') {
    if (memberKey && memberDraft) {
      opTitle = editingMember ? editingMember.name : '新增成員';
      if (memberKey !== NEW_MEMBER && !editingMember) {
        opBody = <div className="tp-xp-op"><p className="tp-xp-sub">找不到這位成員，可能已被刪除。</p></div>;
      } else {
        const canDelete = canWrite && !!editingMember && !memberReadOnly && !referenced(ledger, editingMember.id);
        opBody = <MemberEditor ledger={ledger} member={editingMember} draft={memberDraft} readOnly={memberReadOnly}
          onChange={(draft) => setMemberState({ key: memberKey, draft })}
          onDelete={canDelete ? () => setConfirm({ kind: 'member', member: editingMember! }) : undefined} />;
        if (canWrite && locked(editingMember)) opBody = <>{opBody}<p className="tp-xp-sub" style={{ margin: '0 20px' }}>這位成員還沒同步，同步後才能修改。</p></>;
        if (!memberReadOnly) opAction = headBtn(editingMember ? '完成' : '加入', submitMember, { disabled: !memberDraftValid(memberDraft), testId: 'expense-member-save' });
      }
      opBack = () => { setMemberState(null); close({ sel: null }); };
    } else {
      opTitle = '分帳成員';
      opBody = <MemberList ledger={ledger} onOpen={(id) => go({ sel: id })} />;
      if (canWrite) opAction = headBtn(desktop ? '新增' : '新增', () => go({ sel: NEW_MEMBER }), { ariaLabel: '新增成員', testId: 'expense-member-add' });
      opBack = () => close({ op: null, sel: null });
    }
  }

  const inPane = desktop && isPaneOp(op);
  const pageMode = !desktop && isPaneOp(op);

  const ledgerView = ledger.expenses.length === 0 ? (
    <div className="tp-xp-empty" data-testid="expense-empty">
      <div className="tp-expense-icon" aria-hidden="true"><Icon name="nav-split" /></div>
      <h2>還沒有支出</h2>
      <p>{canWrite ? '記下第一筆支出後，這裡會列出每一筆，以及你的份或你借出的金額。' : '有人記下支出後，這裡會列出每一筆。'}</p>
      {canWrite && <button type="button" className="tp-expense-cta" onClick={openNew} data-testid="expense-empty-add"><span aria-hidden="true">+</span><span>記第一筆支出</span></button>}
    </div>
  ) : desktop ? (
    <LedgerTable ledger={ledger} currencies={currencies ?? []} pendingIds={pendingIds} selectedId={op === 'detail' ? sel : null} narrow={inPane}
      onSelect={(id) => go({ op: 'detail', sel: id }, { push: false })} onOpen={(id) => go({ op: 'detail', sel: id }, { push: false })}
      onMenu={openMenu} onDelete={canWrite ? askDelete : undefined} />
  ) : (
    <LedgerList ledger={ledger} currencies={currencies ?? []} pendingIds={pendingIds}
      onOpen={(id) => go({ op: 'detail', sel: id })} onMenu={openMenu} onDelete={canWrite ? askDelete : undefined} />
  );

  const summary = ledger.expenses.length === 0 && ledger.repayments.length === 0 ? null : <HomeSummary ledger={ledger} currencies={currencies ?? []} settlement={settlement} onRepay={openRepay} onSettle={openSettle} />;

  const confirmPrompt = canWrite && ledger.settings.version === 0 && currencySection && op !== 'currencies'
    ? <div className="tp-xp-group tp-xp-currency" data-testid="expense-currency-confirm">{currencySection}</div>
    : null;

  const main = pageMode ? (
    <div className="tp-xp-op-page" data-testid={`expense-op-${op}`}>
      <style>{EXPENSE_STYLES}</style>
      {opBody}
    </div>
  ) : (
    <div className="tp-xp-inner" data-desk={String(desktop)}>
      <style>{EXPENSE_STYLES}</style>
      {banner}
      {confirmPrompt}
      <div className="tp-xp-home" data-split={String(desktop && !inPane)}>
        {!desktop && summary}
        <div className="tp-xp-ledger">
          <div className="tp-xp-h"><h2>帳本</h2>{ledger.expenses.length > 0 && <span className="tp-xp-sub">{ledger.expenses.length} 筆</span>}</div>
          {ledgerView}
        </div>
        {desktop && summary}
      </div>
    </div>
  );

  const pane = inPane ? (
    <div className="tp-xp-pane" data-testid={`expense-op-${op}`}>
      <style>{EXPENSE_STYLES}</style>
      <StackPanelHeader title={opTitle ?? ''} onBack={op === 'members' && memberKey ? opBack ?? undefined : undefined} onClose={() => { setMemberState(null); closeAll(); }} primaryAction={opAction} />
      <div className="tp-xp-pane-body">{opBody}</div>
    </div>
  ) : null;

  const homeActions = (
    <>
      {canWrite && (
        <button type="button" className="tp-titlebar-action" aria-label="新增支出" title={shortcutTitle('新增支出', 'new')} onClick={openNew}
          {...shortcutAttrs('new')} data-testid="expense-add">
          <Icon name="plus" />
        </button>
      )}
      <button ref={moreRef} type="button" className="tp-titlebar-action" aria-label="更多" aria-haspopup="menu" aria-expanded={menu?.id === null}
        onClick={() => { const r = moreRef.current!.getBoundingClientRect(); setMenu({ id: null, x: r.right - 200, y: r.bottom + 6 }); }} data-testid="expense-more">
        <Icon name="ellipsis" />
      </button>
    </>
  );

  const moreItems: MenuItem[] = [
    ...(canWrite ? [{ label: '記一筆還款', onSelect: () => go({ repay: '1', from: null, to: null, cur: null, amt: null }), testId: 'expense-menu-repay' }] : []),
    { label: '結算', onSelect: openSettle, testId: 'expense-menu-settle' },
    { label: '分帳成員', onSelect: () => go({ op: 'members', sel: null }), testId: 'expense-menu-members', separatorBefore: canWrite },
    { label: '幣別與匯率', onSelect: openCurrencies, testId: 'expense-menu-currencies' },
  ];

  const overlays = (
    <>
      {sheetKey && sheetDraft && currencies && (
        <ExpenseSheet key={sheetKey} mode={fix ? 'fix' : op === 'edit' ? 'edit' : 'new'} initialDraft={sheetDraft} ledger={ledger} currencies={currencies} desktop={desktop}
          onSubmit={submitExpense} onClose={() => close(fix ? { op: null, sel: null, conflict: null } : op === 'edit' ? { op: 'detail' } : { op: null, copy: null })} />
      )}
      {repayKey && repayDraft && currencies && (
        <RepaymentSheet key={repayKey} initialDraft={repayDraft} suggestedCurrency={repaySuggestion?.currency ?? null} ledger={ledger} currencies={currencies} desktop={desktop}
          onSubmit={(draft, repayment) => { run({ type: 'repayment.put', id: draft.id, body: repaymentBody(draft, repayment) }); closeRepay(); }}
          onClose={closeRepay} />
      )}
      {menu && (
        <ExpenseMenu at={menu} label={menu.id ? '支出動作' : '更多'} onClose={() => setMenu(null)}
          items={menu.id ? menuItems(menu.id) : moreItems} />
      )}
      <ConfirmModal
        open={confirm !== null}
        title={confirm?.kind === 'expense' ? `刪除「${confirm.expense.title || UNTITLED_EXPENSE}」？` : confirm ? `刪除「${confirm.member.name}」？` : ''}
        message={confirm?.kind === 'member' ? '這位成員會從分帳成員移除，之後不能再選。' : '這筆支出會從帳本永久刪除，結算也會跟著更新。'}
        confirmLabel={confirm?.kind === 'member' ? '刪除成員' : '刪除支出'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm?.kind === 'expense') {
            run({ type: 'expense.delete', id: confirm.expense.id, expectedVersion: confirm.expense.version });
            if (op === 'detail' && sel === confirm.expense.id) close({ op: null, sel: null });
          } else if (confirm?.kind === 'member') {
            run({ type: 'expenseMember.delete', id: confirm.member.id, expectedVersion: confirm.member.version });
            setMemberState(null);
            close({ sel: null });
          }
          setConfirm(null);
        }}
      />
    </>
  );

  return {
    main,
    pane,
    overlays,
    actions: pageMode ? opAction : homeActions,
    opTitle: pageMode ? opTitle : null,
    back: pageMode ? opBack : null,
  };
}
