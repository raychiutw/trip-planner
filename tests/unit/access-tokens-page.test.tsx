/**
 * AccessTokensPage（#1769）：存取權杖的列表、建立、明文只顯示一次、撤銷、重新建立。
 * 透過頁面（路由＋fetch）驗證行為；api 以路由式 fetch stub 模擬，形狀照 contracts/openapi.json 的 Account_AccessToken*。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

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

function renderPage(path = '/account/access-tokens') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/account/access-tokens/*" element={<AccessTokensPage />} />
        <Route path="/account" element={<div data-testid="account-page" />} />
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

describe('AccessTokensPage 建立', () => {
  it('預設只勾查看行程、警告是提醒；勾了會改動資料的範圍警告轉紅並點名', async () => {
    fakeApi();
    renderPage('/account/access-tokens/new');
    const warning = await screen.findByTestId('access-token-group-warning');
    expect(warning.getAttribute('data-danger')).toBe('false');
    expect(warning.textContent).toContain('填進群組 bot，等於讓群組成員使用你的權限');
    const checked = screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked).map((c) => c.getAttribute('data-testid'));
    expect(checked).toEqual(['access-token-scope-trips:read']);

    fireEvent.click(screen.getByTestId('access-token-scope-trips:write'));
    fireEvent.click(screen.getByTestId('access-token-scope-trips:manage'));
    expect(warning.getAttribute('data-danger')).toBe('true');
    expect(warning.getAttribute('role')).toBe('alert');
    expect(warning.textContent).toContain('「修改行程」「管理成員、邀請與分享連結」');
  });

  it('送出名稱／存取範圍／行程範圍／30 天；明文與 MuseBot 設定只在對話框顯示一次，按完成後就消失', async () => {
    const { calls } = fakeApi();
    renderPage('/account/access-tokens/new');
    fireEvent.change(await screen.findByTestId('access-token-name'), { target: { value: '  旅伴 bot ' } });
    fireEvent.click(screen.getByTestId('access-token-trips-selected'));
    fireEvent.click(await screen.findByTestId('access-token-trip-seoul'));
    fireEvent.click(screen.getByTestId('access-token-create-submit'));

    const dialog = await screen.findByTestId('access-token-reveal');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: '旅伴 bot', scopes: ['trips:read'], tripRange: { kind: 'selected', tripIds: ['seoul'] }, expiresInDays: 30,
    });
    const token = 'tripline_pat_SECRETplaintextVALUE0000000000000000000000NEW1';
    expect(within(dialog).getByTestId('access-token-plaintext').textContent).toBe(token);
    expect(JSON.parse(within(dialog).getByTestId('access-token-mcp-json').textContent ?? '')).toEqual({
      mcpServers: { tripline: { url: 'https://trip-planner-api-production.lean-lean.workers.dev/mcp', headers: { Authorization: `Bearer ${token}` } } },
    });
    // 背景已回到列表，新權杖在最上面
    expect(screen.getByTestId('access-tokens-page')).toBeTruthy();
    expect(screen.getByTestId('access-token-at_new2')).toBeTruthy();

    fireEvent.click(within(dialog).getByTestId('access-token-reveal-done'));
    expect(screen.queryByTestId('access-token-reveal')).toBeNull();
    expect(document.body.textContent).not.toContain(token);
  });

  it('已達上限（409）：留在表單並說明要先撤銷', async () => {
    fakeApi({ createStatus: 409 });
    renderPage('/account/access-tokens/new');
    fireEvent.change(await screen.findByTestId('access-token-name'), { target: { value: 'x' } });
    fireEvent.click(screen.getByTestId('access-token-create-submit'));
    expect((await screen.findByTestId('access-token-create-error')).textContent).toBe('最多同時有 10 組存取權杖，請先撤銷不用的再建立。');
    expect(screen.queryByTestId('access-token-reveal')).toBeNull();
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

  it('重新建立：預填同一組名稱／存取範圍／行程範圍、到期重設 30 天；送出後舊的仍在', async () => {
    const { calls } = fakeApi();
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '用「我的 MuseBot」的設定重新建立' }));
    expect(await screen.findByText('重新建立存取權杖')).toBeTruthy();
    expect((screen.getByTestId('access-token-name') as HTMLInputElement).value).toBe('我的 MuseBot');
    const checked = screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked).map((c) => c.getAttribute('data-testid'));
    expect(checked).toEqual(['access-token-scope-trips:read', 'access-token-scope-trips:write', 'access-token-scope-favorites:read', 'access-token-trip-okinawa', 'access-token-trip-kyoto']);
    expect(screen.getByTestId('access-token-expiry-30').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('access-token-group-warning').getAttribute('data-danger')).toBe('true');
    expect(screen.getByTestId('access-token-recreate-note').textContent).toContain('2026/12/18 到期');

    fireEvent.click(screen.getByTestId('access-token-create-submit'));
    await screen.findByTestId('access-token-reveal');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: '我的 MuseBot', scopes: ['trips:read', 'trips:write', 'favorites:read'], tripRange: { kind: 'selected', tripIds: ['okinawa', 'kyoto'] }, expiresInDays: 30,
    });
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(screen.getByTestId('access-token-at_2')).toBeTruthy();
  });
});
