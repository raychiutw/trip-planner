// @vitest-environment node
/**
 * `public/_headers` 的 CSP connect-src 隨環境變（#1825）：原始檔只放佔位符 `__API_ORIGIN__`，
 * build 時依該 mode 的 `VITE_API_BASE_URL` 取代。瀏覽器真的會擋，單元測試測不到，所以在這裡逐 mode 鎖。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error .mjs 沒有型別宣告
import { renderHeaders, API_ORIGIN_PLACEHOLDER } from '../../scripts/render-headers.mjs';

const SOURCE = readFileSync('public/_headers', 'utf8');

const readEnv = (mode: string): Record<string, string> =>
  Object.fromEntries(
    readFileSync(`.env.${mode}`, 'utf8')
      .split('\n').map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  );

const connectSrc = (headers: string) =>
  /Content-Security-Policy:.*?connect-src([^;]*);/.exec(headers)?.[1]?.trim().split(/\s+/) ?? [];

describe('renderHeaders', () => {
  it('原始檔只有佔位符，沒有寫死任何 api 網址', () => {
    expect(SOURCE).toContain(API_ORIGIN_PLACEHOLDER);
    expect(SOURCE).not.toMatch(/trip-planner-api[a-z-]*\.lean-lean\.workers\.dev/);
  });

  it('取代所有佔位符，且只動 origin', () => {
    const out = renderHeaders('connect-src __API_ORIGIN__ x; __API_ORIGIN__', 'https://a.example/');
    expect(out).toBe('connect-src https://a.example x; https://a.example');
  });

  it('api 網址不是 https origin 時拒絕（避免把壞值寫進 CSP）', () => {
    expect(() => renderHeaders(SOURCE, 'http://evil.example')).toThrow();
    expect(() => renderHeaders(SOURCE, '')).toThrow();
    expect(renderHeaders('__API_ORIGIN__', 'http://localhost:3001')).toBe('http://localhost:3001');
    expect(() => renderHeaders(SOURCE, 'not a url')).toThrow();
  });
});

describe('Sentry 隔離', () => {
  it('staging 不回報 CSP 違規，production 照常回報', () => {
    const out = (env: string) => renderHeaders(SOURCE, 'https://a.example', env).replace(/^\s*#.*$/gm, '');
    expect(out('staging')).not.toMatch(/report-to/i);
    expect(out('production')).toMatch(/Report-To:/);
    expect(out('production')).toMatch(/; report-to csp-endpoint/);
  });
});

describe.each(['production', 'staging'])('%s 的 _headers 與 .env 一致', (mode) => {
  const env = readEnv(mode);
  const other = readEnv(mode === 'production' ? 'staging' : 'production');
  const out = renderHeaders(SOURCE, env.VITE_API_BASE_URL!);

  it('connect-src 含該 mode VITE_API_BASE_URL 的精確 origin', () => {
    expect(connectSrc(out)).toContain(new URL(env.VITE_API_BASE_URL!).origin);
  });
  it('不含另一個環境的 api 網址', () => {
    expect(out).not.toContain(new URL(other.VITE_API_BASE_URL!).origin);
  });
  it('沒有殘留佔位符', () => {
    expect(out).not.toContain(API_ORIGIN_PLACEHOLDER);
  });
  it('不用 *.workers.dev 這類過寬的萬用字元', () => {
    expect(connectSrc(out).join(' ')).not.toMatch(/\*\.workers\.dev/);
  });
});
