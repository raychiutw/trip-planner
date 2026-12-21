// @vitest-environment node
/**
 * scripts/check-staging-dist.sh（staging 建置產物檢查）：餵假 dist 看通過或失敗，只驗外部行為。
 *  - dist 內不得有正式 api 網址；公開 MCP 網址 `${PROD_API}/mcp` 是刻意例外。
 *  - _headers 的 CSP connect-src 必須含 staging api origin、不含正式 api origin。
 * 另外鎖住 deploy-staging.sh 會呼叫這支檢查（單一來源，不再各寫一份）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const STAGING_API = 'https://trip-planner-api.lean-lean.workers.dev';
const PROD_API = 'https://trip-planner-api-production.lean-lean.workers.dev';

const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

function run(opts: { connect?: string; js?: string }) {
  const dist = mkdtempSync(join(tmpdir(), 'staging-dist-'));
  dirs.push(dist);
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, '_headers'), `/*\n  Content-Security-Policy: default-src 'self'; connect-src 'self' ${opts.connect ?? STAGING_API} https://cloudflareinsights.com; img-src 'self'\n`);
  writeFileSync(join(dist, 'assets', 'app.js'), opts.js ?? `fetch("${STAGING_API}/api/trips")`);
  return spawnSync('bash', ['scripts/check-staging-dist.sh', dist], { encoding: 'utf8' });
}

describe('check-staging-dist.sh', () => {
  it('只連 staging api、CSP 正確 → 通過', () => {
    expect(run({}).status).toBe(0);
  });
  it('dist 殘留正式 api 網址 → 失敗', () => {
    const r = run({ js: `fetch("${PROD_API}/api/trips")` });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('正式 api 網址');
  });
  it('只有公開 MCP 網址（…/mcp）是正式網址 → 通過（刻意例外）', () => {
    expect(run({ js: `const u="${PROD_API}/mcp";fetch("${STAGING_API}/x")` }).status).toBe(0);
  });
  it('MCP 例外不能掩護其他正式網址 → 失敗', () => {
    expect(run({ js: `"${PROD_API}/mcp";"${PROD_API}/api/x"` }).status).not.toBe(0);
  });
  it('CSP connect-src 沒有 staging api origin → 失敗', () => {
    const r = run({ connect: 'https://example.com' });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('staging api origin');
  });
  it('CSP connect-src 還放行正式 api origin → 失敗', () => {
    const r = run({ connect: `${STAGING_API} ${PROD_API}` });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('放行正式 api origin');
  });
});

describe('deploy-staging.sh', () => {
  const sh = readFileSync('scripts/deploy-staging.sh', 'utf8');
  it('建置後呼叫共用的產物檢查，部署後跑煙霧檢查', () => {
    expect(sh).toContain('scripts/check-staging-dist.sh');
    expect(sh).toContain('scripts/staging-smoke.sh');
  });
  it('不帶 Sentry DSN', () => {
    expect(sh).not.toMatch(/VITE_SENTRY_DSN=/);
  });
});
