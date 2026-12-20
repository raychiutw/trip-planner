/**
 * mobile OAuth callback 搬到 web 主站（#1482）的 CI 守門：AASA／assetlinks 結構、_headers、路徑不與 SPA 衝突、
 * 以及「原始碼不得新增對舊 mobile-callback 主機的引用」。實機的 Universal Link／App Link 擁有權驗證 CI 做不到，不在此宣稱。
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf-8');
const NEW_PATHS = ['/mobile/oauth/callback'];

describe('apple-app-site-association', () => {
  const aasa = JSON.parse(read('public/.well-known/apple-app-site-association'));
  const PROD = '8Z6WVFJ574.com.raychiu.tripline';
  const BETA = '8Z6WVFJ574.com.raychiu.tripline.beta';
  const byApp = (id: string) => aasa.applinks.details.find((d: { appID: string }) => d.appID === id);

  it('正式 App：精確列出 callback 與分享連結，沒有 wildcard 之外的萬用路徑；改名前的 uat 路徑已移除', () => {
    expect(byApp(PROD).paths).toEqual([...NEW_PATHS, '/s/*']);
  });
  it('Tripline Beta（trip-planner.flutter#687）：只認 Beta callback，排在正式 App 之前，不搶分享連結與正式 callback', () => {
    // iOS 依 details 順序取第一個符合的 App；Beta 的路徑只有它自己登記，順序是多一層保險
    expect(aasa.applinks.details.map((d: { appID: string }) => d.appID)).toEqual([BETA, PROD]);
    expect(byApp(BETA).paths).toEqual(['/mobile/beta/oauth/callback']);
  });
  it('webcredentials 兩顆 App 都有（iOS 17.4+ 用 https callback 的 ASWebAuthenticationSession 需要）', () => {
    expect(aasa.webcredentials.apps).toEqual([PROD, BETA]);
  });
});

describe('assetlinks.json', () => {
  const links = JSON.parse(read('public/.well-known/assetlinks.json'));
  const SHA256 = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
  const byPackage = (p: string) => links.find((l: { target: { package_name: string } }) => l.target.package_name === p);

  it('正式 App 與 Tripline Beta 各一個 android_app 目標，都只授權 handle_all_urls', () => {
    expect(links.map((l: { target: { package_name: string } }) => l.target.package_name)).toEqual(['com.raychiu.tripline', 'com.raychiu.tripline.beta']);
    for (const l of links) {
      expect(l.relation).toEqual(['delegate_permission/common.handle_all_urls']);
      expect(l.target.namespace).toBe('android_app');
    }
  });
  it('正式 App：單一 Play App Signing 指紋（非 upload key）', () => {
    expect(byPackage('com.raychiu.tripline').target.sha256_cert_fingerprints).toEqual([expect.stringMatching(SHA256)]);
  });
  it('Tripline Beta：Play 主控台「應用程式簽署」頁的三張憑證（先前、使用中的傳統與後量子），任一張符合即通過驗證', () => {
    // Play 自帶的 Digital Asset Links 片段只列「先前」那張；使用中的兩張一起列，簽署金鑰怎麼輪替都不會斷
    const fps: string[] = byPackage('com.raychiu.tripline.beta').target.sha256_cert_fingerprints;
    expect(fps).toEqual([
      '6D:4E:7F:94:B6:95:25:6C:73:A5:2E:91:CA:31:84:82:7E:23:17:5B:16:B3:F8:F3:19:47:FA:48:DF:65:EB:5D',
      'F9:95:A9:3D:73:32:85:1F:AB:FA:5E:95:F8:67:FE:35:9D:0B:A5:CB:8B:B7:9C:93:B6:D3:86:10:BA:1F:2C:96',
      '10:3A:46:8F:4C:5F:86:0B:7B:64:81:62:CC:E0:4F:31:40:5E:79:3D:8E:B6:3D:7A:D5:EC:BA:68:5E:F4:51:01',
    ]);
    expect(fps).not.toContain(byPackage('com.raychiu.tripline').target.sha256_cert_fingerprints[0]);
  });
});

describe('public/_headers', () => {
  const headers = read('public/_headers');
  const block = (name: string) => {
    const lines = headers.split('\n');
    const i = lines.findIndex((l) => l === name);
    expect(i, `${name} 區塊存在`).toBeGreaterThanOrEqual(0);
    const body: string[] = [];
    for (const l of lines.slice(i + 1)) { if (/^\S/.test(l)) break; body.push(l.trim()); }
    return { index: headers.indexOf(`\n${name}\n`), body };
  };

  it('AASA（無副檔名）與 assetlinks.json 強制 Content-Type: application/json，且排在全域 /* 之前', () => {
    const global = headers.indexOf('\n/*\n');
    for (const f of ['/.well-known/apple-app-site-association', '/.well-known/assetlinks.json']) {
      const b = block(f);
      expect(b.body).toContain('Content-Type: application/json');
      expect(b.body.some((l) => /^Cache-Control: /.test(l))).toBe(true);
      expect(b.index).toBeLessThan(global);
    }
  });
  it('全域 CSP／安全標頭仍在（新路徑不得讓它們失效）', () => {
    const b = block('/*').body.join('\n');
    for (const h of ['Content-Security-Policy:', 'X-Frame-Options: DENY', 'X-Content-Type-Options: nosniff', 'Strict-Transport-Security:']) expect(b).toContain(h);
  });
});

describe('新 callback 路徑不與 SPA／Functions 衝突', () => {
  it('不在 Functions 路由內（_routes.json include 不涵蓋）→ 走靜態／SPA fallback', () => {
    const { include } = JSON.parse(read('public/_routes.json')) as { include: string[] };
    for (const p of NEW_PATHS) {
      expect(include.some((rule) => rule === p || (rule.endsWith('/*') && p.startsWith(rule.slice(0, -1)))), p).toBe(false);
    }
  });
  it('沒有 _redirects／404.html 會改寫這兩個路徑', () => {
    expect(existsSync(resolve(root, 'public/_redirects'))).toBe(false);
    expect(existsSync(resolve(root, 'public/404.html'))).toBe(false);
  });
  it('SPA 的 <Route path> 沒有任何一條會精確或以 /mobile 前綴吃掉它們（只剩 path="*" 的 LegacyRedirect 兜底）', () => {
    const paths = [...read('src/entries/main.tsx').matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]!);
    expect(paths.length).toBeGreaterThan(10);
    for (const route of paths) {
      if (route === '*') continue;
      const base = route.replace(/\/\*$/, '');
      for (const p of NEW_PATHS) {
        expect(p === route || (route.endsWith('/*') && (p === base || p.startsWith(`${base}/`))), `${route} vs ${p}`).toBe(false);
      }
    }
    expect(paths).toContain('*');
  });
  it('既有的 SPA 回跳路由未動（/oauth/authorize）', () => {
    const src = read('src/entries/main.tsx');
    expect(src).toContain('path="/oauth/authorize"');
  });
});

// 非歷史範圍：程式、設定、範本與現行文件。CHANGELOG、docs/adr、migrations、有日期的研究／QA 文件是歷史紀錄，不掃、不改寫。
const LIVE_SCOPE = ['src', 'functions', 'public', 'scripts', 'wrangler.toml', 'tests', 'CLAUDE.md', 'AGENTS.md', 'README.md', 'CONTRIBUTING.md', 'ARCHITECTURE.md', '.dev.vars.example', '.env.local.example', 'lighthouserc.json'];
const SELF = 'tests/unit/mobile-callback-main-site.test.ts';
// git grep 沒命中會以 1 結束，視為空結果；其他錯誤照拋。
const grepFiles = (pattern: string, scope: string[]) => {
  try {
    return execFileSync('git', ['grep', '--untracked', '-l', '-E', pattern, '--', ...scope], { cwd: root, encoding: 'utf-8' }).split('\n').filter(Boolean).filter((f) => f !== SELF);
  } catch (e) {
    if ((e as { status?: number }).status === 1) return [];
    throw e;
  }
};

describe('grep 守門：舊入口與舊 mobile-callback 主機不得出現（#1663／#1627）', () => {
  it('舊 mobile-callback 主機（含測試 fixture）在非歷史範圍已清空，不再有待清理清單', () => {
    expect(grepFiles('mobile-callback\\.trip-planner-dby\\.pages\\.dev', LIVE_SCOPE)).toEqual([]);
  });
  it('網站網域 trip-planner-dby.pages.dev 上的 /api 不再被當成 API 入口（舊入口已刪，API 在 trip-planner-api）', () => {
    expect(grepFiles('trip-planner-dby\\.pages\\.dev/api', LIVE_SCOPE.filter((p) => p !== 'tests'))).toEqual([]);
  });
  it('已隨舊入口刪除的 mock auth／middleware 說明不得留在現行文件與範本', () => {
    expect(grepFiles('DEV_MOCK_EMAIL|ALLOW_DEV_MOCK|_middleware\\.ts|functions/api', ['CLAUDE.md', 'AGENTS.md', 'README.md', 'CONTRIBUTING.md', '.dev.vars.example', '.env.local.example', 'wrangler.toml'])).toEqual([]);
  });
});
