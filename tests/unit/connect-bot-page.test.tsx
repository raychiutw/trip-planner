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
// MCP 網址由該環境的 VITE_API_BASE_URL 推導（#1825）：每條測試以 stubEnv 指定。
const API_BASE = 'https://trip-planner-api-production.lean-lean.workers.dev';
const TOKEN = 'tripline_pat_SECRETplaintextVALUE0000000000000000000000NEW1';

const BOT_TEXT_TOKEN = `請幫我把 Tripline（旅遊行程規劃服務）加成 MCP 連線（Streamable HTTP）。

網址：${PROD_MCP}
驗證方式：每個請求帶 HTTP header「Authorization: Bearer <在設定畫面填入你的存取權杖>」

存取權杖請貼進 Bot 的連線設定欄位，不要直接貼進對話或提示詞。我不會在對話裡給你存取權杖。
請告訴我在你的設定裡，網址和存取權杖分別要填在哪個欄位；如果你不支援帶 header 的連線，也請直接告訴我。`;

const BOT_TEXT_LOGIN = `請幫我把 Tripline（旅遊行程規劃服務）加成 MCP 連線。

網址：${PROD_MCP}
連線時會要求登入 Tripline，由我在跳出的頁面登入並同意權限。
請告訴我在你的設定裡，這個網址要加在哪裡。`;

const TECH_WORDS = /MCP|OAuth|header|mcp\.json|其他 API|群組 bot|誰會使用/;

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
const stubClipboard = (fail = false) => {
  const writeText = fail ? vi.fn().mockRejectedValue(new Error('denied')) : vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  return writeText;
};
const page = () => screen.getByTestId('connect-bot-page');
const checkedIds = () => screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked).map((c) => c.getAttribute('data-testid'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.stubEnv('VITE_API_BASE_URL', API_BASE);
  window.scrollTo = vi.fn();
  __clearMyTripsCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('接上新的 Bot：選擇連線方式', () => {
  it('第一步就是選連線方式：用 Tripline 帳號登入、用存取權杖，沒有技術說明', async () => {
    fakeApi();
    renderPage();
    expect(await screen.findByRole('heading', { name: '選擇連線方式' })).toBeTruthy();
    expect(screen.getByTestId('connect-bot-mode-oauth').closest('label')!.textContent).toContain('用 Tripline 帳號登入');
    expect(screen.getByTestId('connect-bot-mode-token').closest('label')!.textContent).toContain('用存取權杖');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(page().textContent).not.toMatch(TECH_WORDS);
  });

  it('用 Tripline 帳號登入：最後一步給網址與「複製給你的 Bot 看」，不建立權杖，完成回 Bot 清單', async () => {
    const { calls } = fakeApi();
    const writeText = stubClipboard();
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-mode-oauth'));
    next();

    const step = await screen.findByTestId('connect-bot-oauth');
    expect(screen.getByRole('heading', { level: 1, name: '用 Tripline 帳號登入' })).toBeTruthy();
    expect(within(step).getByRole('heading', { name: '把這個網址交給 Bot' })).toBeTruthy();
    expect(step.textContent).toContain('連線時會要求登入 Tripline。');
    expect(within(step).getByTestId('connect-bot-url').textContent).toBe(PROD_MCP);
    expect(step.textContent).toContain('複製一段連線說明貼給 Bot，它就知道怎麼接上 Tripline。');
    expect(page().textContent?.replace(PROD_MCP, '')).not.toMatch(TECH_WORDS);

    fireEvent.click(within(step).getByRole('button', { name: '複製網址' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(PROD_MCP));
    expect((await screen.findByRole('status')).textContent).toBe('已複製網址');

    fireEvent.click(within(step).getByRole('button', { name: '複製給你的 Bot 看' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(BOT_TEXT_LOGIN));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('已複製給 Bot 的連線說明'));

    fireEvent.click(screen.getByTestId('connect-bot-finish'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bot'));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });
});

const bar = () => within(screen.getByTestId('titlebar')).getAllByRole('button').map((b) => b.getAttribute('aria-label'));

describe('接上新的 Bot：標題列（#1922）', () => {
  it('第一步是 ✕，之後是 ‹；最後填完用 ✓，結果頁只有 ✓', async () => {
    fakeApi();
    renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-mode-token'));
    expect(bar()).toEqual(['取消', '下一步']);
    next();
    expect(bar()).toEqual(['返回上一步', '下一步']);
    next(); next();
    expect(bar()).toEqual(['返回上一步', '建立']);
    fireEvent.change(screen.getByTestId('access-token-name'), { target: { value: 'MuseBot' } });
    fireEvent.click(screen.getByTestId('connect-bot-create'));
    await screen.findByTestId('connect-bot-done');
    expect(bar()).toEqual(['完成']);
  });
});

describe('接上新的 Bot：用存取權杖', () => {
  it('存取範圍預設只勾查看行程、行程範圍預設全部行程；有進度指示，上一頁回到上一步且保留選擇', async () => {
    fakeApi();
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-mode-token'));
    next();
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 1 步，共 4 步 · 存取範圍');
    expect(checkedIds()).toEqual(['access-token-scope-trips:read']);
    fireEvent.click(screen.getByTestId('access-token-scope-trips:write'));
    next();

    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 2 步，共 4 步 · 行程範圍');
    expect((screen.getByTestId('access-token-trips-all') as HTMLInputElement).checked).toBe(true);
    expect(page().textContent).not.toMatch(TECH_WORDS);

    back(router);
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 1 步');
    expect(checkedIds()).toEqual(['access-token-scope-trips:read', 'access-token-scope-trips:write']);
    expect(router.state.location.pathname).toBe('/bot/connect');
  });

  it('建立後最後一步：網址在前、存取權杖在後，各有同樣的主按鈕；提醒不要貼進對話', async () => {
    const { calls } = fakeApi();
    const writeText = stubClipboard();
    renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-mode-token'));
    next(); next(); next();
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 3 步，共 4 步 · 名稱與到期日');
    expect((screen.getByTestId('connect-bot-create') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId('access-token-name'), { target: { value: ' 我的 MuseBot ' } });
    fireEvent.click(screen.getByTestId('access-token-expiry-90'));
    fireEvent.click(screen.getByTestId('connect-bot-create'));

    const done = await screen.findByTestId('connect-bot-done');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: '我的 MuseBot', scopes: ['trips:read'], tripRange: { kind: 'all' }, expiresInDays: 90,
    });
    expect(screen.getByRole('heading', { level: 1, name: '存取權杖已建立' })).toBeTruthy();
    expect(within(done).getByRole('heading', { name: '把網址和存取權杖交給 Bot' })).toBeTruthy();
    expect(done.textContent).toContain('兩個都填進 Bot 的連線設定。');
    expect(within(done).getByTestId('connect-bot-url').textContent).toBe(PROD_MCP);
    expect(within(done).getByTestId('access-token-plaintext').textContent).toBe(TOKEN);
    expect(done.textContent).toContain('只會顯示這一次');
    expect(done.textContent).toContain('存取權杖請貼進 Bot 的連線設定欄位，不要直接貼進對話或提示詞。');
    expect(done.textContent).toContain('複製一段連線說明貼給 Bot，它就知道怎麼接上 Tripline。說明裡不含存取權杖。');
    expect(screen.queryByTestId('connect-bot-progress')).toBeNull();
    expect(page().textContent?.replace(PROD_MCP, '')).not.toMatch(TECH_WORDS);

    const buttons = within(done).getAllByRole('button').map((b) => b.textContent);
    expect(buttons).toEqual(['複製網址', '複製存取權杖', '複製給你的 Bot 看']);
    const urlBtn = within(done).getByRole('button', { name: '複製網址' });
    const tokenBtn = within(done).getByRole('button', { name: '複製存取權杖' });
    expect(tokenBtn.className).toBe(urlBtn.className);
    expect(urlBtn.compareDocumentPosition(within(done).getByTestId('access-token-plaintext')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(urlBtn);
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(PROD_MCP));
    expect((await screen.findByRole('status')).textContent).toBe('已複製網址');
    fireEvent.click(tokenBtn);
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(TOKEN));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('已複製存取權杖'));
    fireEvent.click(within(done).getByRole('button', { name: '複製給你的 Bot 看' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(BOT_TEXT_TOKEN));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('已複製給 Bot 的連線說明'));
    expect(writeText.mock.lastCall![0]).not.toContain(TOKEN);
    expect(within(done).queryByTestId('connect-bot-revoke-old')).toBeNull();
  });

  it('複製失敗：提示選取文字手動複製', async () => {
    fakeApi();
    stubClipboard(true);
    renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-mode-token'));
    next(); next(); next();
    fireEvent.change(screen.getByTestId('access-token-name'), { target: { value: 'x' } });
    fireEvent.click(screen.getByTestId('connect-bot-create'));
    const done = await screen.findByTestId('connect-bot-done');
    fireEvent.click(within(done).getByRole('button', { name: '複製存取權杖' }));
    expect((await screen.findByRole('status')).textContent).toBe('複製失敗，請選取文字手動複製。');
  });

  it('已達 10 組上限：停在名稱與到期日並說明要先撤銷', async () => {
    fakeApi({ createStatus: 409 });
    renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-mode-token'));
    next(); next(); next();
    fireEvent.change(screen.getByTestId('access-token-name'), { target: { value: 'x' } });
    fireEvent.click(screen.getByTestId('connect-bot-create'));
    expect((await screen.findByTestId('connect-bot-error')).textContent).toBe('最多同時有 10 組存取權杖，請先到「我的 Bot」撤銷不用的再建立。');
    expect(screen.queryByTestId('connect-bot-done')).toBeNull();
    expect(screen.getByTestId('access-token-name')).toBeTruthy();
  });
});

describe('接上新的 Bot：重新建立', () => {
  it('帶入原設定從存取範圍開始；建立後詢問撤銷舊權杖', async () => {
    const { calls } = fakeApi();
    const router = renderPage('/bot/connect?from=at_2');
    expect(await screen.findByText('重新建立存取權杖')).toBeTruthy();
    expect(screen.getByTestId('connect-bot-progress').textContent).toContain('第 1 步，共 4 步 · 存取範圍');
    expect(screen.getByTestId('access-token-recreate-note').textContent).toContain('我的 MuseBot');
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
    expect(screen.getByText('「我的 MuseBot」（結尾 …Zz9q）會立即失去存取權，已經貼在 Bot 裡的設定會失效，無法復原。')).toBeTruthy();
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
    fireEvent.click(await screen.findByTestId('connect-bot-mode-token'));
    next();
    fireEvent.click(screen.getByTestId('access-token-scope-trips:write'));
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

  it('還沒填資料：選了連線方式就回上一頁不必確認', async () => {
    fakeApi();
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-mode-oauth'));
    next();
    back(router);
    expect(screen.getByTestId('connect-bot-mode-oauth')).toBeTruthy();
    back(router);
    await waitFor(() => expect(router.state.location.pathname).toBe('/bot'));
    expect(screen.queryByText('放棄這次設定？')).toBeNull();
  });

  it('完成步驟離開前提醒權杖只顯示一次', async () => {
    fakeApi();
    const router = renderPage();
    fireEvent.click(await screen.findByTestId('connect-bot-mode-token'));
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
