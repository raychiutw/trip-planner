// @vitest-environment jsdom
/** 捲到停留點（#1933）：看得到就不動，看不到才置中；很高的對齊上緣。 */
import { it, expect, vi } from 'vitest';
import { scrollToStop } from '../../src/lib/preserveScroll';

it.each([
  ['在畫面裡', 100, 184, 'nearest'],
  ['在畫面下方', 1500, 1584, 'center'],
  ['只露出一部分', 700, 880, 'center'],
  ['在畫面上方', -300, -216, 'center'],
  ['比半個畫面高', 1500, 2200, 'start'],
])('%s', (_name, top, bottom, block) => {
  vi.stubGlobal('innerHeight', 800);
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ top, bottom, height: bottom - top }) as DOMRect;
  el.scrollIntoView = vi.fn();
  scrollToStop(el);
  expect(el.scrollIntoView).toHaveBeenCalledWith({ block, behavior: 'auto' });
});
