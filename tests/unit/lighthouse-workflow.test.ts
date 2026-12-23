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

  it('對開向 master 的 PR 執行，不在 push master（正式部署）時執行', () => {
    expect(content).toMatch(/pull_request:[\s\S]*?branches:\s*\[master\]/);
    expect(content).not.toMatch(/^\s*push:/m);
  });

  it('從 Cloudflare Pages check run 取得 staging 預覽網址，不打正式站', () => {
    expect(content).toContain('check_name=Cloudflare%20Pages');
    expect(content).toContain('trip-planner-dby\\.pages\\.dev');
    expect(content).not.toContain('https://trip-planner-dby.pages.dev');
  });

  it('測 5 個公開頁面（root / trip / stop detail / explore / login）', () => {
    for (const p of ['/trip/okinawa-trip-2026-Ray', '/trip/okinawa-trip-2026-Ray/stop/419', '/explore', '/login']) {
      expect(content).toContain(p);
    }
    expect(content).toMatch(/urls:\s*\$\{\{\s*steps\.\w+\.outputs\.urls\s*\}\}/);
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
