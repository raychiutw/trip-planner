/**
 * AccessTokensPage（#1769）：存取權杖的列表、建立、明文只顯示一次、撤銷、重新建立。
 * 透過頁面（路由＋fetch）驗證行為；api 以路由式 fetch stub 模擬，形狀照 contracts/openapi.json 的 Account_AccessToken*。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} }),
}));

import AccessTokensPage from '../../src/pages/AccessTokensPage';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const NOW = new Date('2026-12-11T04:00:00Z').getTime();
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

const FAMILY = {
  id: 'at_1', name: '家族群組 MuseBot', tokenHint: 'aB3x', scopes: ['trips:read'], tripRange: { kind: 'all' },
  createdAt: iso(NOW - 2 * DAY), expiresAt: iso(NOW + 28 * DAY), lastUsedAt: iso(NOW - 2 * 60 * 60 * 1000),
};
const MINE = {
  id: 'at_2', name: '我的 MuseBot', tokenHint: 'Zz9q', scopes: ['trips:read', 'trips:write', 'favorites:read'],
  tripRange: { kind: 'selected', tripIds: ['okinawa', 'kyoto'] },
  createdAt: iso(NOW - 23 * DAY), expiresAt: iso(NOW + 7 * DAY), lastUsedAt: null,
};
const TRIPS = [
  { tripId: 'okinawa', name: '沖繩五日', startDate: '2026-12-24', endDate: '2026-12-28', role: 'owner' },
  { tripId: 'kyoto', name: '京都賞楓', startDate: '2026-11-20', endDate: '2026-11-24', role: 'member' },
  { tripId: 'seoul', name: '首爾週末', startDate: '2027-01-16', endDate: '2027-01-18', role: 'viewer' },
];

interface Call { method: string; path: string; body: unknown }

function fakeApi(opts: { tokens?: unknown[]; createStatus?: number } = {}) {
  let tokens = [...(opts.tokens ?? [FAMILY, MINE])] as Array<Record<string, unknown>>;
  const calls: Call[] = [];
  const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', vi.fn((url: unknown, init?: RequestInit) => {
    const path = new URL(String(url), 'http://x').pathname;
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (path.endsWith('/my-trips')) return json(TRIPS);
    if (path.endsWith('/account/access-tokens') && method === 'GET') return json({ accessTokens: tokens });
    if (path.endsWith('/account/access-tokens') && method === 'POST') {
      if (opts.createStatus === 409) return json({ error: { code: 'ACCESS_TOKEN_LIMIT_REACHED', message: 'limit' } }, 409);
      const b = body as { name: string; scopes: string[]; tripRange: unknown; expiresInDays: number };
      const created = { id: `at_new${tokens.length}`, name: b.name, tokenHint: 'NEW1', scopes: b.scopes, tripRange: b.tripRange, createdAt: iso(NOW), expiresAt: iso(NOW + b.expiresInDays * DAY), lastUsedAt: null };
      tokens = [created, ...tokens];
      return json({ token: 'tripline_pat_SECRETplaintextVALUE0000000000000000000000NEW1', accessToken: created }, 201);
    }
    const del = /\/account\/access-tokens\/([^/]+)$/.exec(path);
    if (del && method === 'DELETE') {
      tokens = tokens.filter((t) => t.id !== del[1]);
      return json({ ok: true, revokedId: del[1] });
    }
    return json({ error: { code: 'NOT_FOUND', message: path } }, 404);
  }));
  return { calls };
}

function ConnectProbe() {
  const { pathname, search } = useLocation();
  return <div data-testid="connect-bot-probe">{pathname + search}</div>;
}

function renderPage(path = '/account/access-tokens') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/account/access-tokens/*" element={<AccessTokensPage />} />
        <Route path="/account" element={<div data-testid="account-page" />} />
        <Route path="/bot/connect" element={<ConnectProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  window.scrollTo = vi.fn();
  __clearMyTripsCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('AccessTokensPage 列表', () => {
  it('每列顯示名稱、存取範圍文案、行程範圍與剩餘天數；剩 7 天內才有「重新建立」', async () => {
    fakeApi();
    renderPage();
    const family = await screen.findByTestId('access-token-at_1');
    expect(within(family).getByText('家族群組 MuseBot')).toBeTruthy();
    expect(within(family).getByText('查看行程')).toBeTruthy();
    expect(within(family).getByText(/行程：全部行程/)).toBeTruthy();
    expect(within(family).getByText(/還有 28 天/)).toBeTruthy();
    expect(within(family).queryByRole('button', { name: /重新建立/ })).toBeNull();

    const mine = screen.getByTestId('access-token-at_2');
    expect(within(mine).getByText('修改行程')).toBeTruthy();
    expect(within(mine).getByText('查看收藏')).toBeTruthy();
    await waitFor(() => expect(within(mine).getByText(/行程：沖繩五日、京都賞楓/)).toBeTruthy());
    expect(within(mine).getByText('剩 7 天')).toBeTruthy();
    expect(within(mine).getByText(/最後使用：從未使用/)).toBeTruthy();
    expect(within(mine).getByRole('button', { name: '用「我的 MuseBot」的設定重新建立' })).toBeTruthy();
  });

  it('沒有存取權杖：顯示空狀態與建立入口', async () => {
    fakeApi({ tokens: [] });
    renderPage();
    expect(await screen.findByText('還沒有存取權杖')).toBeTruthy();
    expect(screen.getByRole('button', { name: '建立存取權杖' })).toBeTruthy();
  });
});

describe('AccessTokensPage 建立（#1799 改走接上新的 Bot）', () => {
  it('建立入口與舊的建立網址都轉到 /bot/connect', async () => {
    fakeApi({ tokens: [] });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '建立存取權杖' }));
    expect((await screen.findByTestId('connect-bot-probe')).textContent).toBe('/bot/connect');
  });

  it('/account/access-tokens/new 轉到 /bot/connect', async () => {
    fakeApi();
    renderPage('/account/access-tokens/new');
    expect((await screen.findByTestId('connect-bot-probe')).textContent).toBe('/bot/connect');
  });
});

describe('AccessTokensPage 撤銷與重新建立', () => {
  it('撤銷要先確認；確認後打 DELETE、該列消失', async () => {
    const { calls } = fakeApi();
    renderPage();
    fireEvent.click(await screen.findByTestId('access-token-revoke-at_2'));
    expect(screen.getByText('撤銷「我的 MuseBot」？')).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(screen.queryByTestId('access-token-at_2')).toBeNull());
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([expect.stringMatching(/\/account\/access-tokens\/at_2$/)]);
    expect(screen.getByTestId('access-token-at_1')).toBeTruthy();
  });

  it('重新建立：帶原權杖 id 轉到 /bot/connect?from=', async () => {
    const { calls } = fakeApi();
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '用「我的 MuseBot」的設定重新建立' }));
    expect((await screen.findByTestId('connect-bot-probe')).textContent).toBe('/bot/connect?from=at_2');
    expect(calls.some((c) => c.method === 'POST' || c.method === 'DELETE')).toBe(false);
  });
});
