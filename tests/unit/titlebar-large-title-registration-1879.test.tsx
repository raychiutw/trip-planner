import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import TitleBar from '../../src/components/shell/TitleBar';
import { LargeTitleProvider, useLargeTitleRef } from '../../src/contexts/LargeTitleContext';

function PageTitle({ bottom }: { bottom: number }) {
  const register = useLargeTitleRef();
  return (
    <h1
      ref={(el) => {
        if (el) el.getBoundingClientRect = () => ({ bottom, top: bottom - 40 } as DOMRect);
        return register(el);
      }}
    >
      2026 沖繩自駕五日遊
    </h1>
  );
}

function Page() {
  const [heroShown, setHeroShown] = useState(false);
  return (
    <LargeTitleProvider>
      <TitleBar title="2026 沖繩自駕五日遊" largeTitle="external" />
      <button type="button" onClick={() => setHeroShown((v) => !v)}>toggle</button>
      {heroShown && <PageTitle bottom={300} />}
    </LargeTitleProvider>
  );
}

const realMatchMedia = window.matchMedia;

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('max-width: 760px'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  window.matchMedia = realMatchMedia;
});

describe('TitleBar external 大標題：頁面標題主動登記', () => {
  it('還沒有登記的頁面標題時，標題列的 inline 標題直接顯示（視為已收合）', () => {
    render(<Page />);
    expect(screen.getByTestId('titlebar').getAttribute('data-collapsed')).toBe('true');
  });

  it('頁面標題晚掛載並登記後，還在標題列底下就不收合；卸載後回到收合', () => {
    render(<Page />);
    act(() => screen.getByRole('button', { name: 'toggle' }).click());
    expect(screen.getByTestId('titlebar').getAttribute('data-collapsed')).toBe('false');
    act(() => screen.getByRole('button', { name: 'toggle' }).click());
    expect(screen.getByTestId('titlebar').getAttribute('data-collapsed')).toBe('true');
  });

  it('不再對整個 body 掛 MutationObserver', () => {
    const spy = vi.spyOn(window, 'MutationObserver');
    render(<Page />);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
