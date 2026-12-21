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

function run(opts: { connect?: string; js?: string; extraHeaders?: string; tail?: string; rawHeaders?: string }) {
  const dist = mkdtempSync(join(tmpdir(), 'staging-dist-'));
  dirs.push(dist);
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, '_headers'), opts.rawHeaders ?? `/*\n  Content-Security-Policy: default-src 'self'; connect-src 'self' ${opts.connect ?? STAGING_API} https://cloudflareinsights.com${opts.tail ?? ''}; img-src 'self'\n${opts.extraHeaders ?? ''}`);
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

describe('check-staging-dist.sh：Sentry 隔離（spec story 8）', () => {
  // 正式 Sentry 端點從 public/_headers 讀出，不寫死
  const prodHeaders = readFileSync('public/_headers', 'utf8');
  const sentryHost = prodHeaders.match(/https:\/\/[a-z0-9]+\.ingest\.[a-z0-9.]*sentry\.io/)![0];
  it('CSP connect-src 緊貼分號的 staging origin → 通過', () => {
    expect(run({ rawHeaders: `/*\n  Content-Security-Policy: default-src 'self'; connect-src 'self' ${STAGING_API}; img-src 'self'\n` }).status).toBe(0);
  });
  it('_headers 殘留正式 Sentry Report-To → 失敗', () => {
    const r = run({ extraHeaders: `  Report-To: {"group":"csp-endpoint","endpoints":[{"url":"${sentryHost}/api/1/security/?sentry_key=x"}]}\n` });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('Sentry');
  });
  it('CSP 殘留 report-to → 失敗', () => {
    const r = run({ tail: '; report-to csp-endpoint' });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('Sentry');
  });
  it('JS 內含正式 Sentry 主機 → 失敗', () => {
    const r = run({ js: `fetch("${STAGING_API}/x");"${sentryHost}/api/1/envelope/"` });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('Sentry');
  });
});

describe('deploy-staging.sh', () => {
  const sh = readFileSync('scripts/deploy-staging.sh', 'utf8');
  it('建置後呼叫共用的產物檢查，部署後跑煙霧檢查', () => {
    expect(sh).toContain('scripts/check-staging-dist.sh');
    expect(sh).toContain('scripts/staging-smoke.sh');
  });
  it('建置時明確清空 VITE_SENTRY_DSN（process env 優先於 .env 檔）', () => {
    expect(sh).toMatch(/VITE_SENTRY_DSN=\s+.*npm run build|VITE_SENTRY_DSN=""\s+.*npm run build/);
  });
  it('建置後移除 _headers 的 Report-To／report-to', () => {
    expect(sh).toContain('Report-To');
    expect(sh).toContain('report-to');
  });
});

describe('staging-web.yml', () => {
  const y = readFileSync('.github/workflows/staging-web.yml', 'utf8');
  it('PR 與 master 部署用不同 concurrency 群組', () => {
    expect(y).toContain('staging-web-pr-');
    expect(y).toContain('staging-web-deploy');
  });
  it('部署只允許 master（workflow_dispatch 也不能從別的分支部署）', () => {
    expect(y).toContain("github.ref == 'refs/heads/master'");
  });
  it('PR paths 涵蓋前端來源', () => {
    for (const p of ['src/**', 'vite.config.ts', 'package.json', 'public/**']) expect(y).toContain(`'${p}'`);
  });
});
