import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import Icon from '../shared/Icon';
import AlertPanel from '../shared/AlertPanel';
import ConfirmModal from '../shared/ConfirmModal';
import ExpenseState from './ExpenseState';
import StackPanelHeader from '../shell/StackPanelHeader';
import ExpenseSheet from './ExpenseSheet';
import RepaymentSheet from './RepaymentSheet';
import { draftFromRepayment, newRepaymentDraft, repaymentBody, type RepaymentDraft, type RepaymentSuggestion } from '../../lib/expense/repaymentDraft';
import ExpenseDetail from './ExpenseDetail';
import { ExpenseMenu, LedgerList, LedgerTable, type MenuItem } from './ExpenseLedgerViews';
import { MemberEditor, MemberList, memberDraftOf, memberDraftValid, type MemberDraft } from './ExpenseMembers';
import { EXPENSE_STYLES } from './expenseStyles';
import { CurrencySettingsView, ExpenseHero, HomeSummary, SettlementView, type RepayHandler, type SaveSettlementSettings } from './ExpenseSettlement';
import { ledgerSettlement } from '../../lib/expense/settlementView';
import { isPaneOp, useExpenseUrlState, type ExpenseOp } from './useExpenseUrlState';
import { useExpenseShortcuts } from './useExpenseShortcuts';
import { showToast } from '../../lib/toastBus';
import { shortcutAttrs, shortcutTitle } from '../../lib/globalShortcuts';
import { newClientId } from '../../lib/expense/clientId';
import { draftFromExpense, expenseBody, newExpenseDraft, type DraftEvaluation, type ExpenseDraft } from '../../lib/expense/expenseDraft';
import { changedFields, todayIso, UNTITLED_EXPENSE } from '../../lib/expense/ledgerView';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { LedgerOp } from '../../lib/expense/localLedger';
import type { Repayment } from '../../lib/splitCore';
import type { ExpenseLedger, ExpenseMember, LedgerExpense, LedgerRepayment } from '../../lib/expense/types';
import type { ConflictRecord } from '../../lib/offline/conflictStore';
import { parseConflictPath, type ConflictEntity } from '../../lib/expenseConflictView';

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

const NEW_MEMBER = 'new';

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
  const { params, op, sel, copyId, conflictId, go, close, closeAll } = useExpenseUrlState();
  const [menu, setMenu] = useState<{ id: string | null; x: number; y: number } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  const expenseById = (id: string | null) => (id ? ledger.expenses.find((e) => e.id === id) ?? null : null);
  const memberById = (id: string | null) => (id ? ledger.members.find((m) => m.id === id) ?? null : null);
  const locked = (record: { id: string; version: number } | null) => !!record && record.version === 0 && pendingIds.includes(record.id);
  const editable = (e: LedgerExpense | null) => canWrite && !!e && e.version > 0;

  const save = useCallback((op: LedgerOp) => submit(op).then(() => true, () => false), [submit]);
  const run = useCallback((op: LedgerOp) => {
    void save(op).then((saved) => { if (!saved) showToast('沒有存到，你沒有這趟行程分帳的修改權限。', 'error', 5000); });
  }, [save]);

  const pageOp: ExpenseOp = (op === 'edit' || op === 'expense') && expenseById(sel) ? 'detail' : op;
  const openNew = useCallback(() => { if (canWrite) go({ op: 'expense', copy: null }); }, [canWrite, go]);

  useExpenseShortcuts({ desktop, canWrite, op, repayOpen: !!params.get('repay'), overlayOpen: !!menu || !!confirm, openNew, closeAll });

  const conflictOf = (entity: ConflictEntity, id: string | null) => (conflictId && id
    ? conflicts?.items.find((c) => String(c.id) === conflictId && parseConflictPath(c.path).entity === entity && parseConflictPath(c.path).entityId === id) ?? null
    : null);
  const fix = op === 'edit' ? conflictOf('expense', sel) : null;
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
  const repayParam = params.get('repay');
  const repayId = repayParam && repayParam !== '1' ? repayParam : null;
  const editingRepayment = repayId ? ledger.repayments.find((r) => r.id === repayId && r.version > 0) ?? null : null;
  const repayFix = conflictOf('repayment', repayId);
  const repayFields = (() => {
    if (!repayFix || !repayFix.body || typeof repayFix.body !== 'object') return editingRepayment;
    const { expectedVersion: _v, ...rest } = repayFix.body as Record<string, unknown>;
    if (repayFix.method === 'PUT') return { ...rest, id: repayId } as unknown as LedgerRepayment;
    return editingRepayment && ({ ...editingRepayment, ...rest } as LedgerRepayment);
  })();
  const repayKey = repayId ? `fix:${repayId}:${repayFix?.id ?? ''}` : repayParam ? `repay:${params.get('from') ?? ''}:${params.get('to') ?? ''}:${params.get('cur') ?? ''}:${params.get('amt') ?? ''}` : null;
  const [repay, setRepay] = useState<{ key: string; draft: RepaymentDraft } | null>(null);
  let repayDraft: RepaymentDraft | null = null;
  if (repayKey && currencies && canWrite) {
    if (repay?.key === repayKey) repayDraft = repay.draft;
    else {
      if (!repayId) repayDraft = newRepaymentDraft(ledger, newClientId(), today ?? todayIso(), currencies, repaySuggestion);
      else if (repayFields) repayDraft = draftFromRepayment(repayFields, currencies);
      if (repayDraft) setRepay({ key: repayKey, draft: repayDraft });
    }
  }
  const closeRepay = () => close({ repay: null, from: null, to: null, cur: null, amt: null, conflict: null });

  const memberKey = op === 'members' && sel ? sel : null;
  const editingMember = memberKey && memberKey !== NEW_MEMBER ? memberById(memberKey) : null;
  const [memberState, setMemberState] = useState<{ key: string; draft: MemberDraft } | null>(null);
  const memberDraft = memberKey ? (memberState?.key === memberKey ? memberState.draft : memberDraftOf(editingMember)) : null;
  const memberReadOnly = !canWrite || locked(editingMember);

  const submitExpense = async (draft: ExpenseDraft, evaluation: DraftEvaluation): Promise<boolean> => {
    const body = expenseBody(draft, evaluation.expense!);
    const original = op === 'edit' && fix?.method !== 'PUT' ? expenseById(sel) : null;
    const diff = original ? changedFields(fieldsOf(original), body) : body;
    if (op !== 'edit' || fix?.method === 'PUT') {
      if (!await save({ type: 'expense.put', id: draft.id, body })) return false;
    } else if (original && Object.keys(diff).length > 0) {
      if (!await save({ type: 'expense.patch', id: original.id, expectedVersion: original.version, body: diff })) return false;
    }
    if (fix) {
      void conflicts?.resolve(fix.id, 'discard');
      close({ op: null, sel: null, conflict: null });
    } else if (op === 'edit') close({ op: 'detail' });
    else close({ op: null, sel: null, copy: null });
    return true;
  };

  const submitRepayment = async (draft: RepaymentDraft, repayment: Repayment): Promise<boolean> => {
    const body = repaymentBody(draft, repayment);
    if (editingRepayment && repayFix?.method !== 'PUT') {
      const { currency, amount, fromId, toId, date, note } = editingRepayment;
      const diff = changedFields<Record<string, unknown>>({ currency, amount, fromId, toId, date, note }, body);
      if (Object.keys(diff).length > 0 && !await save({ type: 'repayment.patch', id: editingRepayment.id, expectedVersion: editingRepayment.version, body: diff })) return false;
    } else if (!await save({ type: 'repayment.put', id: draft.id, body })) return false;
    if (repayFix) void conflicts?.resolve(repayFix.id, 'discard');
    closeRepay();
    return true;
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
  const openMenu = canWrite ? (id: string, x: number, y: number) => setMenu({ id, x, y }) : undefined;

  const settlement = useMemo(() => ledgerSettlement(ledger, currencies ?? []), [ledger, currencies]);
  const openRepay: RepayHandler | undefined = canWrite
    ? (t) => go({ repay: '1', from: t.fromId, to: t.toId, cur: t.currency, amt: String(t.amount) })
    : undefined;
  const openSettle = () => go({ op: 'settle', sel: null });
  const openCurrencies = () => go({ op: 'currencies', sel: null });

  const openRepayFix = canWrite ? (id: string) => go({ repay: id }) : undefined;

  const selected = pageOp === 'detail' ? expenseById(sel) : null;
  const headBtn = (label: string, onClick: () => void, opts: { disabled?: boolean; testId?: string; ariaLabel?: string } = {}) => (
    <button type="button" className={desktop ? 'tp-xp-headbtn tp-btn' : `tp-titlebar-action tp-titlebar-action--labeled${label === '完成' ? ' tp-titlebar-action--done' : ''}`} onClick={onClick} disabled={opts.disabled}
      aria-label={opts.ariaLabel ?? (!desktop && label === '完成' ? '完成' : undefined)} data-testid={opts.testId}>{!desktop && label === '完成' && <Icon name="check" />}{!desktop && label === '完成' ? <span className="tp-titlebar-action-label">{label}</span> : label}</button>
  );

  let opTitle: string | null = null;
  let opBody: ReactNode = null;
  let opAction: ReactNode = null;
  let opBack: (() => void) | null = null;
  if (pageOp === 'detail') {
    opTitle = '支出明細';
    if (selected) {
      opBody = <ExpenseDetail expense={selected} ledger={ledger} currencies={currencies ?? []} pending={pendingIds.includes(selected.id)} canWrite={canWrite}
        onCopy={canWrite ? () => go({ op: 'expense', copy: selected.id }) : undefined}
        onDelete={editable(selected) ? () => askDelete(selected.id) : undefined} />;
      if (editable(selected)) opAction = headBtn('編輯', () => go({ op: 'edit', sel: selected.id }), { testId: 'expense-edit' });
    } else {
      opBody = <div className="tp-xp-op"><p className="tp-xp-sub">找不到這筆支出，可能已被刪除。</p></div>;
    }
    opBack = () => close({ op: null, sel: null });
  } else if (op === 'settle') {
    opTitle = '結算';
    opBody = <SettlementView ledger={ledger} currencies={currencies ?? []} settlement={settlement} canWrite={canWrite} onRepay={openRepay} onOpenRepayment={openRepayFix} onOpenCurrencies={openCurrencies} />;
    opBack = () => close({ op: null, sel: null });
  } else if (op === 'currencies') {
    opTitle = '幣別與匯率';
    opBody = <CurrencySettingsView ledger={ledger} currencies={currencies ?? []} section={currencySection} saveSettings={canWrite ? saveSettings : undefined} />;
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

  const inPane = desktop && isPaneOp(pageOp);
  const pageMode = !desktop && isPaneOp(pageOp);

  const empty = ledger.expenses.length === 0 && ledger.repayments.length === 0;
  const unconfirmed = canWrite && ledger.settings.version === 0 && !!currencySection;

  const emptyState = unconfirmed ? (
    <ExpenseState title="先確認旅行幣別" text="記支出時能選的幣別來自這裡，排第一的是預設幣別。" testId="expense-empty">
      <button type="button" className="tp-btn tp-btn-primary" onClick={openCurrencies}>確認幣別</button>
    </ExpenseState>
  ) : (
    <ExpenseState title="還沒有支出" text={canWrite ? '記下第一筆支出後，這裡會顯示你應收或應付的金額。' : '有人記下支出後，這裡會列出每一筆。'} testId="expense-empty">
      {canWrite && <button type="button" className="tp-btn tp-btn-primary" onClick={openNew} data-testid="expense-empty-add">記支出</button>}
    </ExpenseState>
  );

  const ledgerView = ledger.expenses.length === 0 ? null : desktop ? (
    <section className="tp-form-group" aria-labelledby="tp-xp-ledger-title">
      <h2 id="tp-xp-ledger-title" className="tp-form-group-title">帳本</h2>
      <LedgerTable ledger={ledger} currencies={currencies ?? []} pendingIds={pendingIds} selectedId={pageOp === 'detail' ? sel : null} narrow={inPane}
        onSelect={(id) => go({ op: 'detail', sel: id }, { push: false })} onOpen={(id) => go({ op: 'detail', sel: id }, { push: false })}
        onMenu={openMenu} onDelete={canWrite ? askDelete : undefined} />
    </section>
  ) : (
    <LedgerList ledger={ledger} currencies={currencies ?? []} pendingIds={pendingIds}
      onOpen={(id) => go({ op: 'detail', sel: id })} onMenu={openMenu} onDelete={canWrite ? askDelete : undefined} />
  );

  const confirmPrompt = unconfirmed && !empty && op !== 'currencies'
    ? <div className="tp-xp-group tp-xp-currency" data-testid="expense-currency-confirm">{currencySection}</div>
    : null;

  const main = pageMode ? (
    <div className="tp-xp-op-page" data-testid={`expense-op-${pageOp}`}>
      <style>{EXPENSE_STYLES}</style>
      {opBody}
    </div>
  ) : (
    <div className="tp-xp-inner">
      <style>{EXPENSE_STYLES}</style>
      {banner}
      {!ledger.canWrite && <AlertPanel variant="info" title="你是檢視成員，只能看" />}
      {confirmPrompt}
      {empty ? emptyState : (
        <>
          <ExpenseHero ledger={ledger} currencies={currencies ?? []} settlement={settlement} />
          <HomeSummary ledger={ledger} currencies={currencies ?? []} settlement={settlement} onRepay={openRepay} />
          {ledgerView}
        </>
      )}
    </div>
  );

  const pane = inPane ? (
    <div className="tp-xp-pane" data-testid={`expense-op-${pageOp}`}>
      <style>{EXPENSE_STYLES}</style>
      <StackPanelHeader title={opTitle ?? ''} onBack={op === 'members' && memberKey ? opBack ?? undefined : undefined} onClose={() => { setMemberState(null); closeAll(); }} primaryAction={opAction} />
      <div className="tp-xp-pane-body">{opBody}</div>
    </div>
  ) : null;

  const homeActions = (
    <>
      {canWrite && (
        <button type="button" className="tp-titlebar-action" aria-label="記支出" onClick={openNew} data-testid="expense-add"
          {...shortcutAttrs('new')} title={shortcutTitle('記支出', 'new')}>
          <Icon name="plus" />
          <span className="tp-titlebar-action-label">記支出</span>
        </button>
      )}
      <button ref={moreRef} type="button" className="tp-titlebar-action tp-titlebar-action--icon-only" aria-label="更多" aria-haspopup="menu" aria-expanded={menu?.id === null}
        onClick={() => { const r = moreRef.current!.getBoundingClientRect(); setMenu({ id: null, x: r.right - 200, y: r.bottom + 6 }); }} data-testid="expense-more">
        <Icon name="ellipsis" />
      </button>
    </>
  );

  const moreItems: MenuItem[] = [
    ...(canWrite ? [{ label: '記一筆還款', icon: 'nav-split', onSelect: () => go({ repay: '1', from: null, to: null, cur: null, amt: null }), testId: 'expense-menu-repay' }] : []),
    { label: '結算', icon: 'check', onSelect: openSettle, testId: 'expense-menu-settle' },
    { label: '分帳成員', icon: 'group', onSelect: () => go({ op: 'members', sel: null }), testId: 'expense-menu-members', separatorBefore: true },
    { label: '幣別與匯率', icon: 'swap-horizontal', onSelect: openCurrencies, testId: 'expense-menu-currencies' },
  ];

  const overlays = (
    <>
      {sheetKey && sheetDraft && currencies && (
        <ExpenseSheet key={sheetKey} mode={fix ? 'fix' : op === 'edit' ? 'edit' : 'new'} initialDraft={sheetDraft} ledger={ledger} currencies={currencies}
          onSubmit={submitExpense} onClose={() => close(fix ? { op: null, sel: null, conflict: null } : pageOp === 'detail' ? { op: 'detail', copy: null } : { op: null, sel: null, copy: null })} />
      )}
      {repayKey && repayDraft && currencies && (
        <RepaymentSheet key={repayKey} mode={repayId ? 'fix' : 'new'} initialDraft={repayDraft} suggestedCurrency={repaySuggestion?.currency ?? null} ledger={ledger} currencies={currencies}
          onSubmit={submitRepayment} onClose={closeRepay} />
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
