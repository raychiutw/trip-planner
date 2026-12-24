/**
 * StackPanelHeader — rev2 共用堆疊面板 header（owner 2026-07-17 Image #4/#5）。
 *
 * 左上只有一顆：第一層是「✕」關閉；更深一層與手機整頁是「‹」，只退一階（#1922）。
 * 桌機右欄堆疊面板 + 手機全頁 drill-down 共用。
 */
import type { ReactNode } from 'react';
import Icon from '../shared/Icon';

export interface StackPanelHeaderProps {
  title?: ReactNode;
  /** 有值 → 左上是「‹」返上一層；沒有 → 左上是「✕」。 */
  onBack?: () => void;
  /** 左上「✕」關閉。 */
  onClose: () => void;
  /**
   * 標題的 heading level。桌機右欄 panel 旁邊的中欄行程詳情已有 h1，這裡維持 2；
   * 手機整頁下鑽（沒有別的 h1）傳 1，頁面才有恰好一個 h1（#1445 F11）。
   */
  headingLevel?: 1 | 2;
  /** 右側主要動作 slot（#1559：表單頁的建立／完成／儲存），或其他單一動作。 */
  primaryAction?: ReactNode;
  /** 送出中：左上按鈕停用，避免中途離開。 */
  busy?: boolean;
}

export const STACK_PANEL_HEADER_STYLES = `
.tp-stack-head {
  display: grid; grid-template-columns: minmax(min-content, 1fr) minmax(0, auto) minmax(min-content, 1fr);
  align-items: center; gap: 10px;
  /* owner 2026-07-21（第二輪回報 #3）：第三欄 panel header 沒跟中欄 TitleBar
   * 等高 —— TitleBar 用 --titlebar-h（64px 桌機 / 56px compact，見 tokens.css）,
   * 這裡原本寫死 52px。改共用同一個 token 來源，兩欄視覺才對齊。safe-area-inset-top
   * 的處理也比照 .tp-titlebar（iOS PWA standalone 需要）。 */
  height: calc(var(--titlebar-h) + env(safe-area-inset-top, 0px));
  padding: env(safe-area-inset-top, 0px) 8px 0 6px;
  flex-shrink: 0;
  /* 桌機右欄 panel / 手機全頁 drill-down 都以外層為 scroll container，header
   * 需 sticky top 才不隨內容捲走（比照 TitleBar sticky glass chrome）。
   * z-index 10 給操作頁內 sticky 子元素（sub-header / dropdown）headroom，
   * 仍低於 app-level nav（--z-sticky-nav: 200）。 */
  position: sticky; top: 0; z-index: 10;
}
.tp-stack-head-title {
  min-width: 0; text-align: center;
  font-size: var(--font-size-headline); font-weight: 600;
  color: var(--color-foreground);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.tp-stack-head-side { display: flex; min-width: 44px; align-items: center; justify-content: flex-end; }
`;

export default function StackPanelHeader({ title, onBack, onClose, headingLevel = 2, primaryAction, busy = false }: StackPanelHeaderProps) {
  return (
    <>
      <style>{STACK_PANEL_HEADER_STYLES}</style>
      <div className="tp-stack-head" data-testid="stack-panel-header">
        <span className="tp-form-bar-shade tp-glass" aria-hidden="true" />
        <button
          type="button"
          className="tp-form-bar-btn tp-btn tp-btn-circle"
          aria-label={onBack ? '返回上一層' : '關閉'}
          title={onBack ? '返回上一層' : '關閉'}
          onClick={onBack ?? onClose}
          disabled={busy}
          data-testid={onBack ? 'stack-panel-back' : 'stack-panel-close'}
        >
          <Icon name={onBack ? 'chevron-left' : 'x-mark'} />
        </button>
        {title ? (
          <span className="tp-stack-head-title" role="heading" aria-level={headingLevel} title={typeof title === 'string' ? title : undefined}>{title}</span>
        ) : (
          <span aria-hidden="true" />
        )}
        <span className="tp-stack-head-side">{primaryAction}</span>
      </div>
    </>
  );
}
