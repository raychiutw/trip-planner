import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import BrandHero from '../../src/components/shared/BrandHero';
import { LargeTitleProvider, useRegisteredLargeTitle } from '../../src/contexts/LargeTitleContext';

function RegisteredTitle() {
  const el = useRegisteredLargeTitle();
  return <output data-testid="registered">{el ? `${el.tagName}:${el.textContent}` : 'none'}</output>;
}

describe('BrandHero', () => {
  it('標題是頁面 h1，eyebrow 與副標都看得到', () => {
    render(<BrandHero eyebrow="沖繩 · 日本" eyebrowIcon="location-pin" title="2026 沖繩自駕五日遊" subtitle="7/1（三）– 7/5（日）· 4 位旅伴" />);
    expect(screen.getByRole('heading', { level: 1, name: '2026 沖繩自駕五日遊' })).toBeTruthy();
    expect(screen.getByText('沖繩 · 日本')).toBeTruthy();
    expect(screen.getByText('7/1（三）– 7/5（日）· 4 位旅伴')).toBeTruthy();
  });

  it('頁面 h1 向標題列登記為大標題，讓標題列知道何時顯示 inline 標題（#1884 external 模式）', () => {
    render(<LargeTitleProvider><BrandHero title="2026 沖繩自駕五日遊" /><RegisteredTitle /></LargeTitleProvider>);
    expect(screen.getByTestId('registered').textContent).toBe('H1:2026 沖繩自駕五日遊');
  });

  it('非頁面主角時可以降為 h2', () => {
    render(<LargeTitleProvider><BrandHero title="下一趟" titleLevel={2} /><RegisteredTitle /></LargeTitleProvider>);
    expect(screen.getByRole('heading', { level: 2, name: '下一趟' })).toBeTruthy();
    expect(screen.getByTestId('registered').textContent).toBe('none');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('統計格以「標籤＋數值」成對念出', () => {
    render(<BrandHero title="t" statsLabel="行程摘要" stats={[{ label: '停留點', value: '18' }, { label: '出發倒數', value: '12 天', solid: true }]} />);
    const list = screen.getByRole('list', { name: '行程摘要' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['停留點18', '出發倒數12 天']);
  });

  it('統計格最多一格實心：多給的 solid 只有第一格生效', () => {
    render(<BrandHero title="t" stats={[{ label: 'A', value: '1', solid: true }, { label: 'B', value: '2', solid: true }, { label: 'C', value: '3' }]} />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.hasAttribute('data-solid'))).toEqual([true, false, false]);
  });

  it('裝飾圖形與 eyebrow 圖示對輔助技術隱藏', () => {
    const { container } = render(<BrandHero eyebrow="沖繩" eyebrowIcon="location-pin" title="t" />);
    const svgs = [...container.querySelectorAll('svg')];
    expect(svgs.length).toBeGreaterThanOrEqual(2);
    for (const svg of svgs) expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('選用的主要動作放在 hero 內；沒給統計格就不出現清單', () => {
    render(<BrandHero title="t" action={<button type="button">連接 Bot</button>} />);
    expect(screen.getByRole('button', { name: '連接 Bot' })).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
