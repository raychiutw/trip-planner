/**
 * Unit test — tokens.css grid layout variables (P2 §1 · #1926)
 *
 * 驗 `css/tokens.css` 的側欄寬度、主區／右欄欄寬與底部高度，避免被誤刪或改回舊的等寬三欄。
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const TOKENS_PATH = path.join(__dirname, '..', '..', 'css', 'tokens.css');
const TOKENS = fs.readFileSync(TOKENS_PATH, 'utf8');

describe('tokens.css — grid layout variables ', () => {
  it('右欄佔主區＋右欄的 45%，最窄 360、最寬 420；1024 以上先扣掉側欄 230', () => {
    expect(TOKENS).toMatch(/--grid-pane-desktop:\s*minmax\(0, 1fr\) clamp\(360px, \(100% - 230px\) \* 0\.45, 420px\);/);
    expect(TOKENS).toMatch(/--grid-pane-medium:\s*minmax\(0, 1fr\) clamp\(360px, 45%, 420px\);/);
  });

  it('--nav-height-mobile 為 `80px`（#1140 item 8/9：72 膠囊 footprint + 8 呼吸間距）', () => {
    expect(TOKENS).toMatch(/--nav-height-mobile:\s*80px;/);
  });

  it('--sidebar-width-desktop 為 `230px`', () => {
    expect(TOKENS).toMatch(/--sidebar-width-desktop:\s*230px;/);
  });

  it('breakpoint 慣例註解存在', () => {
    expect(TOKENS).toMatch(/AppShell layout grid templates/);
    expect(TOKENS).toMatch(/≥1024px/);
    expect(TOKENS).toMatch(/<1024px/);
  });
});
