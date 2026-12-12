/**
 * Bot 頁：登入時最上方是「我的 Bot」清單與「接上新的 Bot」，接入說明在清單下方預設收合；
 * 未登入維持說明卡、登入鈕與接入說明。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { CurrentUser } from '../../src/hooks/useCurrentUser';

const auth = vi.hoisted(() => ({ user: undefined as CurrentUser | null | undefined }));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: auth.user, reload: () => {} }),
}));

import BotPage from '../../src/pages/BotPage';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const USER: CurrentUser = { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: 'Ray', avatarUrl: null, createdAt: '' };
const NOW = new Date('2026-12-11T04:00:00Z').getTime();
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

const FAMILY = {
  id: 'at_1', name: '家族群組 MuseBot', tokenHint: 'aB3x', scopes: ['trips:read'], tripRange: { kind: 'selected', tripIds: ['okinawa', 'kyoto'] },
  createdAt: iso(NOW - 2 * DAY), expiresAt: iso(NOW + 28 * DAY), lastUsedAt: iso(NOW - 2 * 60 * 60 * 1000),
};
const MINE = {
  id: 'at_2', name: '我的 MuseBot', tokenHint: 'Zz9q', scopes: ['trips:read', 'trips:write', 'trips:delete', 'trips:manage'], tripRange: { kind: 'all' },
  createdAt: iso(NOW - 23 * DAY), expiresAt: iso(NOW + 5 * DAY), lastUsedAt: null,
};
const CLAUDE = {
  client_id: 'https://claude.ai/oauth/mcp-client-metadata', app_name: 'Claude', app_description: null, app_logo_url: null, homepage_url: null,
  status: 'active', scopes: ['trips:read', 'trips:write'], granted_at: Date.UTC(2026, 11, 2), kind: 'mcp_oauth', trip_range: { kind: 'all' },
};

function stubApi(opts: { tokens?: unknown[]; apps?: unknown[] } = {}) {
  const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', vi.fn((url: unknown) => {
    const path = new URL(String(url), 'http://x').pathname;
    if (path.endsWith('/account/access-tokens')) return json({ accessTokens: opts.tokens ?? [FAMILY, MINE] });
    if (path.endsWith('/account/connected-apps')) return json({ apps: opts.apps ?? [CLAUDE] });
    return json([]);
  }));
}

function renderBot() {
  return render(
    <MemoryRouter initialEntries={['/bot']}>
      <Routes>
        <Route path="/bot" element={<BotPage />} />
        <Route path="/login" element={<div data-testid="login-page" />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  __clearMyTripsCache();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  stubApi();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Bot 頁（登入）', () => {
  it('最上方「我的 Bot」清單：權杖與 登入授權同一張，標籤區分，點列進詳情頁', async () => {
    auth.user = USER;
    renderBot();
    expect(screen.getByRole('heading', { level: 1, name: 'Bot' })).toBeTruthy();
    const list = screen.getByTestId('my-bots');
    expect(within(list).getByRole('heading', { name: '我的 Bot' })).toBeTruthy();
    const family = await within(list).findByRole('link', { name: /家族群組 MuseBot/ });
    expect(family.getAttribute('href')).toBe('/bot/token/at_1');
    expect(family.textContent).toContain('存取權杖');
    expect(family.textContent).toContain('可查看');
    expect(family.textContent).toContain('2 個行程');
    expect(family.textContent).toContain('最後使用：2 小時前');
    expect(family.textContent).toContain('2027/01/08 到期');

    const claude = within(list).getByRole('link', { name: /Claude/ });
    expect(claude.getAttribute('href')).toBe('/bot/oauth/https%3A%2F%2Fclaude.ai%2Foauth%2Fmcp-client-metadata');
    expect(claude.textContent).toContain('登入授權');
    expect(claude.textContent).toContain('可查看、可修改');
    expect(claude.textContent).toContain('全部行程');
    expect(claude.textContent).toContain('授權於 2026年12月2日');
    expect(claude.textContent).not.toContain('到期');
  });

  it('權限摘要列出查看／修改／刪除／管理成員；到期前 7 天標「即將到期」', async () => {
    auth.user = USER;
    renderBot();
    const mine = await screen.findByRole('link', { name: /我的 MuseBot/ });
    expect(mine.textContent).toContain('可查看、可修改、可刪除、可管理成員');
    expect(mine.textContent).toContain('即將到期');
    expect(mine.textContent).toContain('最後使用：從未使用');
    expect(screen.getByRole('link', { name: /家族群組 MuseBot/ }).textContent).not.toContain('即將到期');
  });

  it('預先註冊的登入授權沒有行程範圍時，清單列顯示全部行程', async () => {
    auth.user = USER;
    const CALENDAR = { ...CLAUDE, client_id: 'calendar-exporter', app_name: 'Calendar Exporter', kind: 'oauth', scopes: ['openid', 'trips:read'], trip_range: undefined };
    stubApi({ tokens: [], apps: [CALENDAR] });
    renderBot();
    const row = await screen.findByRole('link', { name: /Calendar Exporter/ });
    expect(row.textContent).toContain('可查看');
    expect(row.textContent).toContain('全部行程');
  });

  it('「接上新的 Bot」導到逐步新增流程；清單列上沒有撤銷鈕', async () => {
    auth.user = USER;
    renderBot();
    await screen.findByRole('link', { name: /家族群組 MuseBot/ });
    expect(screen.getByRole('link', { name: '接上新的 Bot' }).getAttribute('href')).toBe('/bot/connect');
    expect(screen.queryByRole('button', { name: /撤銷/ })).toBeNull();
    expect(screen.queryByRole('link', { name: '建立存取權杖' })).toBeNull();
  });

  it('空清單有引導', async () => {
    auth.user = USER;
    stubApi({ tokens: [], apps: [] });
    renderBot();
    const empty = await screen.findByTestId('my-bots-empty');
    expect(empty.textContent).toContain('還沒有接上任何 Bot');
    expect(empty.textContent).toContain('接上新的 Bot');
    expect(empty.textContent).toContain('選登入授權或存取權杖');
  });

  it('不列已過期的權杖', async () => {
    auth.user = USER;
    stubApi({ tokens: [{ ...FAMILY, expiresAt: iso(NOW - 1000) }], apps: [] });
    renderBot();
    await screen.findByTestId('my-bots-empty');
    expect(screen.queryByText('家族群組 MuseBot')).toBeNull();
  });

  it('載入失敗顯示錯誤', async () => {
    auth.user = USER;
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 500, headers: { 'Content-Type': 'application/json' } }))));
    renderBot();
    expect((await screen.findByTestId('my-bots-error')).textContent).toContain('無法載入');
  });

  it('接入說明在清單下方、預設收合，按下展開', async () => {
    auth.user = USER;
    renderBot();
    const toggle = screen.getByRole('button', { name: '接入說明' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('access-token-guide-url')).toBeNull();
    expect(screen.getByTestId('my-bots').compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    for (const id of ['url', 'oauth', 'token', 'scopes', 'expiry', 'group-risk']) {
      expect(screen.getByTestId(`access-token-guide-${id}`)).toBeTruthy();
    }
  });
});

describe('Bot 頁（未登入）', () => {
  it('說明卡只有登入（登入後回到 Bot 頁），沒有需要登入的動作與清單', () => {
    auth.user = null;
    renderBot();
    const intro = screen.getByTestId('bot-intro');
    expect(within(intro).getByRole('heading', { name: '讓你的 Bot 管理行程' })).toBeTruthy();
    expect(within(intro).getByRole('link', { name: '登入' }).getAttribute('href')).toBe('/login?redirect_after=%2Fbot');
    expect(screen.queryByRole('link', { name: '接上新的 Bot' })).toBeNull();
    expect(screen.queryByTestId('my-bots')).toBeNull();
    expect(screen.queryByTestId('login-page')).toBeNull();
  });

  it('說明卡與登入鈕之下顯示完整接入說明（不收合）', () => {
    auth.user = null;
    renderBot();
    const intro = screen.getByTestId('bot-intro');
    for (const id of ['url', 'oauth', 'token', 'scopes', 'expiry', 'group-risk']) {
      const section = screen.getByTestId(`access-token-guide-${id}`);
      expect(intro.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('確認登入中不先畫未登入的登入鈕，也不打 api', () => {
    auth.user = undefined;
    renderBot();
    expect(screen.queryByRole('link', { name: '登入' })).toBeNull();
    expect(screen.queryByRole('link', { name: '接上新的 Bot' })).toBeNull();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
