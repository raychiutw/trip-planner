/**
 * MobileOnlyRoute responsive guard — v2.31.94 custom-stop-location-picker.
 *
 * matchMedia (max-width: 719px) matches → render children
 * matchMedia (max-width: 719px) NOT match → <Navigate> to fallback path
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { MobileOnlyRoute } from '../../src/components/MobileOnlyRoute';

function setViewportWidth(width: number) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const match = /max-width:\s*(\d+)px/.exec(query);
    const matches = match ? width <= Number(match[1]) : false;
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    } as unknown as MediaQueryList;
  });
}

afterEach(() => vi.restoreAllMocks());

describe('MobileOnlyRoute', () => {
  beforeEach(() => setViewportWidth(800));

  it('renders children when viewport ≤ 719px (mobile)', () => {
    setViewportWidth(360);
    render(
      <MemoryRouter initialEntries={['/test']}>
        <Routes>
          <Route
            path="/test"
            element={
              <MobileOnlyRoute fallbackPath="/desktop-home">
                <div data-testid="mobile-content">mobile</div>
              </MobileOnlyRoute>
            }
          />
          <Route path="/desktop-home" element={<div data-testid="desktop-home">home</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('mobile-content')).toBeInTheDocument();
  });

  it('redirects to fallbackPath when viewport ≥ 720px (desktop)', () => {
    setViewportWidth(1280);
    render(
      <MemoryRouter initialEntries={['/test']}>
        <Routes>
          <Route
            path="/test"
            element={
              <MobileOnlyRoute fallbackPath="/desktop-home">
                <div data-testid="mobile-content">mobile</div>
              </MobileOnlyRoute>
            }
          />
          <Route path="/desktop-home" element={<div data-testid="desktop-home">home</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('mobile-content')).toBeNull();
    expect(screen.getByTestId('desktop-home')).toBeInTheDocument();
  });

  it('exactly 719px (boundary) renders children', () => {
    setViewportWidth(719);
    render(
      <MemoryRouter initialEntries={['/test']}>
        <Routes>
          <Route
            path="/test"
            element={
              <MobileOnlyRoute fallbackPath="/desktop-home">
                <div data-testid="mobile-content">mobile</div>
              </MobileOnlyRoute>
            }
          />
          <Route path="/desktop-home" element={<div data-testid="desktop-home">home</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('mobile-content')).toBeInTheDocument();
  });

  it('exactly 720px → redirects', () => {
    setViewportWidth(720);
    render(
      <MemoryRouter initialEntries={['/test']}>
        <Routes>
          <Route
            path="/test"
            element={
              <MobileOnlyRoute fallbackPath="/desktop-home">
                <div data-testid="mobile-content">mobile</div>
              </MobileOnlyRoute>
            }
          />
          <Route path="/desktop-home" element={<div data-testid="desktop-home">home</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('desktop-home')).toBeInTheDocument();
  });

  it('已經開著時把視窗放寬，畫面留著（輸入到一半的內容不消失）', () => {
    let onChange: ((e: { matches: boolean }) => void) | undefined;
    vi.spyOn(window, 'matchMedia').mockImplementation(() => ({
      matches: true,
      addEventListener: (_: string, handler: (e: { matches: boolean }) => void) => { onChange = handler; },
      removeEventListener: vi.fn(),
    }) as unknown as MediaQueryList);
    render(
      <MemoryRouter initialEntries={['/test']}>
        <Routes>
          <Route path="/test" element={<MobileOnlyRoute fallbackPath="/desktop-home"><input aria-label="名稱" /></MobileOnlyRoute>} />
          <Route path="/desktop-home" element={<div data-testid="desktop-home">home</div>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('名稱'), { target: { value: '打到一半' } });
    act(() => onChange?.({ matches: false }));
    expect(screen.getByLabelText('名稱')).toHaveValue('打到一半');
  });
});
