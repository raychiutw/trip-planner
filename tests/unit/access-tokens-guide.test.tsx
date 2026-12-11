/**
 * 接入說明（#1778）：從存取權杖頁與明文對話框開啟的使用者說明。
 * 透過頁面（路由）驗證：MCP 網址與各工具的設定範例、存取範圍的意思、有效期限、群組 bot 的風險、入口連結。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} }),
}));

import AccessTokensPage from '../../src/pages/AccessTokensPage';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const MCP_URL = 'https://trip-planner-api-production.lean-lean.workers.dev/mcp';
const GUIDE = '/account/access-tokens/guide';

function fakeApi() {
  const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', vi.fn((url: unknown, init?: RequestInit) => {
    const path = new URL(String(url), 'http://x').pathname;
    if (path.endsWith('/my-trips')) return json([]);
    if (path.endsWith('/account/access-tokens') && (init?.method ?? 'GET') === 'GET') return json({ accessTokens: [] });
    if (path.endsWith('/account/access-tokens')) {
      const now = new Date().toISOString();
      return json({ token: 'tripline_pat_PLAINTEXT', accessToken: { id: 'at_1', name: 'bot', tokenHint: 'TEXT', scopes: ['trips:read'], tripRange: { kind: 'all' }, createdAt: now, expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(), lastUsedAt: null } }, 201);
    }
    return json({ error: { code: 'NOT_FOUND', message: path } }, 404);
  }));
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/account/access-tokens/*" element={<AccessTokensPage />} />
        <Route path="/account" element={<div data-testid="account-page" />} />
      </Routes>
    </MemoryRouter>,
  );
}

const section = (id: string) => screen.getByTestId(`access-token-guide-${id}`);

beforeEach(() => {
  window.scrollTo = vi.fn();
  __clearMyTripsCache();
  fakeApi();
});
afterEach(() => vi.unstubAllGlobals());

describe('接入說明頁', () => {
  it('MuseBot：mcp.json 用 headers 帶 Authorization: Bearer', async () => {
    renderAt(GUIDE);
    expect(await screen.findByTestId('access-token-guide')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: '接入說明' })).toBeTruthy();
    expect(screen.getByTestId('access-token-guide-mcp-url').textContent).toBe(MCP_URL);
    const json = JSON.parse(within(section('musebot')).getByTestId('access-token-guide-musebot-json').textContent ?? '');
    expect(json).toEqual({ mcpServers: { tripline: { url: MCP_URL, headers: { Authorization: 'Bearer <你的存取權杖>' } } } });
    expect(screen.queryByTestId('access-tokens-page')).toBeNull();
  });

  it('Claude 連接器走 OAuth；Claude Code 可走 OAuth 或用 --header 帶存取權杖', async () => {
    renderAt(GUIDE);
    const claude = await screen.findByTestId('access-token-guide-claude');
    expect(claude.textContent).toContain(MCP_URL);
    expect(claude.textContent).toContain('OAuth');
    expect(within(claude).getByRole('link', { name: '已連結的應用程式' }).getAttribute('href')).toBe('/account/connected-apps');

    const code = section('claude-code');
    expect(within(code).getByTestId('access-token-guide-claude-code-oauth').textContent).toBe(`claude mcp add --transport http tripline ${MCP_URL}`);
    expect(within(code).getByTestId('access-token-guide-claude-code-token').textContent)
      .toBe(`claude mcp add --transport http tripline ${MCP_URL} --header "Authorization: Bearer <你的存取權杖>"`);
  });

  it('列出每個存取範圍的意思、與成員角色取交集，以及第三方看不到的資料', async () => {
    renderAt(GUIDE);
    const scopes = await screen.findByTestId('access-token-guide-scopes');
    for (const [label, desc] of [
      ['查看行程', '讀取行程、景點與筆記'],
      ['修改行程', '新增、編輯、移動景點與行程內容'],
      ['刪除行程', '刪除景點與整個行程'],
      ['管理成員、邀請與分享連結', '加入或移除旅伴、寄送邀請、建立或關閉分享連結'],
      ['查看收藏', '讀取你收藏的地點'],
      ['修改收藏', '新增、移除收藏'],
    ]) {
      expect(within(scopes).getByText(label)).toBeTruthy();
      expect(within(scopes).getByText(desc)).toBeTruthy();
    }
    expect(scopes.textContent).toContain('角色取交集');
    expect(scopes.textContent).toContain('其他成員的 email 與緊急聯絡人電話');
  });

  it('有效期限：預設 30 天、最長 90 天、閒置 90 天失效', async () => {
    renderAt(GUIDE);
    const expiry = await screen.findByTestId('access-token-guide-expiry');
    expect(expiry.textContent).toContain('預設 30 天');
    expect(expiry.textContent).toContain('最長 90 天');
    expect(expiry.textContent).toContain('連續 90 天沒有使用');
  });

  it('群組 bot 的風險：群組成員都能用你的身分', async () => {
    renderAt(GUIDE);
    const risk = await screen.findByTestId('access-token-guide-group-risk');
    expect(risk.textContent).toContain('填進群組 bot，等於讓群組成員使用你的權限');
    expect(risk.textContent).toContain('只勾「查看行程」');
  });

  it('返回鍵回到存取權杖列表', async () => {
    renderAt(GUIDE);
    fireEvent.click(await screen.findByRole('button', { name: '返回' }));
    expect(await screen.findByTestId('access-tokens-page')).toBeTruthy();
  });
});

describe('接入說明的入口', () => {
  it('存取權杖列表頁有連到接入說明的連結', async () => {
    renderAt('/account/access-tokens');
    const link = await screen.findByTestId('access-tokens-guide-link');
    expect(link.getAttribute('href')).toBe(GUIDE);
    fireEvent.click(link);
    expect(await screen.findByTestId('access-token-guide')).toBeTruthy();
  });

  it('明文對話框的連結在新分頁開啟，不會關掉只顯示一次的明文', async () => {
    renderAt('/account/access-tokens/new');
    fireEvent.change(await screen.findByTestId('access-token-name'), { target: { value: 'bot' } });
    fireEvent.click(screen.getByTestId('access-token-create-submit'));
    const dialog = await screen.findByTestId('access-token-reveal');
    const link = within(dialog).getByTestId('access-token-reveal-guide-link');
    expect(link.getAttribute('href')).toBe(GUIDE);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });
});
