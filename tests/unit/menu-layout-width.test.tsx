import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ExpenseMenu } from '../../src/components/expense/ExpenseLedgerViews';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('傳統捲軸佔掉寬度時的浮動選單', () => {
  it('靠右打開時留在可用寬度內，不伸到捲軸底下', () => {
    vi.spyOn(document.documentElement, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1010, 768));
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    render(<ExpenseMenu at={{ x: 1000, y: 10 }} label="支出動作" items={[{ label: '刪除', onSelect: () => {} }]} onClose={() => {}} />);
    expect(screen.getByRole('menu', { name: '支出動作' })).toHaveStyle({ left: '802px' });
  });
});
