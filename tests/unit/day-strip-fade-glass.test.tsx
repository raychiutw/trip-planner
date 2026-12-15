import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import DayNav from '../../src/components/trip/DayNav';
import type { DaySummary } from '../../src/types/trip';

vi.mock('react-router-dom', async (importOriginal) => {
  const orig = await importOriginal<typeof import('react-router-dom')>();
  return { ...orig, useNavigate: () => vi.fn(), useParams: () => ({ tripId: 'test-trip' }) };
});

vi.mock('../../src/contexts/TripContext', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../src/contexts/TripContext')>();
  return {
    ...orig,
    useTripContext: () => ({
      trip: { id: 'test-trip', title: 'Test Trip' },
      allDays: {
        1: { dayNum: 1, date: '2026-07-29', label: '北谷', entries: [] },
        2: { dayNum: 2, date: '2026-07-30', label: '那覇', entries: [] },
      },
      loading: false,
      days: [],
      currentDay: undefined,
      currentDayNum: 1,
      switchDay: vi.fn(),
      refetchCurrentDay: vi.fn(),
      docs: [],
      error: null,
    }),
  };
});

vi.mock('../../src/components/trip/TpMap', () => ({ default: () => null }));
vi.mock('../../src/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }));

const read = (rel: string) => readFileSync(join(__dirname, '../..', rel), 'utf8');
const TOKENS = read('css/tokens.css').replace(/\/\*[\s\S]*?\*\//g, '');

function rules(css: string): Array<{ selector: string; body: string }> {
  return Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g)).map((m) => ({
    selector: m[1]!.trim(),
    body: m[2]!,
  }));
}

function subjects(selector: string): string[] {
  return selector.split(',').map((s) => s.trim().split(/\s+|>|~|\+/).filter(Boolean).pop() ?? '');
}

beforeAll(() => {
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = (() => {}) as Element['scrollTo'];
  }
});

describe('Day 條：玻璃層與淡出遮罩分在不同元素', () => {
  const dayRules = rules(TOKENS).filter((r) => /tp-map-day-tabs/.test(r.selector));

  it('玻璃膠囊（.tp-map-day-tabs）本身沒有任何 mask-image', () => {
    const offenders = dayRules
      .filter((r) => /(^|[^-])mask-image\s*:/.test(r.body))
      .filter((r) => subjects(r.selector).some((s) => /^\.tp-map-day-tabs(?![-\w])/.test(s)))
      .map((r) => r.selector);
    expect(offenders).toEqual([]);
  });

  it('淡出遮罩與鍵盤聚焦取消遮罩都套在內層 .tp-map-day-tabs-scroll', () => {
    const masked = dayRules.filter((r) => /(^|[^-])mask-image\s*:/.test(r.body));
    expect(masked.length).toBeGreaterThan(0);
    for (const r of masked) {
      for (const s of subjects(r.selector)) expect(s).toMatch(/^\.tp-map-day-tabs-scroll/);
    }
    const focusRule = masked.find((r) => /:has\(\.tp-map-day-tab:focus-visible\)/.test(r.selector));
    expect(focusRule?.body).toMatch(/(^|[^-])mask-image:\s*none/);
  });

  it('玻璃底、模糊、邊框、落影留在外層；捲動在內層', () => {
    const outer = dayRules.find((r) => r.selector === '.tp-map-day-tabs')?.body ?? '';
    expect(outer).toMatch(/background:\s*var\(--tabbar-tint\)/);
    expect(outer).toMatch(/backdrop-filter:\s*var\(--tabbar-filter\)/);
    expect(outer).toMatch(/border:/);
    expect(outer).toMatch(/box-shadow:/);
    expect(outer).not.toMatch(/overflow-x:/);
    const inner = dayRules.find((r) => r.selector === '.tp-map-day-tabs-scroll')?.body ?? '';
    expect(inner).toMatch(/overflow-x:\s*auto/);
    expect(inner).not.toMatch(/backdrop-filter|background:/);
  });

  it('DayNav：捲動提示標在內層，內層包住所有 tab，外層才是玻璃', () => {
    const days: DaySummary[] = [1, 2, 3].map((n) => ({
      id: n, dayNum: n, date: `2026-04-2${n}`, dayOfWeek: 'Sun', label: '',
    }));
    render(<DayNav days={days} currentDayNum={1} onSwitchDay={vi.fn()} />);
    const glass = document.querySelector('.tp-map-day-tabs')!;
    const scroller = glass.querySelector('.tp-map-day-tabs-scroll') as HTMLElement | null;
    expect(scroller).toBeTruthy();
    expect(scroller!.dataset.fadeStart).toBeDefined();
    expect((glass as HTMLElement).dataset.fadeStart).toBeUndefined();
    expect(scroller!.querySelectorAll('.tp-map-day-tab')).toHaveLength(3);
  });

  it('MapPage：捲動提示標在內層，內層包住「全部」與各天 tab，外層才是玻璃', async () => {
    const { default: MapPage } = await import('../../src/pages/MapPage');
    render(
      <MemoryRouter initialEntries={['/trip/test-trip/map?day=1']}>
        <Routes>
          <Route path="/trip/:tripId/map" element={<MapPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const scroller = screen.getByTestId('map-day-overview').closest('.tp-map-day-tabs-scroll') as HTMLElement | null;
    expect(scroller).toBeTruthy();
    const glass = scroller!.parentElement as HTMLElement;
    expect(glass.classList.contains('tp-map-day-tabs')).toBe(true);
    expect(scroller!.dataset.fadeStart).toBeDefined();
    expect(glass.dataset.fadeStart).toBeUndefined();
    expect(scroller!.querySelectorAll('.tp-map-day-tab')).toHaveLength(3);
  });
});
