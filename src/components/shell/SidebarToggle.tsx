/** 側欄切換鈕（#1708）：側欄看得到時在側欄最下面，收起後浮在主區左上（AppShell 渲染 float 版）。 */
import type { Ref } from 'react';
import { toggleSidebar, useSidebarState } from '../../lib/sidebarCollapse';
import { shortcutAttrs, shortcutTitle } from '../../lib/globalShortcuts';

export default function SidebarToggle({ float = false, inert, ref }: { float?: boolean; inert?: boolean; ref?: Ref<HTMLButtonElement> }) {
  const state = useSidebarState();
  const collapsed = state === 'hidden';
  const label = collapsed ? '顯示側欄' : '隱藏側欄';
  return (
    <button
      ref={ref}
      type="button"
      id={float ? 'sidebar-toggle' : undefined}
      className={float ? 'tp-sidebar-toggle tp-sidebar-toggle-float' : 'tp-sidebar-toggle'}
      aria-label={label}
      title={shortcutTitle(label, 'sidebar')}
      aria-expanded={!collapsed}
      aria-controls="desktop-sidebar"
      data-testid={float ? 'sidebar-toggle-float' : 'sidebar-toggle'}
      inert={inert}
      onClick={toggleSidebar}
      {...shortcutAttrs('sidebar')}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4.5" width="18" height="15" rx="3" /><path d="M9.5 4.5v15" />
      </svg>
    </button>
  );
}
