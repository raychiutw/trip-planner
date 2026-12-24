/**
 * DesktopSidebar 外形與焦點（#1689 的實底、#1926 照 #1911 原型的圓角浮起）。
 */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DesktopSidebar from '../../src/components/shell/DesktopSidebar';

const TRIPS = [{ tripId: 'kyoto-5', name: '京都', published: true } as never];

function renderSidebar() {
  const r = render(
    <MemoryRouter initialEntries={['/trips']}>
      <DesktopSidebar trips={TRIPS} activeTripId="kyoto-5" />
    </MemoryRouter>,
  );
  const style = r.container.querySelector('style')?.textContent ?? '';
  return { ...r, style };
}
const rule = (style: string, sel: string) => style.match(new RegExp(`${sel.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

describe('DesktopSidebar — 材質', () => {
  it('實底 secondary、圓角 24、有陰影、沒有右側分隔線；不是毛玻璃', () => {
    const { container, style } = renderSidebar();
    const r = rule(style, '.tp-sidebar');
    expect(r).toMatch(/background:\s*var\(--color-secondary\)/);
    expect(r).toMatch(/border-radius:\s*24px/);
    expect(r).toMatch(/box-shadow:\s*var\(--shadow-md\)/);
    expect(r).not.toMatch(/border-right|--glass-|backdrop-filter/);
    expect(container.querySelector('.tp-sidebar')?.classList.contains('tp-glass')).toBe(false);
  });

  it('主導覽不用 --tabbar-* 浮動卡片材質', () => {
    expect(renderSidebar().style).not.toMatch(/--tabbar-/);
  });
});

describe('DesktopSidebar — 焦點與 dark 不變式', () => {
  it('每個 :focus-visible 都帶 DESIGN.md 規定的內帶 box-shadow', () => {
    const rules = renderSidebar().style.match(/[^{}]*:focus-visible[^{}]*\{[^}]*\}/g) ?? [];
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) expect(r).toMatch(/box-shadow:\s*0 0 0 2px var\(--color-background\)/);
  });

  it('dark 覆寫不得冗餘：不得出現 body.dark .tp-sidebar', () => {
    expect(renderSidebar().style).not.toMatch(/body\.dark\s+\.tp-sidebar/);
  });
});
