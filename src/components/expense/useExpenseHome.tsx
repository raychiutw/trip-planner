import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import Icon from '../shared/Icon';
import AlertPanel from '../shared/AlertPanel';
import ErrorBanner from '../shared/ErrorBanner';
import ConfirmModal from '../shared/ConfirmModal';
import PageState from '../shared/PageState';
import StackPanelHeader from '../shell/StackPanelHeader';
import ExpenseSheet from './ExpenseSheet';
import RepaymentSheet from './RepaymentSheet';
import { draftFromRepayment, newRepaymentDraft, repaymentBody, type RepaymentDraft, type RepaymentSuggestion } from '../../lib/expense/repaymentDraft';
import ExpenseDetail from './ExpenseDetail';
import { ExpenseMenu, LedgerList, LedgerTable, type MenuItem } from './ExpenseLedgerViews';
import { MemberList, MemberSheet, type MemberDraft } from './ExpenseMembers';
import { EXPENSE_STYLES } from './expenseStyles';
import { CurrencySheet, ExpenseHero, HomeSummary, SettlementView, type RepayHandler, type SaveSettlementSettings } from './ExpenseSettlement';
import { ledgerSettlement } from '../../lib/expense/settlementView';
import { isPaneOp, useExpenseUrlState, type ExpenseOp } from './useExpenseUrlState';
import { useExpenseShortcuts } from './useExpenseShortcuts';
import { shortcutAttrs, shortcutTitle } from '../../lib/globalShortcuts';
import { newClientId } from '../../lib/expense/clientId';
import { draftFromExpense, expenseBody, newExpenseDraft, type DraftEvaluation, type ExpenseDraft } from '../../lib/expense/expenseDraft';
import { changedFields, todayIso, UNTITLED_EXPENSE } from '../../lib/expense/ledgerView';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { LedgerOp } from '../../lib/expense/localLedger';
import type { Repayment } from '../../lib/splitCore';
import type { ExpenseLedger, ExpenseMember, LedgerExpense, LedgerRepayment } from '../../lib/expense/types';
import type { ConflictRecord } from '../../lib/offline/conflictStore';
import { asFields } from '../../lib/offline/fieldMerge';
import { reopenConflict, reopenedOnLatest } from '../../lib/offline/reopenConflict';
import { FIELD_GROUPS } from '../../lib/expense/ops';
import { labelsOf, parseConflictPath, type ConflictEntity } from '../../lib/expenseConflictView';

export interface ExpenseConflictAccess {
  items: readonly ConflictRecord[];
  resolve: (seen: ConflictRecord, choice: 'fixed') => Promise<unknown>;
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
  placeholder?: ReactNode;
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

type Deletion =
  | { kind: 'expense'; expense: LedgerExpense }
  | { kind: 'member'; member: ExpenseMember };

const deletionName = (d: Deletion) => (d.kind === 'expense' ? d.expense.title || UNTITLED_EXPENSE : d.member.name);

function referenced(ledger: ExpenseLedger, memberId: string): boolean {
  return ledger.expenses.some((e) => e.payerId === memberId || e.splits.some((s) => s.memberId === memberId));
}

interface Opened<Draft, Row> {
  draft: Draft;
  base: Row | null;
  fix?: ConflictRecord | null;
  clashes?: string[];
}

function editOf<Row extends object>({ base, fix, clashes }: Opened<unknown, Row>, form: Record<string, unknown>, current: Row | null, entity: keyof typeof FIELD_GROUPS) {
  return base && reopenedOnLatest({ base, clashes, fix }, form, fix ? current : null, FIELD_GROUPS[entity]);
}

function openFix<Draft, Row extends object>(fix: ConflictRecord, row: Row | null, entity: keyof typeof FIELD_GROUPS, draftOf: (fields: Row) => Draft): Opened<Draft, Row> | null {
  const reopened = reopenConflict(fix, row as Record<string, unknown> | null, FIELD_GROUPS[entity]);
  return reopened && { draft: draftOf(reopened.fields as Row), base: fix.method === 'PUT' ? null : row, fix, clashes: reopened.clashes };
}

function useOpened<T>(key: string | null, open: () => T | null): T | null {
  const [opened, setOpened] = useState<{ key: string; value: T } | null>(null);
  if (key !== null && opened?.key === key) return opened.value;
  const value = key === null ? null : open();
  if (key !== null && value !== null) setOpened({ key, value });
  else if (opened) setOpened(null);
  return value;
}

function useOpenedConflict(id: string | null, live: ConflictRecord | null): ConflictRecord | null {
  const [held, setHeld] = useState<ConflictRecord | null>(null);
  const next = live ?? (id !== null && String(held?.id) === id ? held : null);
  if (next !== held) setHeld(next);
  return next;
}

export function useExpenseHome({ ledger, canWrite, currencies, submit, desktop, pendingIds = [], today, banner, placeholder, conflicts, saveSettings, currencySection }: ExpenseHomeOptions): ExpenseHome {
  const { params, op, sel, copyId, conflictId, go, close, closeAll } = useExpenseUrlState();
  const [menu, setMenu] = useState<{ id: string | null; x: number; y: number } | null>(null);
  const [confirm, setConfirm] = useState<Deletion | null>(null);
  const [failedDeletion, setFailedDeletion] = useState<Deletion | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  const expenseById = (id: string | null) => (id ? ledger.expenses.find((e) => e.id === id) ?? null : null);
  const memberById = (id: string | null) => (id ? ledger.members.find((m) => m.id === id) ?? null : null);
  const locked = (record: { id: string; version: number } | null) => !!record && record.version === 0 && pendingIds.includes(record.id);
  const editable = (e: LedgerExpense | null) => canWrite && !!e && e.version > 0;

  const save = useCallback((op: LedgerOp) => submit(op).then(() => true, () => false), [submit]);
  const remove = (d: Deletion) => {
    setFailedDeletion(null);
    const { id, version } = d.kind === 'expense' ? d.expense : d.member;
    void save({ type: d.kind === 'expense' ? 'expense.delete' : 'expenseMember.delete', id, expectedVersion: version })
      .then((saved) => { if (!saved) setFailedDeletion(d); });
  };
  const deletionAlert = (kind: Deletion['kind']) => failedDeletion?.kind === kind && (
    <ErrorBanner className="tp-xp-save-error" message={`沒有刪除「${deletionName(failedDeletion)}」。請確認你有這趟行程分帳的修改權限，再試一次。`} testId="expense-save-error"
      action={{ label: '重試', onClick: () => remove(failedDeletion) }} />
  );

  const pageOp: ExpenseOp = (op === 'edit' || op === 'expense') && expenseById(sel) ? 'detail' : op === 'currencies' && params.get('under') === 'settle' ? 'settle' : op;
  const openNew = useCallback(() => { if (canWrite) go({ op: 'expense', copy: null }); }, [canWrite, go]);

  useExpenseShortcuts({ desktop, canWrite, op, repayOpen: !!params.get('repay'), overlayOpen: !!menu || !!confirm, openNew, closeAll });

  const openedConflict = useOpenedConflict(conflictId, conflicts?.items.find((c) => String(c.id) === conflictId) ?? null);
  const conflictOf = (entity: ConflictEntity, id: string | null) => {
    if (!openedConflict || !id) return null;
    const at = parseConflictPath(openedConflict.path);
    return at.entity === entity && at.entityId === id ? openedConflict : null;
  };
  const fix = op === 'edit' ? conflictOf('expense', sel) : null;
  const sheetKey = op === 'expense' ? `new:${copyId ?? ''}` : op === 'edit' ? `edit:${sel ?? ''}:${fix?.id ?? ''}` : null;
  const sheet = useOpened<Opened<ExpenseDraft, LedgerExpense>>(currencies && canWrite ? sheetKey : null, () => {
    if (!currencies) return null;
    const day = today ?? todayIso();
    const source = op === 'edit' ? expenseById(sel) : expenseById(copyId);
    if (op === 'edit') {
      if (fix) return openFix(fix, source, 'expense', (fields) => draftFromExpense({ ...fields, id: sel! }, ledger, currencies));
      return source && editable(source) ? { draft: draftFromExpense(source, ledger, currencies), base: source } : null;
    }
    return { draft: source ? { ...draftFromExpense(source, ledger, currencies), id: newClientId(), date: day } : newExpenseDraft(ledger, newClientId(), day), base: null };
  });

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
  const repayKey = repayId ? `fix:${repayId}:${repayFix?.id ?? ''}` : repayParam ? `repay:${params.get('from') ?? ''}:${params.get('to') ?? ''}:${params.get('cur') ?? ''}:${params.get('amt') ?? ''}` : null;
  const repay = useOpened<Opened<RepaymentDraft, LedgerRepayment>>(currencies && canWrite ? repayKey : null, () => {
    if (!currencies) return null;
    if (!repayId) return { draft: newRepaymentDraft(ledger, newClientId(), today ?? todayIso(), currencies, repaySuggestion), base: null };
    if (repayFix) return openFix(repayFix, editingRepayment, 'repayment', (fields) => draftFromRepayment({ ...fields, id: repayId }, currencies));
    return editingRepayment && { draft: draftFromRepayment(editingRepayment, currencies), base: editingRepayment };
  });
  const closeRepay = () => close({ repay: null, from: null, to: null, cur: null, amt: null, conflict: null });

  const memberKey = op === 'members' && sel ? sel : null;
  const editingMember = memberKey && memberKey !== NEW_MEMBER ? memberById(memberKey) : null;
  const memberBase = useOpened(memberKey, () => editingMember);
  const memberReadOnly = !canWrite || locked(editingMember);

  const expenseEdit = (form: Record<string, unknown>) => sheet && editOf(sheet, form, expenseById(sheet.base?.id ?? null), 'expense');
  const repaymentEdit = (form: Record<string, unknown>) => repay && editOf(repay, form, editingRepayment, 'repayment');

  const submitExpense = async (draft: ExpenseDraft, evaluation: DraftEvaluation): Promise<boolean> => {
    const body = expenseBody(draft, evaluation.expense!);
    const edit = expenseEdit(body);
    if (!edit) {
      if (!await save({ type: 'expense.put', id: draft.id, body, base: asFields(sheet?.fix?.body) ?? undefined })) return false;
    } else if (Object.keys(edit.changes).length > 0 && !await save({ type: 'expense.patch', id: edit.base.id, expectedVersion: edit.base.version, body: edit.changes, base: edit.base })) return false;
    if (sheet?.fix) {
      void conflicts?.resolve(sheet.fix, 'fixed');
      close({ op: null, sel: null, conflict: null });
    } else if (op === 'edit') close({ op: 'detail' });
    else close({ op: null, sel: null, copy: null });
    return true;
  };

  const submitRepayment = async (draft: RepaymentDraft, repayment: Repayment): Promise<boolean> => {
    const body = repaymentBody(draft, repayment);
    const edit = repaymentEdit(body);
    if (edit) {
      if (Object.keys(edit.changes).length > 0 && !await save({ type: 'repayment.patch', id: edit.base.id, expectedVersion: edit.base.version, body: edit.changes, base: edit.base })) return false;
    } else if (!await save({ type: 'repayment.put', id: draft.id, body, base: asFields(repay?.fix?.body) ?? undefined })) return false;
    if (repay?.fix) void conflicts?.resolve(repay.fix, 'fixed');
    closeRepay();
    return true;
  };

  const submitMember = async (draft: MemberDraft): Promise<boolean> => {
    const payload = { name: draft.name.trim(), userId: draft.userId || null, defaultIncluded: draft.defaultIncluded, defaultShares: draft.defaultShares };
    if (memberBase) {
      const before = { name: memberBase.name, userId: memberBase.userId, defaultIncluded: memberBase.defaultIncluded, defaultShares: memberBase.defaultShares };
      const diff = changedFields(before, payload);
      if (Object.keys(diff).length > 0 && !await save({ type: 'expenseMember.patch', id: memberBase.id, expectedVersion: memberBase.version, body: diff, base: memberBase })) return false;
    } else {
      const { userId: _userId, ...body } = payload;
      if (!await save({ type: 'expenseMember.put', id: newClientId(), body })) return false;
    }
    close({ sel: null });
    return true;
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
  const openCurrencies = () => go({ op: 'currencies', sel: null, under: op === 'settle' ? 'settle' : null });
  const closeCurrencies = () => close({ op: params.get('under') === 'settle' ? 'settle' : null, under: null });

  const openRepayFix = canWrite ? (id: string) => go({ repay: id }) : undefined;

  const selected = pageOp === 'detail' ? expenseById(sel) : null;
  const editAction = (onClick: () => void) => (
    <button type="button" className={desktop ? 'tp-xp-headbtn tp-btn' : 'tp-titlebar-action tp-titlebar-action--labeled'} onClick={onClick} data-testid="expense-edit">編輯</button>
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
      if (editable(selected)) opAction = editAction(() => go({ op: 'edit', sel: selected.id }));
    } else {
      opBody = <div className="tp-xp-op"><p className="tp-xp-sub">找不到這筆支出，可能已被刪除。</p></div>;
    }
    opBack = () => close({ op: null, sel: null });
  } else if (pageOp === 'settle') {
    opTitle = '結算';
    opBody = <SettlementView key={ledger.tripId} ledger={ledger} currencies={currencies ?? []} settlement={settlement} canWrite={canWrite} onRepay={openRepay} onOpenRepayment={openRepayFix} onOpenCurrencies={openCurrencies} />;
    opBack = () => close({ op: null, sel: null });
  } else if (op === 'members') {
    opTitle = '分帳成員';
    opBody = <MemberList alert={deletionAlert('member')} ledger={ledger} onOpen={(id) => go({ sel: id })} missing={!!memberKey && memberKey !== NEW_MEMBER && !editingMember} />;
    if (canWrite) opAction = (
      <button type="button" className={desktop ? 'tp-form-bar-btn tp-btn tp-btn-circle' : 'tp-titlebar-action tp-titlebar-action--icon-only'} aria-label="新增成員" title="新增成員"
        onClick={() => go({ sel: NEW_MEMBER })} data-testid="expense-member-add"><Icon name="plus" /></button>
    );
    opBack = () => close({ op: null, sel: null });
  }

  if (placeholder !== undefined) {
    return {
      main: (
        <div className="tp-xp-inner">
          <style>{EXPENSE_STYLES}</style>
          {banner}
          {placeholder}
        </div>
      ),
      pane: null,
      overlays: null,
      actions: null,
      opTitle: null,
      back: null,
    };
  }

  const inPane = desktop && isPaneOp(pageOp);
  const pageMode = !desktop && isPaneOp(pageOp);

  const empty = ledger.expenses.length === 0 && ledger.repayments.length === 0;
  const unconfirmed = canWrite && ledger.settings.version === 0 && !!currencySection;

  const emptyState = unconfirmed ? (
    <PageState icon="nav-split" title="先確認旅行幣別" text="記支出時能選的幣別來自這裡，排第一的是預設幣別。" testId="expense-empty">
      <button type="button" className="tp-btn tp-btn-primary" onClick={openCurrencies}>確認幣別</button>
    </PageState>
  ) : (
    <PageState icon="nav-split" title="還沒有支出" text={canWrite ? '記下第一筆支出後，這裡會顯示你應收或應付的金額。' : '有人記下支出後，這裡會列出每一筆。'} testId="expense-empty">
      {canWrite && <button type="button" className="tp-btn tp-btn-primary" onClick={openNew} data-testid="expense-empty-add">記支出</button>}
    </PageState>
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
      {deletionAlert('expense')}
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
      <StackPanelHeader title={opTitle ?? ''} onClose={closeAll} primaryAction={opAction} />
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
      {sheetKey && sheet && currencies && (
        <ExpenseSheet key={sheetKey} mode={fix ? 'fix' : op === 'edit' ? 'edit' : 'new'} initialDraft={sheet.draft} ledger={ledger} currencies={currencies}
          clashesOf={(draft, evaluation) => labelsOf(evaluation.expense ? expenseEdit(expenseBody(draft, evaluation.expense))?.clashes ?? [] : [])}
          onSubmit={submitExpense} onClose={() => close(fix ? { op: null, sel: null, conflict: null } : pageOp === 'detail' ? { op: 'detail', copy: null } : { op: null, sel: null, copy: null })} />
      )}
      {repayKey && repay && currencies && (
        <RepaymentSheet key={repayKey} mode={repayId ? 'fix' : 'new'} initialDraft={repay.draft} suggestedCurrency={repaySuggestion?.currency ?? null} ledger={ledger} currencies={currencies}
          clashesOf={(draft, repayment) => labelsOf(repayment ? repaymentEdit(repaymentBody(draft, repayment))?.clashes ?? [] : [])}
          onSubmit={submitRepayment} onClose={closeRepay} />
      )}
      {memberKey && (editingMember || (memberKey === NEW_MEMBER && canWrite)) && (
        <MemberSheet key={memberKey} ledger={ledger} member={editingMember} readOnly={memberReadOnly} unsynced={canWrite && locked(editingMember)}
          onSubmit={submitMember} onClose={() => close({ sel: null })}
          onDelete={editingMember && !memberReadOnly && !referenced(ledger, editingMember.id) ? () => setConfirm({ kind: 'member', member: editingMember }) : undefined} />
      )}
      {op === 'currencies' && (
        <CurrencySheet ledger={ledger} currencies={currencies ?? []} section={currencySection} saveSettings={canWrite ? saveSettings : undefined} onClose={closeCurrencies} />
      )}
      {menu && (
        <ExpenseMenu at={menu} label={menu.id ? '支出動作' : '更多'} onClose={() => setMenu(null)}
          items={menu.id ? menuItems(menu.id) : moreItems} />
      )}
      <ConfirmModal
        open={confirm !== null}
        title={confirm ? `刪除「${deletionName(confirm)}」？` : ''}
        message={confirm?.kind === 'member' ? '這位成員會從分帳成員移除，之後不能再選。' : '這筆支出會從帳本永久刪除，結算也會跟著更新。'}
        confirmLabel={confirm?.kind === 'member' ? '刪除成員' : '刪除支出'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          remove(confirm);
          if (confirm.kind === 'member') close({ sel: null });
          else if (op === 'detail' && sel === confirm.expense.id) close({ op: null, sel: null });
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
