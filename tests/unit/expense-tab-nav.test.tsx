import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { createElement } from 'react';
import Icon from '../../src/components/shared/Icon';
import { PRIMARY_NAV_ITEMS, activeNavItem, tabDestination, tripDestination } from '../../src/components/shell/navItems';

const tab = (key: string) => PRIMARY_NAV_ITEMS.find((item) => item.key === key)!;

describe('分帳 tab（#1847）', () => {
  it('主 tab 是五個，順序為行程／地圖／分帳／收藏／Bot', () => {
    expect(PRIMARY_NAV_ITEMS.map((item) => item.label)).toEqual(['行程', '地圖', '分帳', '收藏', 'Bot']);
    expect(tab('expense').href).toBe('/expense');
  });

  it('在分帳頁時亮分帳 tab，行程 tab 不亮', () => {
    expect(activeNavItem('/expense')?.key).toBe('expense');
    expect(activeNavItem('/trip/a/expense')?.key).toBe('expense');
    expect(activeNavItem('/trip/a/expense/')?.key).toBe('expense');
  });

  it('衝突待處理頁也是分帳 tab，在那裡換行程去該行程的分帳（#1846）', () => {
    expect(activeNavItem('/trip/a/expense/conflicts')?.key).toBe('expense');
    expect(tripDestination('/trip/a/expense/conflicts', 'b')).toBe('/trip/b/expense');
  });

  it('行程的其他子頁仍是行程 tab', () => {
    expect(activeNavItem('/trip/a/notes')?.key).toBe('trips');
    expect(activeNavItem('/trip/a/expenses-old')?.key).toBe('trips');
  });

  it('在分帳 tab 換行程（側欄行程列、trip switcher）去該行程的分帳', () => {
    expect(tripDestination('/expense', 'a b')).toBe('/trip/a%20b/expense');
    expect(tripDestination('/trip/x/expense', 'y')).toBe('/trip/y/expense');
  });

  it('點分帳 tab 時記住的是別趟行程就改去目前行程的分帳', () => {
    expect(tabDestination(tab('expense'), '/trip/a/expense', 'b')).toBe('/trip/b/expense');
    expect(tabDestination(tab('expense'), '/trip/a/expense', 'a')).toBe('/trip/a/expense');
    expect(tabDestination(tab('expense'), null, 'a')).toBe('/expense');
  });

  it('分帳 tab 的圖示（一般與選中）都畫得出來', () => {
    for (const name of [tab('expense').icon, tab('expense').iconActive]) {
      const { container } = render(createElement(Icon, { name }));
      expect(container.querySelector('svg')?.innerHTML, name).toMatch(/<(path|circle)/);
    }
  });
});
