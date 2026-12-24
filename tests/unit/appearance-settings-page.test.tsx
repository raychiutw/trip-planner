import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user: null }) }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

import AppearanceSettingsPage from '../../src/pages/AppearanceSettingsPage';

afterEach(() => { cleanup(); localStorage.clear(); document.body.classList.remove('dark'); });

describe('外觀設定（#1922）', () => {
  it('三列單選，選了立即套用；左上只有 ‹', () => {
    render(<MemoryRouter><AppearanceSettingsPage /></MemoryRouter>);
    const options = within(screen.getByRole('group', { name: '深淺模式' })).getAllByRole('radio');
    expect(options.map((o) => o.closest('label')?.textContent)).toEqual(['跟隨系統', '淺色', '深色']);
    expect(options[0]).toBeChecked();
    fireEvent.click(options[2]!);
    expect(options[2]).toBeChecked();
    expect(document.body).toHaveClass('dark');
    expect(within(screen.getByTestId('titlebar')).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['返回帳號']);
  });
});
