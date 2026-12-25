/**
 * v2.32.4 fix — `/account/*` vs `/settings/*` direct URL 跨 prefix routing。
 *
 * Bug context：account hub 用 `/account/*` (appearance)，sessions
 * 跟 connected-apps 歷史上配在 `/settings/*`。User 直接打 URL 或舊書籤可能
 * 用任一 prefix，但 React Router 沒 alias → catch-all 落 /trips。
 *
 * Fix：alias route 讓兩個 prefix 都 valid。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const MAIN_SRC = readFileSync(
  path.resolve(__dirname, '../../src/entries/main.tsx'),
  'utf8',
);

describe('main.tsx — account/settings cross-prefix route aliases', () => {
  it('/account/sessions alias 指 SessionsPage', () => {
    expect(MAIN_SRC).toMatch(
      /path="\/account\/sessions"[\s\S]{0,80}<SessionsPage/,
    );
  });


  it('/settings/appearance alias 指 AppearanceSettingsPage', () => {
    expect(MAIN_SRC).toMatch(
      /path="\/settings\/appearance"[\s\S]{0,80}<AppearanceSettingsPage/,
    );
  });

  it.each(['/account/notifications', '/settings/notifications'])('%s 已移除，兩張路由表都導回帳號頁', (route) => {
    const targets = [...MAIN_SRC.matchAll(/<Route path="([^"]+)" element=\{<(.+?) \/>\}/g)]
      .filter(([, path]) => path === route)
      .map(([, , element]) => element);
    expect(targets).toEqual(['Navigate to="/account" replace', 'Navigate to="/account" replace']);
  });

  it('原 /settings/sessions canonical 保留', () => {
    expect(MAIN_SRC).toMatch(/path="\/settings\/sessions"[\s\S]{0,80}<SessionsPage/);
  });

  it('原 /account/appearance canonical 保留', () => {
    expect(MAIN_SRC).toMatch(/path="\/account\/appearance"[\s\S]{0,80}<AppearanceSettingsPage/);
  });
});
