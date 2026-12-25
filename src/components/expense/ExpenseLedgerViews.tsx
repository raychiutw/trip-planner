import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../shared/Icon';
import { useContextMenuTrigger } from '../../hooks/useContextMenuTrigger';
import { clampToViewport, layoutWidth } from '../../lib/menuPosition';
import { categoryLabel, categoryLook, dateLabel, memberName, myPart, myShare, nameWithMe, splitSummary, UNTITLED_EXPENSE } from '../../lib/expense/ledgerView';
import { formatMoney } from '../../lib/expense/money';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger, LedgerExpense } from '../../lib/expense/types';

export interface MenuItem {
  label: string;
  icon?: string;
  onSelect: () => void;
  danger?: boolean;
  separatorBefore?: boolean;
  testId?: string;
}

export function ExpenseMenu({ at, items, label, onClose }: { at: { x: number; y: number }; items: MenuItem[]; label: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPos(clampToViewport(at.x, at.y, el.offsetWidth, el.offsetHeight, layoutWidth(), window.innerHeight));
    el.querySelector<HTMLButtonElement>('button')?.focus();
  }, [at.x, at.y]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    };
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true); };
  }, [onClose]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
  };
  return createPortal(
    <div ref={ref} className="tp-xp-menu" role="menu" aria-label={label} style={{ left: pos.left, top: pos.top }} onKeyDown={onKeyDown} data-testid="expense-menu">
      {items.map((item) => (
        <Fragment key={item.label}>
          {item.separatorBefore && <hr />}
          <button type="button" role="menuitem" data-danger={item.danger ? 'true' : undefined} data-testid={item.testId}
            onClick={() => { onClose(); item.onSelect(); }}>{item.icon && <Icon name={item.icon} />}<span>{item.label}</span></button>
        </Fragment>
      ))}
    </div>,
    document.body,
  );
}

function PartText({ expense, ledger, currencies }: { expense: LedgerExpense; ledger: ExpenseLedger; currencies: readonly CatalogCurrency[] }) {
  const part = myPart(expense, ledger.myMemberId);
  if (!part) return null;
  const money = formatMoney(part.amount, expense.currency, currencies);
  return <>{part.kind === 'lent' ? '你借出' : '你的份'} {money}</>;
}

const LONG_PRESS_MS = 500;
const SWIPE_OPEN = 88;

interface RowProps {
  expense: LedgerExpense;
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  pending: boolean;
  onOpen: () => void;
  onMenu?: (x: number, y: number) => void;
  onDelete?: () => void;
}

function LedgerRow({ expense, ledger, currencies, pending, onOpen, onMenu, onDelete }: RowProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [offset, setOffset] = useState(0);
  const gesture = useRef<{ x: number; y: number; start: number; timer: number | null; moved: boolean; fired: boolean } | null>(null);
  useContextMenuTrigger(onMenu ? ref : undefined, (x, y) => onMenu?.(x, y), onDelete);

  const clear = () => { if (gesture.current?.timer) window.clearTimeout(gesture.current.timer); };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch' || !onMenu) return;
    const { clientX: x, clientY: y } = e;
    gesture.current = { x, y, start: offset, moved: false, fired: false, timer: window.setTimeout(() => {
      if (gesture.current && !gesture.current.moved) { gesture.current.fired = true; onMenu(x, y); }
    }, LONG_PRESS_MS) };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    if (!g.moved && Math.abs(dx) < 10 && Math.abs(e.clientY - g.y) < 10) return;
    if (!g.moved) { g.moved = true; clear(); }
    if (onDelete && Math.abs(dx) > Math.abs(e.clientY - g.y)) setOffset(Math.max(-SWIPE_OPEN * 1.4, Math.min(0, g.start + dx)));
  };
  const onPointerUp = () => {
    const g = gesture.current;
    clear();
    if (g?.moved) setOffset((o) => (o < -SWIPE_OPEN / 2 ? -SWIPE_OPEN : 0));
  };
  const onClick = (e: React.MouseEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (g?.fired || g?.moved) { e.preventDefault(); return; }
    if (offset !== 0) { setOffset(0); return; }
    onOpen();
  };

  return (
    <div className="tp-xp-swipe">
      {onDelete && offset !== 0 && (
        <button type="button" className="tp-xp-swipe-del" onClick={() => { setOffset(0); onDelete(); }} data-testid="expense-swipe-delete">刪除</button>
      )}
      <button ref={ref} type="button" className="tp-xp-row" style={offset ? { transform: `translateX(${offset}px)` } : undefined}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onClick={onClick} data-testid="expense-row" data-expense-id={expense.id}>
        <span className="tp-xp-cat" data-tone={categoryLook(expense.category).tone} aria-hidden="true"><Icon name={categoryLook(expense.category).icon} /></span>
        <span className="tp-xp-row-main">
          <span className="tp-xp-row-title" style={{ display: 'block' }}>{expense.title || UNTITLED_EXPENSE}{expense.createdByBot ? <span className="tp-xp-sub"> · Bot</span> : null}</span>
          <span className="tp-xp-sub" style={{ display: 'block' }}>
            {memberName(ledger, expense.payerId)}付 · {splitSummary(expense)}{pending ? <span className="tp-xp-pending"> · 尚未同步</span> : null}
          </span>
        </span>
        <span style={{ textAlign: 'right' }}>
          <span className="tp-xp-amt" style={{ display: 'block' }}>{formatMoney(expense.amount, expense.currency, currencies)}</span>
          <span className="tp-xp-sub tp-xp-amt" style={{ display: 'block' }}><PartText expense={expense} ledger={ledger} currencies={currencies} /></span>
        </span>
      </button>
    </div>
  );
}

export interface LedgerViewProps {
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  pendingIds: readonly string[];
  onOpen: (id: string) => void;
  onMenu?: (id: string, x: number, y: number) => void;
  onDelete?: (id: string) => void;
}

export function LedgerList({ ledger, currencies, pendingIds, onOpen, onMenu, onDelete }: LedgerViewProps) {
  const groups: { date: string | null; items: LedgerExpense[] }[] = [];
  for (const e of ledger.expenses) {
    const last = groups[groups.length - 1];
    if (last && last.date === e.date) last.items.push(e);
    else groups.push({ date: e.date, items: [e] });
  }
  return (
    <div data-testid="expense-ledger-list">
      {groups.map((g) => (
        <section key={g.date ?? 'none'} aria-label={dateLabel(g.date)}>
          <div className="tp-form-group-title tp-xp-date" aria-hidden="true">{dateLabel(g.date)}</div>
          <div className="tp-xp-group">
            {g.items.map((e) => (
              <LedgerRow key={e.id} expense={e} ledger={ledger} currencies={currencies} pending={pendingIds.includes(e.id)}
                onOpen={() => onOpen(e.id)}
                onMenu={onMenu ? (x, y) => onMenu(e.id, x, y) : undefined}
                onDelete={onDelete ? () => onDelete(e.id) : undefined} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function TableRow({ expense, ledger, currencies, pending, selected, onSelect, onOpen, onMenu, onDelete }: RowProps & { selected: boolean; onSelect: () => void }) {
  const ref = useRef<HTMLTableRowElement>(null);
  useContextMenuTrigger(onMenu ? ref : undefined, (x, y) => { onSelect(); onMenu?.(x, y); }, onDelete);
  const category = categoryLabel(expense.category);
  const share = myShare(expense, ledger.myMemberId);
  return (
    <tr ref={ref} aria-selected={selected} tabIndex={0} onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      data-testid="expense-row" data-expense-id={expense.id}>
      <td className="tp-xp-opt">{dateLabel(expense.date)}</td>
      <td className="t"><span className="tp-xp-row-title">{expense.title || UNTITLED_EXPENSE}</span>{category && <span className="tp-xp-tag" data-tone={categoryLook(expense.category).tone}>{category}</span>}{expense.createdByBot ? <span className="tp-xp-sub"> · Bot</span> : null}{pending ? <span className="tp-xp-pending"> · 尚未同步</span> : null}</td>
      <td>{nameWithMe(ledger, expense.payerId)}</td>
      <td className="tp-xp-opt">{splitSummary(expense)}</td>
      <td className="r">{formatMoney(expense.amount, expense.currency, currencies)}</td>
      <td className="r">{share > 0 ? formatMoney(share, expense.currency, currencies) : '—'}</td>
    </tr>
  );
}

export function LedgerTable({ ledger, currencies, pendingIds, selectedId, narrow, onSelect, onOpen, onMenu, onDelete }: LedgerViewProps & { selectedId: string | null; narrow: boolean; onSelect: (id: string) => void }) {
  return (
    <div className={`tp-xp-table-wrap${narrow ? ' tp-xp-narrow' : ''}`}>
      <table className="tp-xp-table" aria-label="帳本" data-testid="expense-ledger-table">
        <thead>
          <tr><th className="tp-xp-opt">日期</th><th>名稱</th><th>付款人</th><th className="tp-xp-opt">分攤</th><th className="r">金額</th><th className="r">你的份</th></tr>
        </thead>
        <tbody>
          {ledger.expenses.map((e) => (
            <TableRow key={e.id} expense={e} ledger={ledger} currencies={currencies} pending={pendingIds.includes(e.id)} selected={selectedId === e.id}
              onSelect={() => onSelect(e.id)} onOpen={() => onOpen(e.id)}
              onMenu={onMenu ? (x, y) => onMenu(e.id, x, y) : undefined}
              onDelete={onDelete ? () => onDelete(e.id) : undefined} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
