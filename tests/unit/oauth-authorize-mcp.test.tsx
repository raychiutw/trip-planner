/**
 * /oauth/authorize —— MCP OAuth client（client.kind = 'mcp_oauth'）的兩步驟同意頁（#1775，prototype #1766 變體 B）。
 * 步驟 1 勾存取範圍、步驟 2 選行程範圍＋摘要，同意時 approve 帶 { scopes, trip_range }。
 * 邊界同 oauth-authorize-page.test：auth client（getAuthorizeAuth）以 fake 取代，api 回應用契約形狀。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const fake = vi.hoisted(() => ({ apiFetch: vi.fn(), getAuthorizeAuth: vi.fn() }));
vi.mock('../../src/lib/auth', async (orig) => ({ ...(await orig<typeof import('../../src/lib/auth')>()), getAuthorizeAuth: fake.getAuthorizeAuth }));

import OauthAuthorizePage from '../../src/pages/OauthAuthorizePage';

const MCP_REQ = {
  client: { client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata', app_name: 'Claude', kind: 'mcp_oauth' },
  scopes: ['trips:read', 'trips:write', 'favorites:read'],
  redirect_host: 'claude.ai',
  localhost_redirect: false,
  mcp: { resource: 'https://api.example.test/mcp', requested_scopes: ['trips:write', 'favorites:read'], trip_range: { kind: 'all' } },
  needs_consent: true,
  expires_at: '2099-01-01T00:00:00.000Z',
  from_app: false,
  biometric_hint: null,
};
const TRIPS = [
  { tripId: 'okinawa-2026', name: '沖繩五日', role: 'owner', startDate: '2026-12-24', endDate: '2026-12-28' },
  { tripId: 'seoul-2027', name: '首爾週末', role: 'viewer', startDate: '2027-01-16', endDate: '2027-01-18' },
];
const CB = 'https://claude.ai/api/mcp/auth_callback?code=abc&state=st1';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let req: Record<string, unknown>;
let approveRes: () => Response;
let assign: ReturnType<typeof vi.fn>;

beforeEach(() => {
  req = MCP_REQ;
  approveRes = () => json({ redirect_to: CB });
  fake.apiFetch.mockReset().mockImplementation(async (input: string, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/api/oauth/userinfo')) return json({ email: 'ray@example.com' });
    if (url.endsWith('/api/my-trips')) return json(TRIPS);
    if (url.endsWith('/approve') && init?.method === 'POST') return approveRes();
    if (url.endsWith('/deny') && init?.method === 'POST') return json({ redirect_to: 'https://claude.ai/api/mcp/auth_callback?error=access_denied&state=st1' });
    if (url.includes('/api/oauth/authorize/requests/')) return json(req);
    return json({ error: { code: 'NOT_FOUND', message: 'x' } }, 404);
  });
  fake.getAuthorizeAuth.mockReset().mockReturnValue({
    login: vi.fn(), restoreSession: vi.fn(async () => true), logout: vi.fn(),
    apiFetch: fake.apiFetch, isAuthenticated: () => true, refresh: vi.fn(), getIdToken: () => null,
  });
  assign = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign } });
});
afterEach(cleanup);

const renderPage = () => render(
  <MemoryRouter initialEntries={['/oauth/authorize?request_id=req1']}>
    <OauthAuthorizePage />
  </MemoryRouter>,
);
const scopeBox = (name: string) => screen.getByRole('checkbox', { name: new RegExp(name) }) as HTMLInputElement;
const approveBody = () => {
  const call = fake.apiFetch.mock.calls.find(([u]) => String(u).endsWith('/approve'));
  return call ? JSON.parse(String((call[1] as RequestInit).body)) : undefined;
};

describe('步驟 1：存取範圍', () => {
  it('列出可勾選的範圍、預設全部勾選；查看行程不能取消；會改動資料的範圍有標示', async () => {
    renderPage();
    await screen.findByTestId('authz-mcp-step1');
    expect(scopeBox('查看行程').checked).toBe(true);
    expect(scopeBox('查看行程').disabled).toBe(true);
    expect(scopeBox('修改行程').checked).toBe(true);
    expect(scopeBox('查看收藏').checked).toBe(true);
    expect(screen.queryByRole('checkbox', { name: /刪除行程/ })).toBeNull();
    expect(within(screen.getByTestId('authz-scope-trips:write')).getByText('會改動資料')).toBeTruthy();
    expect(within(screen.getByTestId('authz-scope-favorites:read')).queryByText('會改動資料')).toBeNull();
  });

  it('列表是 api scopes 與 requested_scopes 的聯集，「查看行程」一定列出並標必要（client 沒申請、scopes 也漏給時）', async () => {
    req = { ...MCP_REQ, scopes: ['trips:write'], mcp: { ...MCP_REQ.mcp, requested_scopes: ['trips:write', 'favorites:read'] } };
    renderPage();
    await screen.findByTestId('authz-mcp-step1');
    expect(scopeBox('查看行程').checked).toBe(true);
    expect(scopeBox('查看行程').disabled).toBe(true);
    expect(within(screen.getByTestId('authz-scope-trips:read')).getByText('必要')).toBeTruthy();
    expect(scopeBox('修改行程').checked).toBe(true);
    // 只出現在 requested_scopes：列出，但不在 api 的預設勾選內 → 不預設勾
    expect(scopeBox('查看收藏').checked).toBe(false);
    const order = screen.getAllByRole('checkbox').map((el) => el.closest('label')?.getAttribute('data-testid'));
    expect(order).toEqual(['authz-scope-trips:read', 'authz-scope-trips:write', 'authz-scope-favorites:read']);
  });

  it('顯示回呼網址主機；不是 localhost 時沒有警示', async () => {
    renderPage();
    await screen.findByTestId('authz-mcp-step1');
    expect(screen.getByTestId('authz-redirect-host').textContent).toContain('claude.ai');
    expect(screen.queryByTestId('authz-localhost-warning')).toBeNull();
  });

  it('localhost 回呼 → 加警示', async () => {
    req = { ...MCP_REQ, redirect_host: 'localhost:6274', localhost_redirect: true };
    renderPage();
    expect((await screen.findByTestId('authz-localhost-warning')).textContent).toContain('localhost:6274');
  });

  it('拒絕 → POST deny 並導回 client', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '拒絕' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://claude.ai/api/mcp/auth_callback?error=access_denied&state=st1'));
    expect(fake.apiFetch.mock.calls.some(([u]) => String(u).endsWith('/approve'))).toBe(false);
  });
});

describe('步驟 2：行程範圍與摘要', () => {
  it('取消「修改行程」→ 摘要只列勾選的範圍，同意送出 { scopes, trip_range: all }', async () => {
    renderPage();
    await screen.findByTestId('authz-mcp-step1');
    fireEvent.click(scopeBox('修改行程'));
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    expect((await screen.findByTestId('authz-summary-scopes')).textContent).toBe('存取範圍：查看行程、查看收藏');
    expect(screen.getByTestId('authz-summary-trips').textContent).toBe('行程範圍：全部行程');
    fireEvent.click(screen.getByRole('button', { name: '同意' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(CB));
    expect(approveBody()).toEqual({ scopes: ['trips:read', 'favorites:read'], trip_range: { kind: 'all' } });
  });

  it('指定行程：列出行程與角色，至少勾一個才能同意，送出 selected tripIds', async () => {
    renderPage();
    await screen.findByTestId('authz-mcp-step1');
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    fireEvent.click(await screen.findByRole('radio', { name: /指定行程/ }));
    const okinawa = await screen.findByRole('checkbox', { name: /沖繩五日/ });
    expect(screen.getByTestId('authz-trip-seoul-2027').textContent).toContain('旅伴（唯讀）');
    expect(screen.getByTestId('authz-trip-okinawa-2026').textContent).toContain('擁有者');
    expect((screen.getByRole('button', { name: '同意' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(okinawa);
    expect(screen.getByTestId('authz-summary-trips').textContent).toBe('行程範圍：沖繩五日');
    fireEvent.click(screen.getByRole('button', { name: '同意' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(CB));
    expect(approveBody()).toEqual({ scopes: ['trips:read', 'trips:write', 'favorites:read'], trip_range: { kind: 'selected', tripIds: ['okinawa-2026'] } });
  });

  it('上一步 → 回步驟 1，保留勾選', async () => {
    renderPage();
    await screen.findByTestId('authz-mcp-step1');
    fireEvent.click(scopeBox('查看收藏'));
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    fireEvent.click(await screen.findByRole('button', { name: '上一步' }));
    expect(scopeBox('查看收藏').checked).toBe(false);
  });

  it('api 400 → 顯示 api 的訊息、留在同意頁，可修正後重送', async () => {
    approveRes = () => json({ error: { code: 'DATA_VALIDATION', message: '欄位不正確：trip_range.tripIds（必須是自己所屬的行程）' } }, 400);
    renderPage();
    await screen.findByTestId('authz-mcp-step1');
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    fireEvent.click(await screen.findByRole('button', { name: '同意' }));
    expect((await screen.findByTestId('authz-approve-error')).textContent).toContain('必須是自己所屬的行程');
    expect(assign).not.toHaveBeenCalled();
    approveRes = () => json({ redirect_to: CB });
    fireEvent.click(screen.getByRole('button', { name: '同意' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(CB));
  });
});

describe('授權請求失效（api 410 OAUTH_REQUEST_GONE，trip-planner-api#121）', () => {
  it('同意 → 離開同意頁顯示錯誤，不導向、不再 GET 授權請求', async () => {
    approveRes = () => json({ error: { code: 'OAUTH_REQUEST_GONE', message: '授權請求不存在、已過期或已使用' } }, 410);
    renderPage();
    await screen.findByTestId('authz-mcp-step1');
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    const gets = () => fake.apiFetch.mock.calls.filter(([u, init]) => String(u).endsWith('/requests/req1') && !(init as RequestInit | undefined)?.method).length;
    const before = gets();
    fireEvent.click(await screen.findByRole('button', { name: '同意' }));
    await screen.findByTestId('authz-error');
    expect(screen.queryByTestId('authz-approve-error')).toBeNull();
    expect(screen.queryByRole('button', { name: '同意' })).toBeNull();
    expect(gets()).toBe(before);
    expect(assign).not.toHaveBeenCalled();
  });
});

describe('預先註冊 client 不受影響', () => {
  it('沒有 mcp 欄位 → 原本的「繼續」畫面，approve 不帶 body', async () => {
    req = { client: { client_id: 'tripline-mobile', app_name: 'Tripline', kind: 'registered' }, scopes: ['openid', 'offline_access'], redirect_host: 'trip-planner-dby.pages.dev', localhost_redirect: false, needs_consent: true, expires_at: '2099-01-01T00:00:00.000Z', from_app: false, biometric_hint: null };
    approveRes = () => json({ redirect_to: 'https://trip-planner-dby.pages.dev/mobile/oauth/callback?code=abc' });
    renderPage();
    fireEvent.click(await screen.findByTestId('authz-continue'));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(screen.queryByTestId('authz-mcp-step1')).toBeNull();
    expect(fake.apiFetch).toHaveBeenCalledWith('/api/oauth/authorize/requests/req1/approve', { method: 'POST' });
  });
});
