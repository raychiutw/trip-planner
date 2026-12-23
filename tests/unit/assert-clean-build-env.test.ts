// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const run = (env: Record<string, string>) =>
  spawnSync('node', ['scripts/assert-clean-build-env.mjs'], { env: { PATH: process.env.PATH ?? '', ...env }, encoding: 'utf8' });

describe('部署用 build 拒絕殘留的 VITE 環境變數（#1825）', () => {
  it('乾淨環境通過；VITE_APP_VERSION 是 workflow 明確注入的，允許', () => {
    expect(run({}).status).toBe(0);
    expect(run({ VITE_APP_VERSION: '2.62.9' }).status).toBe(0);
  });
  it.each(['VITE_API_BASE_URL', 'VITE_APP_ENVIRONMENT'])('殘留 %s 就拒絕', (key) => {
    const r = run({ [key]: 'x' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(key);
  });
  it('npm 的 build 與 build:staging 都先跑它', () => {
    const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
    expect(scripts.build).toMatch(/^node scripts\/assert-clean-build-env\.mjs && /);
    expect(scripts['build:staging']).toMatch(/^node scripts\/assert-clean-build-env\.mjs && /);
  });
});
