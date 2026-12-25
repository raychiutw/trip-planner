/**
 * 分享頁／列印頁的靜態樣式對比守衛（#1423）。
 *
 * 這兩處的色值寫死在樣式字串裡（刻意固定淺色，像紙），不走 token，所以 tokens-css 測試與
 * e2e 的 mock 都碰不到：e2e 沒有分享頁的 mock，列印頁的金色星等也只在有評分時才出現。
 * 2026-10 全頁擷圖驗證才量到：白字疊 #A97A4A 3.77、金色 #9A7B32 疊白紙 3.99。
 *
 * 直接從樣式字串取色、算對比。
 */
import { describe, it, expect } from 'vitest';
import { PRINT_CSS, SHARE_CHROME_CSS } from '../../src/lib/tripPrintStyles';
import { contrastRatio, cssRule } from './__helpers__/wcag';

const AA = 4.5;
const textColor = (decl: string) => decl.match(/(?:^|[;\s{])color:\s*(#[0-9a-fA-F]{6})/)?.[1] ?? '';
const bgColor = (decl: string) => decl.match(/background:\s*(#[0-9a-fA-F]{6})/)?.[1] ?? '';
const hexes = (decl: string): string[] => [...decl.matchAll(/#[0-9a-fA-F]{3,6}\b/g)].map((m) => m[0]);

describe('分享／列印頁寫死色的對比（WCAG 1.4.3 AA 4.5:1）', () => {
  it('分享 hero 是實色，文字 ≥ 4.5', () => {
    const decl = cssRule(SHARE_CHROME_CSS, '.tp-share-hero');
    expect(decl).not.toMatch(/gradient/);
    expect(contrastRatio(textColor(decl), bgColor(decl))).toBeGreaterThanOrEqual(AA);
  });

  it('分享 hero 的 eyebrow 與 meta 不再用 opacity 稀釋對比', () => {
    expect(cssRule(SHARE_CHROME_CSS, '.tp-share-eyebrow')).not.toMatch(/opacity/);
    expect(cssRule(SHARE_CHROME_CSS, '.tp-share-meta')).not.toMatch(/opacity/);
  });

  it('分享頁「複製到我的行程」按鈕：字 / 背景（含 hover）≥ 4.5', () => {
    const base = cssRule(SHARE_CHROME_CSS, '.tp-share-copy');
    expect(contrastRatio(textColor(base), bgColor(base))).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(textColor(base), bgColor(cssRule(SHARE_CHROME_CSS, '.tp-share-copy:hover')))).toBeGreaterThanOrEqual(AA);
  });

  it('列印頁按鈕：字 / 背景 ≥ 4.5', () => {
    for (const sel of ['.tp-print-btn-primary', '.tp-print-btn-ghost']) {
      const decl = cssRule(PRINT_CSS, sel);
      expect(contrastRatio(textColor(decl), bgColor(decl)), sel).toBeGreaterThanOrEqual(AA);
    }
  });

  it('列印頁星等金色疊白紙 ≥ 4.5', () => {
    const gold = hexes(cssRule(PRINT_CSS, '.tp-print-star'))[0];
    expect(contrastRatio(gold, '#ffffff')).toBeGreaterThanOrEqual(AA);
  });
});
