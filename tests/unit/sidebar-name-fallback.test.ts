/**
 * 帳號名稱 fallback chain（v2.33.121）：沒有 displayName 時顯示 email 的 local-part，
 * 不顯示整個 email。側欄帳號列已移除（#1926），規則改守唯一顯示名稱的 AccountPage。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = readFileSync(join(__dirname, '../../src/pages/AccountPage.tsx'), 'utf8');

describe('AccountPage name fallback (regression)', () => {
  it('name 用 3-層 fallback chain：displayName → email local-part → email', () => {
    expect(SRC).toMatch(/currentName \|\| user\.email\.split\('@'\)\[0\] \|\| user\.email/);
  });
});

describe('name fallback chain sample logic (alignment with AccountPage / ChatPage)', () => {
  // 模擬 sidebar 新 fallback
  const sidebarName = (displayName: string | null, email: string) =>
    displayName ?? email.split('@')[0] ?? email;

  // 模擬 AccountPage:215 canonical
  const accountName = (displayName: string | null, email: string) =>
    displayName || email.split('@')[0] || email;

  it.each([
    // [displayName, email, expected]
    ['Ray', 'lean.lean@gmail.com', 'Ray'],
    [null, 'rayschiu@fetci.com', 'rayschiu'],
    [null, 'foo@bar.com', 'foo'],
    [null, '', ''], // edge: empty email → '' (?? falls through, || would too)
  ])('displayName=%s email=%s → %s', (dn, email, expected) => {
    expect(sidebarName(dn, email)).toBe(expected);
    expect(accountName(dn, email)).toBe(expected);
  });
});
