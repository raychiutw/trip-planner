/**
 * PR1 (feat/trip-print-document) — TripPrintDocument render contract.
 * Design: ~/.gstack/projects/raychiutw-trip-planner/ray-master-design-20260530-101432.md
 * Mockup: docs/design-sessions/2026-05-30-trip-print-document.html (Variant A)
 *
 * Locks the core promise: a flat, fully-expanded, data-driven document (no
 * accordion / collapse), including the 5 trip-notes sections, with empty states.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import TripPrintDocument from '../../src/components/print/TripPrintDocument';
import type { TripPrintData } from '../../src/lib/tripPrintData';

const full: TripPrintData = {
  name: '沖繩',
  title: '沖繩 5 天 4 夜',
  destinations: '那霸 · 美麗海',
  dateRange: '2026-07-26 – 2026-07-30',
  days: [
    {
      dayNum: 1,
      date: '2026-07-26',
      dayOfWeek: '六',
      timeline: [
        { time: '09:00', title: '那霸機場', rating: 4.1, travel: { type: 'driving', min: 12, distanceM: 2100 } },
        { time: '10:30', title: '國際通', rating: 4.3, stopPois: [
          { sortOrder: 1, name: '國際通' },
          { sortOrder: 2, name: '牧志公設市場' },
        ] },
      ],
    },
  ],
  notes: {
    flights: [{ airline: 'BR', flightNo: '112', cabinClass: '', departAirport: '桃園', arriveAirport: '那霸', departAt: '08:55', arriveAt: '11:40', note: '' }],
    lodgings: [],
    reservations: [],
    pretripNotes: [{ section: 'docs', title: '證件', content: '國際駕照 + 台灣駕照正本' }],
    emergencyContacts: [],
  },
};

describe('TripPrintDocument', () => {
  it('renders display name via title || name', () => {
    render(<TripPrintDocument data={full} />);
    expect(screen.getByTestId('print-doc-name').textContent).toContain('沖繩 5 天 4 夜');
  });

  it('renders all timeline entries fully expanded (no accordion / collapse)', () => {
    render(<TripPrintDocument data={full} />);
    expect(screen.getByText('那霸機場')).toBeTruthy();
    expect(screen.getByText('國際通')).toBeTruthy();
  });

  it('lists alternate POIs as text (備選)', () => {
    render(<TripPrintDocument data={full} />);
    expect(screen.getByText(/牧志公設市場/)).toBeTruthy();
  });

  it('renders the travel line between entries', () => {
    render(<TripPrintDocument data={full} />);
    expect(screen.getByText(/開車 · 12 分 · 2\.1km/)).toBeTruthy();
  });

  function withTravel(travel: TripPrintData['days'][number]['timeline'][number]['travel']): TripPrintData {
    return { ...full, days: [{ ...full.days[0]!, timeline: [{ time: '09:00', title: '那霸機場', travel }] }] };
  }

  it('交通說明當文字印出，不當 HTML', () => {
    const desc = '10:05 特急 <b>1號車</b>';
    const { container } = render(<TripPrintDocument data={withTravel({ type: 'transit', min: 30, desc })} />);
    expect(screen.getByTestId('print-travel-desc').textContent).toBe(`交通說明：${desc}`);
    expect(container.querySelector('b')).toBeNull();
  });

  it('不需計算路程的車程段也印交通說明', () => {
    render(<TripPrintDocument data={withTravel({ sameplace: true, desc: '走連通道' })} />);
    expect(screen.getByText('不需計算路程')).toBeTruthy();
    expect(screen.getByTestId('print-travel-desc').textContent).toContain('走連通道');
  });

  it.each([null, undefined, '', '  '])('交通說明為 %j 時不佔位', (desc) => {
    render(<TripPrintDocument data={withTravel({ type: 'transit', min: 30, desc })} />);
    expect(screen.queryByTestId('print-travel-desc')).toBeNull();
  });

  it('renders non-empty note sections and OMITS empty ones (no empty heading)', () => {
    render(<TripPrintDocument data={full} />);
    expect(screen.getByTestId('print-note-flights')).toBeTruthy();
    expect(screen.getByTestId('print-note-pretrip')).toBeTruthy();
    expect(screen.queryByTestId('print-note-lodgings')).toBeNull();
    expect(screen.queryByTestId('print-note-reservations')).toBeNull();
    expect(screen.queryByTestId('print-note-emergency')).toBeNull();
  });

  it('renders each note as a bold title + a separate body (not one run-on line)', () => {
    const { container } = render(<TripPrintDocument data={full} />);
    expect(container.querySelector('.tp-print-note-t')).toBeTruthy();
    expect(container.querySelector('.tp-print-note-b')).toBeTruthy();
    expect(screen.getByText('證件')).toBeTruthy();      // pretrip title
    expect(screen.getByText(/國際駕照/)).toBeTruthy();  // pretrip body
    // chapter header shows a count badge (e.g. "1 項" for pretrip)
    const cnt = container.querySelector('.tp-print-nh-cnt');
    expect(cnt).toBeTruthy();
    expect(cnt!.textContent).toMatch(/\d+\s*(段|項|間|筆)/);
  });

  it('shows the 尚無行程 placeholder when 0 days', () => {
    render(<TripPrintDocument data={{ ...full, days: [] }} />);
    expect(screen.getByTestId('print-empty-days')).toBeTruthy();
  });

  it('renders entries as a responsive div-grid, NOT a <table> (RWD)', () => {
    const { container } = render(<TripPrintDocument data={full} />);
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('.tp-print-entry')).toBeTruthy();
    // grid cells are divs, not td
    expect(container.querySelector('.tp-print-entry')!.tagName).toBe('DIV');
  });
});

describe('print styles — responsive via container query (doc width, not viewport)', () => {
  it('entry is a 3-col grid that stacks when the DOCUMENT is narrow', () => {
    const css = readFileSync(join(__dirname, '..', '..', 'src/lib/tripPrintStyles.ts'), 'utf8');
    // 80px time column fits "HH:MM-HH:MM" ranges (the <table> auto-expanded; a
    // fixed grid column doesn't, so it must be wide enough — prod-verified).
    expect(css).toMatch(/\.tp-print-entry\{display:grid;grid-template-columns:80px 1fr 132px/);
    // container query (NOT @media) so the 794px PDF render on a small device stays
    // 3-col while the on-screen ~390px doc stacks.
    expect(css).toMatch(/container-type:inline-size/);
    expect(css).toMatch(/@container \(max-width:640px\)/);
    expect(css).not.toMatch(/@media screen and \(max-width:640px\)/);
    expect(css).toMatch(/\.tp-print-ngrid\{display:grid;grid-template-columns:1fr;\}/); // notes single-column chapter flow
  });

  it('notes are single-column chapters: divider header + count badge + block hairlines', () => {
    const css = readFileSync(join(__dirname, '..', '..', 'src/lib/tripPrintStyles.ts'), 'utf8');
    expect(css).toMatch(/\.tp-print-nh\{[^}]*border-bottom:1\.5px solid #1d1813/); // chapter divider
    expect(css).toMatch(/\.tp-print-nh-cnt\{/); // count badge
    expect(css).toMatch(/\.tp-print-note-item\{padding:6px 0;border-bottom:1px solid/); // block separator
    expect(css).toMatch(/\.tp-print-note-item:last-child\{border-bottom:none;\}/);
  });

  it('print chrome is fixed-light (no dark-mode token flip → 關閉 button readable)', () => {
    const css = readFileSync(join(__dirname, '..', '..', 'src/lib/tripPrintStyles.ts'), 'utf8');
    expect(css).toMatch(/\.tp-print-btn-ghost\{background:#fff;color:#1d1813/);
    // toolbar chrome must not use dark-mode-adaptive tokens
    expect(css).not.toMatch(/\.tp-print-btn-ghost\{background:#fff;color:var\(/);
  });

  it('note body preserves its own line breaks; mobile body spans full-width left', () => {
    const css = readFileSync(join(__dirname, '..', '..', 'src/lib/tripPrintStyles.ts'), 'utf8');
    expect(css).toMatch(/\.tp-print-note-b\{white-space:pre-line/);
    expect(css).toMatch(/\.tp-print-alt,\.tp-print-note\{grid-column:1 \/ -1;\}/);
  });
});
