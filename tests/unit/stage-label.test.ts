// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { stageLabel } from '../../src/lib/stage-label';

describe('stageLabel（stage 網頁的識別標籤，#1825）', () => {
  it('staging 顯示「Stage · v<版本>」', () => {
    expect(stageLabel('staging', '2.62.7')).toBe('Stage · v2.62.7');
  });
  it('production、未設定、其他值都不顯示', () => {
    expect(stageLabel('production', '2.62.2')).toBeNull();
    expect(stageLabel(undefined, '2.62.2')).toBeNull();
    expect(stageLabel('', '2.62.2')).toBeNull();
    expect(stageLabel('Staging', '2.62.2')).toBeNull();
  });
  it('帳號頁版本頁尾用它渲染，且只讀 VITE_APP_ENVIRONMENT', () => {
    const page = readFileSync('src/pages/AccountPage.tsx', 'utf8');
    expect(page).toMatch(/stageLabel\(import\.meta\.env\.VITE_APP_ENVIRONMENT/);
    expect(page).toMatch(/data-testid="stage-badge"/);
  });
});
