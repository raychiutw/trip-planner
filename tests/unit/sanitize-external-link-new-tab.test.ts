// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderMarkdown, renderMarkdownInline, sanitizeHtml } from '../../src/lib/sanitize';

function firstAnchor(html: string): HTMLAnchorElement {
  const a = new DOMParser().parseFromString(html, 'text/html').querySelector('a');
  if (!a) throw new Error(`no <a> in: ${html}`);
  return a;
}

describe('#1822 外部 http(s) 連結另開分頁', () => {
  it.each([
    ['裸網址（inline）', renderMarkdownInline('官網 https://example.com/menu')],
    ['裸網址（block）', renderMarkdown('官網 https://example.com/menu')],
    ['markdown 連結', renderMarkdown('[官網](http://example.com)')],
    ['大寫 scheme', sanitizeHtml('<a href="HTTPS://example.com">x</a>')],
  ])('%s 帶 target=_blank 與 rel=noopener noreferrer', (_label, html) => {
    const a = firstAnchor(html);
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('既有 rel 被覆寫為 noopener noreferrer', () => {
    const a = firstAnchor(sanitizeHtml('<a href="https://example.com" rel="opener">x</a>'));
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it.each([
    ['站內相對路徑', renderMarkdown('[前往健檢報告 →](/trip/abc/health)')],
    ['# 錨點', renderMarkdown('[看上面](#day-1)')],
    ['tel:', renderMarkdownInline('[撥打](tel:+81-3-1234-5678)')],
    ['mailto:', renderMarkdownInline('[寄信](mailto:a@example.com)')],
  ])('%s 不另開分頁', (_label, html) => {
    const a = firstAnchor(html);
    expect(a.hasAttribute('href')).toBe(true);
    expect(a.hasAttribute('target')).toBe(false);
  });

  it('被 strip 的危險 href 不會被加上 target', () => {
    const a = firstAnchor(sanitizeHtml('<a href="javascript:alert(1)">x</a>'));
    expect(a.hasAttribute('href')).toBe(false);
    expect(a.hasAttribute('target')).toBe(false);
  });
});
