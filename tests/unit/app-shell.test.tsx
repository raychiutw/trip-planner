/**
 * AppShell 
 *
 * 桌機 3-pane (sidebar + main + sheet) / 2-pane (sidebar + main, no sheet)
 * 手機單欄 + bottom nav，sidebar / sheet 由 CSS media query 隱藏（DOM 仍存在）
 *
 * 視覺對應：docs/design-sessions/mockup-trip-v2.html
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import AppShell, { APP_SHELL_STYLES } from '../../src/components/shell/AppShell';

describe('AppShell — render slots + data-layout', () => {
  it('桌機 3-pane：傳 sheet prop 時 data-layout="3pane" + sheet slot 存在', () => {
    const { getByTestId } = render(
      <AppShell
        sidebar={<div>SIDE</div>}
        main={<div>MAIN</div>}
        sheet={<div>SHEET</div>}
      />,
    );
    expect(getByTestId('app-shell').getAttribute('data-layout')).toBe('3pane');
    expect(getByTestId('app-shell-sheet').textContent).toBe('SHEET');
  });

  it('桌機 2-pane：不傳 sheet prop 時 data-layout="2pane" + sheet slot 不存在', () => {
    const { getByTestId, queryByTestId } = render(
      <AppShell sidebar={<div>SIDE</div>} main={<div>MAIN</div>} />,
    );
    expect(getByTestId('app-shell').getAttribute('data-layout')).toBe('2pane');
    expect(queryByTestId('app-shell-sheet')).toBeNull();
  });

  it('4 個 slot 都 render 在 DOM 中（手機 hide via CSS，非 unmount）', () => {
    const { getByTestId } = render(
      <AppShell
        sidebar={<div>SIDE</div>}
        main={<div>MAIN</div>}
        sheet={<div>SHEET</div>}
        bottomNav={<div>NAV</div>}
      />,
    );
    expect(getByTestId('app-shell-sidebar').textContent).toBe('SIDE');
    expect(getByTestId('app-shell-main').textContent).toBe('MAIN');
    expect(getByTestId('app-shell-sheet').textContent).toBe('SHEET');
    expect(getByTestId('app-shell-bottom-nav').textContent).toBe('NAV');
  });

  it('沒傳 bottomNav 時不 render bottom nav 元素', () => {
    const { queryByTestId } = render(
      <AppShell sidebar={<div>SIDE</div>} main={<div>MAIN</div>} />,
    );
    expect(queryByTestId('app-shell-bottom-nav')).toBeNull();
  });
});

describe('AppShell — CSS rules（驗 SCOPED_STYLES，jsdom 不套 media query）', () => {
  const media = (query: string) => {
    const start = APP_SHELL_STYLES.indexOf(`@media ${query} {`);
    expect(start, query).toBeGreaterThanOrEqual(0);
    const end = APP_SHELL_STYLES.indexOf('\n}', start);
    return APP_SHELL_STYLES.slice(start, end);
  };

  it('1024 以上：側欄＋主區＋右欄；沒有右欄時側欄＋主區', () => {
    const css = media('(min-width: 1024px)');
    expect(css).toMatch(/\[data-layout="3pane"\] \{\s*grid-template-columns:\s*var\(--sidebar-width-desktop\) var\(--grid-pane-rest, var\(--grid-pane-desktop\)\)/);
    expect(css).toMatch(/\[data-layout="2pane"\] \{\s*grid-template-columns:\s*var\(--sidebar-width-desktop\) minmax\(0, 1fr\)/);
  });

  it('720–1023：主區＋右欄；沒開操作時主區滿版；收起的側欄不可見也不能聚焦', () => {
    const css = media('(min-width: 720px) and (max-width: 1023px)');
    expect(css).toMatch(/\[data-layout="3pane"\]:not\(\[data-sheet-idle="true"\]\) \{ grid-template-columns:\s*var\(--grid-pane-rest, var\(--grid-pane-medium\)\)/);
    expect(css).toMatch(/\[data-sheet-idle="true"\] > \.app-shell-sheet,[^{]*\{ display:\s*none/);
    expect(css).toMatch(/\[data-sidebar="hidden"\] > \.app-shell-sidebar \{\s*visibility:\s*hidden/);
  });

  it('720 以上隱藏底部膠囊；720 以下隱藏側欄與右欄', () => {
    expect(media('(min-width: 720px)')).toMatch(/\.app-shell-bottom-nav \{ display:\s*none/);
    expect(media('(max-width: 719px)')).toMatch(/\.app-shell-sidebar,\s*\.app-shell-sheet,[^{]*\{\s*display:\s*none/);
  });

  it('app-shell sets explicit grid height so each column is a real scroll container', () => {
    // .app-shell needs height: 100dvh (not just min-height) for sidebar /
    // main / sheet to be constrained and scrollable independently. Without
    // it, the grid grows with content and one column scrolling drags the
    // others (or the document) along. Required on BOTH mobile and desktop
    // (was previously mobile-only — caused desktop sheet/main coupling).
    expect(APP_SHELL_STYLES).toMatch(
      /\.app-shell\s*\{[^}]*?height:\s*calc\(100dvh - var\(--server-banner-h,\s*0px\)\)/,
    );
  });

  it('desktop breakpoint ≥1024px 顯示 3-pane / 2-pane grid', () => {
    expect(APP_SHELL_STYLES).toMatch(/@media[^{]*min-width:\s*1024px/);
  });
});
