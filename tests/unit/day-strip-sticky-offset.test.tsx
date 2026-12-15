import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDayStripOffset } from '../../src/lib/scrollSpy';

const read = (rel: string) => readFileSync(join(__dirname, '../..', rel), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Day 條高度：scroll-spy 與跳轉對齊', () => {
  it('getDayStripOffset 取得 DayNav（#navPills）的 offsetHeight + sticky top', () => {
    const nav = document.createElement('nav');
    nav.id = 'navPills';
    nav.style.top = '64px';
    Object.defineProperty(nav, 'offsetHeight', { value: 45 });
    document.body.appendChild(nav);
    expect(getDayStripOffset()).toBe(109);
  });

  it('沒有 Day 條時回 0', () => {
    expect(getDayStripOffset()).toBe(0);
  });

  it('DayNav 的 id 與 getDayStripOffset 找的 id 一致', () => {
    expect(read('src/components/trip/DayNav.tsx')).toMatch(/id="navPills"/);
    expect(strip(read('src/lib/scrollSpy.ts'))).toMatch(/getElementById\('navPills'\)/);
  });

  it('TripPage 不再找不存在的 #stickyNav，改用 getDayStripOffset', () => {
    const src = strip(read('src/pages/TripPage.tsx'));
    expect(src).not.toMatch(/stickyNav/);
    expect((src.match(/getDayStripOffset\(\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it('跳轉對齊套在實際的 day 標題（DaySection 的 .tp-hero），不是不存在的 .day-header', () => {
    expect(read('src/components/trip/DaySection.tsx')).toMatch(/className="tp-hero" id=\{`day\$\{dayNum\}`\}/);
    const src = strip(read('src/pages/TripPage.tsx'));
    expect(src).not.toMatch(/querySelectorAll\('\.day-header'\)/);
    expect(src).toMatch(/querySelectorAll\('\.tp-hero'\)/);
  });
});

describe('--day-strip-h 符合 Day 條實際高度', () => {
  const css = strip(read('css/tokens.css'));

  it('--day-strip-h 是 45px（tab 34 + 上下 padding 5+5 + 底邊框 1）', () => {
    expect(css).toMatch(/--day-strip-h:\s*45px;/);
    expect(css).not.toMatch(/--day-strip-h:\s*37px/);
  });

  it('--sticky-chrome-h 算進 Day 條與 titlebar 的間距，與 sticky top 同一個 token', () => {
    expect(css).toMatch(/--sticky-chrome-h:\s*calc\(var\(--titlebar-h\) \+ var\(--day-strip-gap\) \+ var\(--day-strip-h\)\)/);
    const sticky = css.match(/\.tp-map-day-tabs--sticky\s*\{[^}]*\}/)?.[0] ?? '';
    expect(sticky).toMatch(/top:\s*calc\(var\(--titlebar-h\) \+ var\(--day-strip-gap\)\)/);
  });
});
