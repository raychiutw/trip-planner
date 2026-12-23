/**
 * #1791：聊天頁退場，/bot 是 Bot 頁；舊的 /chat、/manage 轉到 /bot。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const MAIN_SRC = readFileSync(path.resolve(__dirname, '../../src/entries/main.tsx'), 'utf8');

describe('main.tsx — Bot 頁路由', () => {
  it('/bot 指 BotPage', () => {
    expect(MAIN_SRC).toMatch(/path="\/bot"[\s\S]{0,40}<BotPage/);
  });

  it.each(['/chat', '/chat/', '/manage', '/manage/'])('%s 轉到 /bot', (p) => {
    expect(MAIN_SRC).toContain(`<Route path="${p}" element={<Navigate to="/bot" replace />} />`);
  });

  it('/bot/:kind/:id 指我的 Bot 詳情頁', () => {
    expect(MAIN_SRC).toMatch(/path="\/bot\/:kind\/:id"[\s\S]{0,40}<MyBotDetailPage/);
  });

  it.each(['/account/access-tokens/*', '/account/connected-apps', '/settings/connected-apps'])('舊網址 %s 轉到 /bot', (p) => {
    const routes = MAIN_SRC.match(new RegExp(`<Route path="${p.replace(/[/*]/g, (c) => `\\${c}`)}" element=\\{[^}]*\\} />`, 'g')) ?? [];
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) expect(r).toContain('<Navigate to="/bot" replace />');
  });

  it('舊的建立網址 /account/access-tokens/new 轉到 /bot/connect', () => {
    expect(MAIN_SRC.match(/<Route path="\/account\/access-tokens\/new" element=\{<Navigate to="\/bot\/connect" replace \/>\} \/>/g)).toHaveLength(2);
  });

  it('帳號設定不再掛舊的存取權杖、已連結的應用程式頁', () => {
    expect(MAIN_SRC).not.toMatch(/<AccessTokensPage|<ConnectedAppsPage/);
  });

  it('聊天頁不再存在', () => {
    expect(MAIN_SRC).not.toMatch(/ChatPage/);
    expect(existsSync(path.resolve(__dirname, '../../src/pages/ChatPage.tsx'))).toBe(false);
  });
});
