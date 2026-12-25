/**
 * 深色的次要文字與紅字在每一種底上都要 ≥ 4.5（#1423、#1925）。
 * 以前第三欄底是 tertiary、一般值不夠，靠 `body.dark .app-shell-sheet` 局部提亮；
 * 現在用一般值就要達標，不留第二套。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio } from './__helpers__/wcag';

const css = readFileSync(join(__dirname, '../../css/tokens.css'), 'utf8');
const dark = [...css.matchAll(/body\.dark\s*\{([\s\S]*?)\}/g)].map((m) => m[1]);
const base = dark.find((b) => b.includes('--color-accent:'));
const more = css.slice(css.indexOf('@media (prefers-contrast: more)')).match(/body\.dark\s*\{([\s\S]*?)\}/)?.[1];
if (!base || !more) throw new Error('tokens.css 找不到深色色票或提高對比區塊 — 守衛不可靜默失效');
const pick = (block: string, name: string): string => {
  const v = block.match(new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1];
  if (!v) throw new Error(`找不到 --color-${name}`);
  return v;
};

describe('深色文字對比', () => {
  it('第三欄沒有局部覆寫色值', () => {
    expect(css).not.toMatch(/\.app-shell-sheet\s*\{[^}]*--color-/);
  });
  it.each(['muted', 'destructive'])('%s 對每一種底 ≥ 4.5，提高對比時更高', (fg) => {
    for (const bg of ['background', 'secondary', 'tertiary']) {
      const normal = contrastRatio(pick(base, fg), pick(base, bg));
      expect(normal, `${fg} / ${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(pick(more, fg), pick(base, bg)), `提高對比 ${fg} / ${bg}`).toBeGreaterThan(normal);
    }
  });
});
