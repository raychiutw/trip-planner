/**
 * TitleBar — V2 Terracotta page chrome primitive (2026-05-03 PageHeader 退役後唯一)。
 *
 * 用於所有 page (主功能 / settings 子頁 / form 全頁)。簡化 API：
 * title / back / actions / backLabel — 無 eyebrow / meta / variant / align。
 * eyebrow + meta 改用 inline `.tp-page-eyebrow` + `.tp-page-meta` 在 TitleBar
 * 下方第一行 (settings 子頁 + list page 的資訊密度需求)。
 *
 * 視覺對應：docs/design-sessions/terracotta-preview-v2.html Section 23 + .tp-page-titlebar
 *           - Desktop 64px / padding 0 24px / title 20px
 *           - Compact 56px / padding 0 16px / title 18px
 *           - sticky + glass blur 14px + hairline border-bottom
 *
 * CSS：`css/tokens.css` L1226+ `.tp-titlebar`。
 */
import { Children, Fragment, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import Icon from '../shared/Icon';
import TitleBarPrimaryAction from './TitleBarPrimaryAction';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { MQ_COMPACT } from '../../lib/breakpoints';
import { useRegisteredLargeTitle } from '../../contexts/LargeTitleContext';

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
  /**
   * rev2 §10.5：macOS toolbar 式返回 — 顯示可見「‹ <backLabel>」文字（chevron + 文字）。
   * 子頁（collab/explore）用；預設 false = icon-only 44×44（行程詳情）。
   */
  backLabelVisible?: boolean;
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

function useScrollChrome(headerRef: React.RefObject<HTMLElement | null>, largeTitle: HTMLElement | null, external: boolean, enabled: boolean) {
  const [state, setState] = useState({ scrolled: false, collapsed: false });
  useEffect(() => {
    const header = headerRef.current;
    if (!enabled || !header) return;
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
  }, [headerRef, largeTitle, external, enabled]);
  return state;
}

export default function TitleBar({ id, className, title, back, actions, backLabel, backLabelVisible = false, account, backDisabled = false, largeTitle, rootTab = false, switcher }: TitleBarProps) {
  const compact = useMediaQuery(MQ_COMPACT);
  const headerRef = useRef<HTMLElement | null>(null);
  const external = largeTitle === 'external';
  const { scrolled, collapsed } = useScrollChrome(headerRef, useRegisteredLargeTitle(), external, compact);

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
      data-scrolled={compact ? String(scrolled) : undefined}
      data-large-mode={largeTitle}
      data-collapsed={external ? String(collapsed) : undefined}
    >
      {back && (
        <button
          type="button"
          className={backLabelVisible ? 'tp-titlebar-back tp-titlebar-back--labeled' : 'tp-titlebar-back'}
          onClick={back}
          disabled={backDisabled}
          aria-label={backAriaLabel(backLabel)}
        >
          <Icon name={backLabelVisible ? 'chevron-left' : 'arrow-left'} />
          {backLabelVisible && <span className="tp-titlebar-back-label">{backLabel ?? '返回'}</span>}
        </button>
      )}
      {heading}
      {items.length > 0 && (
        <div className="tp-titlebar-actions">
          {others.length > 0 && <div className="tp-titlebar-group">{others}</div>}
          {primary}
        </div>
      )}
      {account}
    </header>
  );
}
