/**
 * 帳號頁 — 刪除帳號入口與確認流程
 *
 * Google Play 對「可建立帳號的 app」**強制要求**帳號刪除路徑（app 內 + 網頁各一條）。
 *
 * 這個流程最重要的不是「能刪」，是**按下去之前使用者知道會發生什麼**：
 * owner 決策為「擁有的行程一併刪除，含共編者的」，所以確認畫面必須顯示
 * 受影響的行程數與共編人數 —— 那兩個數字前端算不出來，由 GET /api/account 提供。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(__dirname, '../../');
const accountPage = readFileSync(resolve(ROOT, 'src/pages/AccountPage.tsx'), 'utf-8');

/** 剝掉註解 —— 解釋用的散文不該滿足「必須存在 X」的斷言。 */
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const page = strip(accountPage);
const row = (testId: string) => page.split('\n').find((line) => line.includes(`testId="${testId}"`)) ?? '';

describe('帳號頁 — 刪除入口', () => {
  it('有刪除帳號的 row，且標為 danger', () => {
    expect(row('account-row-delete-account')).toMatch(/\bdanger\b/);
  });
});

describe('帳號頁 — 確認流程必須誠實揭露影響', () => {
  it('確認畫面顯示受影響的共編人數（owner 決策是一併刪除，這點不能藏）', () => {
    expect(page).toMatch(/collaboratorsAffected/);
  });

  it('確認按鈕在未滿足確認條件前為 disabled（避免誤觸不可逆操作）', () => {
    expect(page).toMatch(/canConfirmDelete|deleteConfirmReady/);
  });
});

describe('帳號頁 — 隱私權政策入口', () => {
  it('有隱私權政策 row，連到 /privacy，不是 danger', () => {
    // Google Play 要求 app 內可直接取得隱私權政策，不能只放在網站頁尾。
    expect(row('account-row-privacy')).toContain('to="/privacy"');
    expect(row('account-row-privacy')).not.toMatch(/\bdanger\b/);
  });
});
