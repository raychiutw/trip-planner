import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, waitFor, within, act } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} }),
}));

import ConnectBotPage from '../../src/pages/ConnectBotPage';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const NOW = new Date('2026-12-11T04:00:00Z').getTime();
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();
const PROD_MCP = 'https://trip-planner-api-production.lean-lean.workers.dev/mcp';
const TOKEN = 'tripline_pat_SECRETplaintextVALUE0000000000000000000000NEW1';

const MINE = {
  id: 'at_2', name: '我的 MuseBot', tokenHint: 'Zz9q', scopes: ['trips:read', 'trips:write', 'favorites:read'],
  tripRange: { kind: 'selected', tripIds: ['okinawa', 'kyoto'] },
  createdAt: iso(NOW - 23 * DAY), expiresAt: iso(NOW + 7 * DAY), lastUsedAt: null,
};
const TRIPS = [
  { tripId: 'okinawa', name: '沖繩五日', startDate: '2026-12-24', endDate: '2026-12-28', role: 'owner' },
  { tripId: 'kyoto', name: '京都賞楓', startDate: '2026-11-20', endDate: '2026-11-24', role: 'member' },
];

interface Call { method: string; path: string; body: unknown }

function fakeApi(opts: { createStatus?: number } = {}) {
  let tokens = [MINE] as Array<Record<string, unknown>>;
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
      const created = { id: 'at_new', name: b.name, tokenHint: 'NEW1', scopes: b.scopes, tripRange: b.tripRange, createdAt: iso(NOW), expiresAt: iso(NOW + b.expiresInDays * DAY), lastUsedAt: null };
      tokens = [created, ...tokens];
      return json({ token: TOKEN, accessToken: created }, 201);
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

function renderPage(path = '/bot/connect') {
  const router = createMemoryRouter([
    { path: '/bot/connect', element: <ConnectBotPage /> },
    { path: '/bot', element: <div data-testid="bot-list" /> },
  ], { initialEntries: ['/bot', path], initialIndex: 1 });
  render(<RouterProvider router={router} />);
  return router;
}

const next = () => fireEvent.click(screen.getByTestId('connect-bot-next'));
const back = (router: ReturnType<typeof renderPage>) => act(() => { void router.navigate(-1); });
const checkedIds = () => screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked).map((c) => c.getAttribute('data-testid'));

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

describe('接上新的 Bot：選工具', () => {
  it('選 Claude 不建立權杖：顯示可複製的 MCP 網址與分工具說明，完成回 Bot 清單', async () => {
    const { calls } = fakeApi();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-tool-claude'));
    next();

    const step = await screen.findByTestId('connect-bot-oauth');
    expect(within(step).getByTestId('connect-bot-mcp-url').textContent).toBe(PROD_MCP);
    fireEvent.click(within(step).getByTestId('connect-bot-copy-mcp-url'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(PROD_MCP));
    expect(within(step).getByText('已複製')).toBeTruthy();
    expect(step.textContent).toContain('自訂連接器');
    fireEvent.click(within(step).getByRole('button', { name: 'Claude Code' }));
    expect(step.textContent).toContain(`claude mcp add --transport http tripline ${PROD_MCP}`);
    expect(step.textContent).toContain('在工具那邊登入並授權後，它會出現在「我的 Bot」');

    fireEvent.click(screen.getByTestId('connect-bot-finish'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bot'));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });
});

describe('接上新的 Bot：存取權杖五步', () => {
  it('群組 bot：只勾查看、預設指定行程、顯示群組警告；有進度指示，上一頁回到上一步且保留選擇', async () => {
    fakeApi();
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-tool-musebot'));
    next();
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 1 步，共 5 步 · 誰會使用');
    expect(screen.getByText(/會建立一組存取權杖/)).toBeTruthy();
    expect((screen.getByTestId('connect-bot-next') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('connect-bot-audience-group'));
    expect(screen.getByTestId('access-token-group-warning')).toBeTruthy();
    next();

    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 2 步，共 5 步 · 存取範圍');
    expect(checkedIds()).toEqual(['access-token-scope-trips:read']);
    expect(screen.getByTestId('access-token-group-warning').getAttribute('data-danger')).toBe('false');
    fireEvent.click(screen.getByTestId('access-token-scope-trips:write'));
    expect(screen.getByTestId('access-token-group-warning').getAttribute('data-danger')).toBe('true');
    next();

    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 3 步，共 5 步 · 行程範圍');
    expect((screen.getByTestId('access-token-trips-selected') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('connect-bot-next') as HTMLButtonElement).disabled).toBe(true);

    back(router);
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 2 步');
    expect(checkedIds()).toEqual(['access-token-scope-trips:read', 'access-token-scope-trips:write']);
    expect(router.state.location.pathname).toBe('/bot/connect');
  });

  it('只有我自己：勾查看＋修改、不勾刪除與管理成員、預設全部行程；建立後權杖與設定片段只在完成步驟顯示', async () => {
    const { calls } = fakeApi();
    renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-tool-musebot'));
    next();
    fireEvent.click(screen.getByTestId('connect-bot-audience-self'));
    expect(screen.queryByTestId('access-token-group-warning')).toBeNull();
    next();
    expect(checkedIds()).toEqual(['access-token-scope-trips:read', 'access-token-scope-trips:write']);
    next();
    expect((screen.getByTestId('access-token-trips-all') as HTMLInputElement).checked).toBe(true);
    next();
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 4 步，共 5 步 · 名稱與到期日');
    expect((screen.getByTestId('connect-bot-create') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId('access-token-name'), { target: { value: ' 我的 MuseBot ' } });
    fireEvent.click(screen.getByTestId('access-token-expiry-90'));
    fireEvent.click(screen.getByTestId('connect-bot-create'));

    const done = await screen.findByTestId('connect-bot-done');
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 5 步，共 5 步 · 完成');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: '我的 MuseBot', scopes: ['trips:read', 'trips:write'], tripRange: { kind: 'all' }, expiresInDays: 90,
    });
    expect(within(done).getByTestId('access-token-plaintext').textContent).toBe(TOKEN);
    expect(JSON.parse(within(done).getByTestId('access-token-mcp-json').textContent ?? '')).toEqual({
      mcpServers: { tripline: { url: PROD_MCP, headers: { Authorization: `Bearer ${TOKEN}` } } },
    });
    expect(within(done).queryByTestId('connect-bot-revoke-old')).toBeNull();
  });

  it('其他只能填 header 的工具：完成步驟給 MCP 網址與 Authorization header', async () => {
    fakeApi();
    renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-tool-header'));
    next();
    fireEvent.click(screen.getByTestId('connect-bot-audience-self'));
    next(); next(); next();
    fireEvent.change(screen.getByTestId('access-token-name'), { target: { value: 'x' } });
    fireEvent.click(screen.getByTestId('connect-bot-create'));
    const done = await screen.findByTestId('connect-bot-done');
    expect(within(done).getByTestId('access-token-config-url').textContent).toBe(PROD_MCP);
    expect(within(done).getByTestId('access-token-config-header').textContent).toBe(`Authorization: Bearer ${TOKEN}`);
    expect(within(done).queryByTestId('access-token-mcp-json')).toBeNull();
  });

  it('已達 10 組上限：停在名稱與到期日並說明要先撤銷', async () => {
    fakeApi({ createStatus: 409 });
    renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-tool-musebot'));
    next();
    fireEvent.click(screen.getByTestId('connect-bot-audience-self'));
    next(); next(); next();
    fireEvent.change(screen.getByTestId('access-token-name'), { target: { value: 'x' } });
    fireEvent.click(screen.getByTestId('connect-bot-create'));
    expect((await screen.findByTestId('connect-bot-error')).textContent).toBe('最多同時有 10 組存取權杖，請先到「我的 Bot」撤銷不用的再建立。');
    expect(screen.queryByTestId('connect-bot-done')).toBeNull();
    expect(screen.getByTestId('access-token-name')).toBeTruthy();
  });
});

describe('接上新的 Bot：重新建立', () => {
  it('帶入原設定走同一流程（從「誰會使用」開始，選了也不覆蓋原設定）；建立後詢問撤銷舊權杖，確認文案照規格', async () => {
    const { calls } = fakeApi();
    const router = renderPage('/bot/connect?from=at_2');
    expect(await screen.findByText('重新建立存取權杖')).toBeTruthy();
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 1 步，共 5 步');
    expect(screen.getByTestId('access-token-recreate-note').textContent).toContain('我的 MuseBot');
    fireEvent.click(screen.getByTestId('connect-bot-audience-self'));
    next();
    expect(checkedIds()).toEqual(['access-token-scope-trips:read', 'access-token-scope-trips:write', 'access-token-scope-favorites:read']);
    next();
    await waitFor(() => expect(checkedIds()).toEqual(['access-token-trip-okinawa', 'access-token-trip-kyoto']));
    next();
    expect((screen.getByTestId('access-token-name') as HTMLInputElement).value).toBe('我的 MuseBot');
    expect(screen.getByTestId('access-token-expiry-30').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('connect-bot-create'));

    const ask = await screen.findByTestId('connect-bot-revoke-old');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: '我的 MuseBot', scopes: ['trips:read', 'trips:write', 'favorites:read'], tripRange: { kind: 'selected', tripIds: ['okinawa', 'kyoto'] }, expiresInDays: 30,
    });
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(within(ask).getByTestId('connect-bot-revoke-old-button'));
    expect(screen.getByText('撤銷「我的 MuseBot」？')).toBeTruthy();
    expect(screen.getByText('「我的 MuseBot」（結尾 …Zz9q）會立即失去存取權，已經貼在工具裡的設定會失效，無法復原。')).toBeTruthy();
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await screen.findByTestId('connect-bot-revoke-old-done');
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([expect.stringMatching(/\/account\/access-tokens\/at_2$/)]);
    expect(screen.getByTestId('access-token-plaintext').textContent).toBe(TOKEN);

    fireEvent.click(screen.getByTestId('connect-bot-finish'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bot'));
  });
});

describe('接上新的 Bot：中途離開', () => {
  it('已填資料要離開：確認「放棄這次設定？」，繼續設定就留下，放棄才離開', async () => {
    fakeApi();
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-tool-musebot'));
    next();
    fireEvent.click(screen.getByTestId('connect-bot-audience-group'));
    next();

    act(() => { void router.navigate('/bot'); });
    expect(await screen.findByText('放棄這次設定？')).toBeTruthy();
    fireEvent.click(screen.getByTestId('confirm-modal-cancel'));
    expect(router.state.location.pathname).toBe('/bot/connect');
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 2 步');

    back(router);
    back(router);
    back(router);
    expect(await screen.findByText('放棄這次設定？')).toBeTruthy();
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bot'));
  });

  it('還沒填資料：選了工具就回上一頁不必確認', async () => {
    fakeApi();
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-tool-claude'));
    next();
    back(router);
    expect(screen.getByTestId('connect-bot-tool-claude')).toBeTruthy();
    back(router);
    await waitFor(() => expect(router.state.location.pathname).toBe('/bot'));
    expect(screen.queryByText('放棄這次設定？')).toBeNull();
  });

  it('完成步驟離開前提醒權杖只顯示一次', async () => {
    fakeApi();
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-tool-musebot'));
    next();
    fireEvent.click(screen.getByTestId('connect-bot-audience-self'));
    next(); next(); next();
    fireEvent.change(screen.getByTestId('access-token-name'), { target: { value: 'x' } });
    fireEvent.click(screen.getByTestId('connect-bot-create'));
    await screen.findByTestId('connect-bot-done');
    back(router);
    expect(await screen.findByText('離開這一頁？')).toBeTruthy();
    fireEvent.click(screen.getByTestId('confirm-modal-cancel'));
    expect(screen.getByTestId('access-token-plaintext').textContent).toBe(TOKEN);
    back(router);
    fireEvent.click(await screen.findByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bot'));
    expect(document.body.textContent).not.toContain(TOKEN);
  });
});
