/**
 * F002 — .github/workflows/lighthouse.yml 結構驗證
 * 確保 Lighthouse CI workflow 存在且包含必要的設定
 */

import fs from 'fs';
import path from 'path';

const workflowPath = path.resolve(__dirname, '../../.github/workflows/lighthouse.yml');

describe('.github/workflows/lighthouse.yml', () => {
  let content: string;

  beforeAll(() => {
    content = fs.readFileSync(workflowPath, 'utf-8');
  });

  it('檔案存在', () => {
    expect(fs.existsSync(workflowPath)).toBe(true);
  });

  it('使用 treosh/lighthouse-ci-action', () => {
    expect(content).toContain('treosh/lighthouse-ci-action');
  });

  it('每天一次，不在 PR 或 push 時執行', () => {
    expect(content).toMatch(/schedule:\s*\n\s+- cron: '\d+ \d+ \* \* \*'/);
    expect(content).not.toMatch(/^\s*(push|pull_request):/m);
  });

  it('量 stage，不打正式站；上次量測後沒有新部署就不跑', () => {
    expect(content).toContain('https://staging.trip-planner-dby.pages.dev/');
    expect(content).not.toContain('https://trip-planner-dby.pages.dev');
    expect(content).toMatch(/scripts\/daily-needed\.sh lighthouse\.yml deploy-staging\.yml\)/);
  });

  it('卡住時 20 分鐘內讓出 runner', () => {
    expect(content).toMatch(/timeout-minutes: 20/);
  });

  it('測 5 個公開頁面（root / trip / stop detail / explore / login）', () => {
    for (const p of ['/trip/okinawa-trip-2026-Ray', '/trip/okinawa-trip-2026-Ray/stop/419', '/explore', '/login']) {
      expect(content).toContain(p);
    }
  });

  it('設定 configPath 指向 lighthouserc.json', () => {
    expect(content).toContain('lighthouserc.json');
  });

  it('啟用 uploadArtifacts（保存 report）', () => {
    expect(content).toContain('uploadArtifacts');
  });

  it('支援 workflow_dispatch（手動觸發）', () => {
    expect(content).toContain('workflow_dispatch');
  });
});
