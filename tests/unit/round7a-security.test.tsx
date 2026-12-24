/**
 * round7a-security.test.tsx — v2.33.46 round 7 security fixes
 *
 * 驗證 5 個 security HIGH/MED fix 的 wiring (source-grep + behavior):
 *  1. SessionsPage logout 從 <a href> GET 改 POST button
 *  2. 訂位連結的網址與 rel：行為測試在 place-info-1930.test.tsx
 *  3. ConsentPage redirect_uri client-side guard（app identity / scope 警告改由 consent-page.test.tsx 測行為）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SESSIONS_SRC = readFileSync(path.resolve(__dirname, '../../src/pages/SessionsPage.tsx'), 'utf-8');
const CONSENT_SRC = readFileSync(path.resolve(__dirname, '../../src/pages/ConsentPage.tsx'), 'utf-8');
const TRIP_SRC = readFileSync(path.resolve(__dirname, '../../src/pages/TripPage.tsx'), 'utf-8');
const LOGIN_SRC = readFileSync(path.resolve(__dirname, '../../src/pages/LoginPage.tsx'), 'utf-8');

describe('v2.33.46 round 7a — SessionsPage logout CSRF fix', () => {
  it('logout 改 POST button (拔 GET <a href>)', () => {
    expect(SESSIONS_SRC).not.toMatch(/<a\s+href="\/api\/oauth\/logout"/);
    expect(SESSIONS_SRC).toMatch(/typedApiRaw\.post\(['"]\/api\/oauth\/logout['"]/);
  });

  it('button onClick navigate to /login replace', () => {
    expect(SESSIONS_SRC).toMatch(/navigate\(['"]\/login['"]\s*,\s*\{\s*replace:\s*true/);
  });
});

describe('v2.33.46 round 7a — ConsentPage redirect guard', () => {
  it('redirect_uri client-side validation', () => {
    expect(CONSENT_SRC).toMatch(/function isPlausibleRedirectUri/);
    expect(CONSENT_SRC).toMatch(/url\.protocol === ['"]https:['"]/);
    expect(CONSENT_SRC).toMatch(/redirect_uri 不合法/);
  });
});

describe('v2.33.46 round 7a — TripPage setTimeout cleanup', () => {
  it('rAF + setTimeout 有 cleanup return', () => {
    // Look for cancelAnimationFrame + clearTimeout in the autolocate effect cleanup
    expect(TRIP_SRC).toMatch(/cancelAnimationFrame\(rafId\)/);
    expect(TRIP_SRC).toMatch(/clearTimeout\(timeoutId\)/);
  });
});

describe('v2.33.46 round 7a — LoginPage countdown timer baseline', () => {
  it('用 Date.now baseline 取代純 -1 counter', () => {
    expect(LOGIN_SRC).toMatch(/lockedUntilRef\s*=\s*useRef<number \| null>/);
    expect(LOGIN_SRC).toMatch(/Date\.now\(\)\s*\+\s*lockedRetryAfter\s*\*\s*1000/);
    expect(LOGIN_SRC).toMatch(/Math\.ceil\(\(until\s*-\s*Date\.now\(\)\)\s*\/\s*1000\)/);
  });
});
