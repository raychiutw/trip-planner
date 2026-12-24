/**
 * W2／#1926：操作頁跨過 720（旋轉、縮放）時只搬 DOM、不重新掛載，輸入到一半的內容都還在。
 * 用不受控的輸入框量：整個操作頁或 OperationShell 裡任何一層重新掛載，內容就會變回空的。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import TripStackLayout from '../../src/pages/TripStackLayout';
import OperationShell from '../../src/components/shell/OperationShell';

vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => <div /> }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'u1', email: 'ray@example.com' } }) }));

let wide = true;
const listeners = new Set<(e: { matches: boolean }) => void>();
function mockViewport() {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    get matches() { return query.includes('min-width: 720px') && wide; },
    media: query,
    addEventListener: (_: string, f: (e: { matches: boolean }) => void) => { if (query.includes('min-width: 720px')) listeners.add(f); },
    removeEventListener: (_: string, f: (e: { matches: boolean }) => void) => { listeners.delete(f); },
  }) as unknown as MediaQueryList);
}
const resize = (next: boolean) => act(() => { wide = next; listeners.forEach((f) => f({ matches: next })); });

afterEach(() => { cleanup(); listeners.clear(); wide = true; vi.restoreAllMocks(); });

describe('操作頁跨過 720', () => {
  it('右欄 ↔ 整頁來回切換，輸入到一半的內容都還在', () => {
    mockViewport();
    render(
      <MemoryRouter initialEntries={['/trip/t1/edit']}>
        <Routes>
          <Route path="/trip/:tripId" element={<TripStackLayout />}>
            <Route path="edit" element={<OperationShell shellClassName="x" title="編輯" back={() => {}}><input aria-label="名稱" defaultValue="" /></OperationShell>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const input = () => screen.getByLabelText('名稱') as HTMLInputElement;
    expect(screen.getByTestId('app-shell-sheet').contains(input())).toBe(true);
    fireEvent.change(input(), { target: { value: '改到一半' } });
    resize(false);
    expect(screen.queryByTestId('app-shell-sheet')).toBeNull();
    expect(screen.getByTestId('app-shell-main').contains(input())).toBe(true);
    expect(input().value).toBe('改到一半');
    resize(true);
    expect(screen.getByTestId('app-shell-sheet').contains(input())).toBe(true);
    expect(input().value).toBe('改到一半');
  });

  it('autoFocus 的欄位一進來就有焦點', () => {
    mockViewport();
    render(<MemoryRouter><OperationShell shellClassName="x" title="編輯" back={() => {}}><input aria-label="名稱" autoFocus /></OperationShell></MemoryRouter>);
    expect(document.activeElement).toBe(screen.getByLabelText('名稱'));
  });
});
