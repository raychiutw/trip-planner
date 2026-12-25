/**
 * StackPanelHeader — rev2 共用堆疊面板 header（‹ 前一頁 / ✕ 整個關閉）。
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import StackPanelHeader, { STACK_PANEL_HEADER_STYLES } from '../../src/components/shell/StackPanelHeader';

describe('StackPanelHeader — rev2 共用堆疊面板 header', () => {
  it('有上一層 → 只有「‹」，不同時出現 ✕（#1922）', () => {
    const onBack = vi.fn();
    const onClose = vi.fn();
    const { getAllByRole } = render(<StackPanelHeader title="清水寺" onBack={onBack} onClose={onClose} />);
    const buttons = getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['返回上一層']);
    buttons[0]!.click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('第一層 → 只有「✕」，在標題左邊（#1922）', () => {
    const onClose = vi.fn();
    const { getAllByRole, getByRole } = render(<StackPanelHeader title="異動紀錄" onClose={onClose} />);
    const buttons = getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['關閉']);
    expect(buttons[0]!.compareDocumentPosition(getByRole('heading')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    buttons[0]!.click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('右側可以放一個動作', () => {
    const { getAllByRole } = render(<StackPanelHeader title="分享連結" onClose={() => {}} primaryAction={<button type="button" aria-label="建立分享連結" />} />);
    expect(getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['關閉', '建立分享連結']);
  });

  // G-H6a（HIG 44pt hit target）：‹/✕ 是全 6 個操作頁共用的主控件，
  // 舊值 38×38 低於 Apple HIG 最小觸控區。改用 --spacing-tap-min（44px）。
  it('G-H6a: ‹/✕ 觸控區用 --spacing-tap-min（44pt），不再是 38px', () => {
    expect(STACK_PANEL_HEADER_STYLES).not.toContain('38px');
    const { getByRole } = render(<StackPanelHeader title="分享連結" onClose={() => {}} />);
    expect(getByRole('button', { name: '關閉' })).toHaveClass('tp-btn-circle');
  });

  // owner 2026-07-21（第二輪回報 #3）：第三欄 StackPanelHeader 沒有跟中欄 TitleBar
  // 等高 —— TitleBar 用 --titlebar-h token（64px 桌機/56px compact），StackPanelHeader
  // 寫死 52px，兩欄 header 對不齊。改共用同一個 token 來源。
  it('owner 回報 #3：.tp-stack-head 高度改用 --titlebar-h token（不再寫死 52px），跟 .tp-titlebar 同一個高度來源', () => {
    expect(STACK_PANEL_HEADER_STYLES).not.toMatch(/\.tp-stack-head\s*\{[^}]*height:\s*52px/);
    expect(STACK_PANEL_HEADER_STYLES).toMatch(
      /\.tp-stack-head\s*\{[^}]*height:\s*calc\(var\(--titlebar-h\)/,
    );
  });
});
