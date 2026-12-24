/**
 * TitleBar — V2 Terracotta page chrome primitive (2026-05-03 PageHeader 退役後唯一)。
 *
 * 用於所有 page (主功能 / settings 子頁 / form 全頁)。簡化 API：
 * title / back / cancel / confirm / actions / backLabel — 無 eyebrow / meta / variant / align。
 * eyebrow + meta 改用 inline `.tp-page-eyebrow` + `.tp-page-meta` 在 TitleBar
 * 下方第一行 (settings 子頁 + list page 的資訊密度需求)。
 *
 * 視覺對應：docs/design-sessions/terracotta-preview-v2.html Section 23 + .tp-page-titlebar
 *           - Desktop 64px / padding 0 24px / title 20px
 *           - Compact 56px / padding 0 16px / title 18px
 *           - sticky、透明、沒有分隔線；捲動後頂部遮蔽
 *
 * CSS：`css/tokens.css` L1226+ `.tp-titlebar`。
 */
import { Children, Fragment, isValidElement, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import Icon from '../shared/Icon';
import TitleBarPrimaryAction from './TitleBarPrimaryAction';
import { useSheetBehavior } from '../../hooks/useSheetBehavior';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { MQ_COMPACT } from '../../lib/breakpoints';
import { useRegisteredLargeTitle } from '../../contexts/LargeTitleContext';
import { useSheetMode } from '../../contexts/SheetModeContext';

export interface TitleBarProps {
  /** Optional DOM id for pages that align scroll offsets to the sticky chrome. */
  id?: string;
  /** Optional extra class for page-specific print / scroll rules. */
  className?: string;
  /** Page title — primary identity. ReactNode 允許 inline accent span / `<br/>`。 */
  title: ReactNode;
  /** 提供 callback 即顯示左側 44×44 返回 button（HIG 最小觸控區；行程詳情頁專用）。 */
  back?: () => void;
  /** 右側 actions slot（icon button、menu trigger、primary button）。 */
  actions?: ReactNode;
  /** 返回 button 的 aria-label，預設「返回」。 */
  backLabel?: string;
  /** 填表頁左側的 ✕；和 back 二選一。 */
  cancel?: () => void;
  /** ✕ 的 aria-label，預設「取消」。 */
  cancelLabel?: string;
  /** 有還沒送出的內容：按 ✕ 先問是否捨棄。 */
  dirty?: boolean;
  /** 右側的 ✓。 */
  confirm?: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; testId?: string };
  /** rev2：手機統一 header 右上帳號圓圈（<AccountCircle/>）。桌機由 CSS 隱藏。 */
  account?: ReactNode;
  /** 送出中：返回鈕停用，避免表單送出途中離開（#1559）。 */
  backDisabled?: boolean;
  largeTitle?: 'external';
  rootTab?: boolean;
  switcher?: ReactNode;
}

function backAriaLabel(destination: string | undefined): string {
  if (!destination) return '返回';
  return /^[A-Za-z0-9]/.test(destination) ? `返回 ${destination}` : `返回${destination}`;
}

function flatten(node: ReactNode): ReactNode[] {
  return Children.toArray(node).flatMap((child) =>
    isValidElement(child) && child.type === Fragment
      ? flatten((child as ReactElement<{ children?: ReactNode }>).props.children)
      : [child],
  );
}

function useScrollChrome(headerRef: React.RefObject<HTMLElement | null>, largeTitle: HTMLElement | null, external: boolean) {
  const [state, setState] = useState({ scrolled: false, collapsed: false });
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const compute = () => {
      let scrolled = window.scrollY > 0;
      for (let el = header.parentElement; el && !scrolled; el = el.parentElement) {
        if (el.scrollTop > 0) scrolled = true;
      }
      const collapsed = external
        && (!largeTitle || largeTitle.getBoundingClientRect().bottom <= header.getBoundingClientRect().bottom);
      setState((prev) => (prev.scrolled === scrolled && prev.collapsed === collapsed ? prev : { scrolled, collapsed }));
    };
    compute();
    document.addEventListener('scroll', compute, { capture: true, passive: true });
    window.addEventListener('resize', compute);
    return () => {
      document.removeEventListener('scroll', compute, { capture: true });
      window.removeEventListener('resize', compute);
    };
  }, [headerRef, largeTitle, external]);
  return state;
}

export default function TitleBar({ id, className, title, back, actions, backLabel, cancel, cancelLabel = '取消', dirty = false, confirm, account, backDisabled = false, largeTitle, rootTab = false, switcher }: TitleBarProps) {
  const compact = useMediaQuery(MQ_COMPACT);
  const headerRef = useRef<HTMLElement | null>(null);
  const external = largeTitle === 'external';
  const { scrolled, collapsed } = useScrollChrome(headerRef, useRegisteredLargeTitle(), external);

  const { inSheet } = useSheetMode();
  const [confirming, setConfirming] = useState(false);
  const stay = useCallback(() => setConfirming(false), []);
  const { panelRef: discardRef, handlePanelKeyDown } = useSheetBehavior(confirming, stay, { modal: false });
  const centered = !external && !switcher && !!(back || cancel) && (compact || inSheet);

  const items = flatten(actions);
  const primary = items.filter((c) => isValidElement(c) && c.type === TitleBarPrimaryAction);
  const others = items.filter((c) => !primary.includes(c));

  const headerClass = className ? `tp-titlebar ${className}` : 'tp-titlebar';
  let heading: ReactNode;
  if (switcher) {
    heading = (
      <>
        <h1 className="sr-only">{title}</h1>
        <div className="tp-titlebar-title" data-titlebar-title="true">{switcher}</div>
      </>
    );
  } else if (external) {
    heading = <div className="tp-titlebar-title tp-titlebar-title--inline" data-titlebar-title="true">{title}</div>;
  } else {
    heading = (
      <h1 className="tp-titlebar-title" data-titlebar-title="true">
        {rootTab && compact ? <span className="sr-only">{title}</span> : title}
      </h1>
    );
  }

  return (
    <header
      ref={headerRef}
      id={id}
      className={headerClass}
      data-titlebar="true"
      data-testid="titlebar"
      data-scrolled={String(scrolled)}
      data-centered={centered || undefined}
      data-large-mode={largeTitle}
      data-collapsed={external ? String(collapsed) : undefined}
    >
      {(back || cancel) && (
        <button
          type="button"
          className="tp-titlebar-back"
          onClick={back ?? (dirty ? () => setConfirming(true) : cancel)}
          disabled={backDisabled || confirm?.busy}
          aria-label={back ? backAriaLabel(backLabel) : cancelLabel}
          title={back ? backAriaLabel(backLabel) : cancelLabel}
        >
          <Icon name={back ? 'chevron-left' : 'x-mark'} />
        </button>
      )}
      {heading}
      {(items.length > 0 || confirm) && (
        <div className="tp-titlebar-actions">
          {others.length > 0 && <div className="tp-titlebar-group">{others}</div>}
          {primary}
          {confirm && (
            <button
              type="button"
              className="tp-form-bar-btn tp-btn tp-btn-circle tp-btn-primary"
              onClick={confirm.onPress}
              disabled={confirm.disabled || confirm.busy}
              aria-busy={confirm.busy || undefined}
              aria-label={confirm.label}
              title={confirm.label}
              data-testid={confirm.testId}
            >
              {confirm.busy ? <span className="tp-form-bar-spinner" aria-hidden="true" /> : <Icon name="check" />}
            </button>
          )}
        </div>
      )}
      {account}
      {confirming && (
        <>
          <div className="tp-form-discard-scrim" onClick={stay} />
          <div ref={discardRef} tabIndex={-1} role="dialog" aria-label="還有沒儲存的變更" className="tp-form-discard" onKeyDown={handlePanelKeyDown}>
            <button type="button" className="tp-form-discard-btn tp-btn tp-btn-destructive" onClick={() => { stay(); cancel?.(); }} data-testid="titlebar-discard">捨棄變更</button>
          </div>
        </>
      )}
    </header>
  );
}
