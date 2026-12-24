/** #1927：編輯與停用 OAuth 應用。 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { createMemoryRouter, Route, RouterProvider, Routes, useLocation } from 'react-router-dom';

const auth = { user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} };
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => auth }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => auth }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

import DeveloperAppsPage from '../../src/pages/DeveloperAppsPage';
import DeveloperAppEditPage from '../../src/pages/DeveloperAppEditPage';
import { SheetRouteProvider, useSheetRoute } from '../../src/contexts/SheetRouteContext';
import { resetToasts } from '../../src/components/shared/Toast';

const LEFTOVER = 'should-never-render';
let app: Record<string, unknown>;
const onWrite = vi.fn<(method: string, body: Record<string, unknown> | null) => Response | Promise<Response>>();
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const invalid = (message: string) => reply({ error: { code: 'DATA_VALIDATION', message } }, 400);

beforeEach(() => {
  app = {
    client_id: 'tp_abc', client_type: 'confidential', app_name: 'Trip Buddy', app_description: '說明', homepage_url: 'https://example.com',
    redirect_uris: ['https://example.com/cb', 'https://example.com/cb2'], allowed_scopes: ['openid', 'profile'], status: 'active',
    created_at: '2026-04-20T00:00:00Z', updated_at: '2026-04-20T00:00:00Z', client_secret: LEFTOVER,
  };
  onWrite.mockReset();
  onWrite.mockImplementation((method, body) => {
    app = method === 'DELETE' ? { ...app, status: 'suspended' } : { ...app, ...body };
    return reply(app);
  });
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    if (init?.method === 'PATCH' || init?.method === 'DELETE') return onWrite(init.method, init.body ? JSON.parse(String(init.body)) : null);
    return String(input) === '/api/dev/apps' ? reply({ apps: [app] }) : reply(app);
  }));
});
afterEach(() => { cleanup(); resetToasts(); vi.unstubAllGlobals(); });

function Pages() {
  const location = useLocation();
  const route = useSheetRoute();
  return (
    <>
      <Routes location={route?.background ?? location}><Route path="/developer/apps" element={<DeveloperAppsPage />} /></Routes>
      {route?.sheet && <Routes location={route.sheet}><Route path="/developer/apps/:clientId/edit" element={<DeveloperAppEditPage />} /></Routes>}
    </>
  );
}
function open(path = '/developer/apps/tp_abc/edit') {
  const router = createMemoryRouter([{ path: '*', element: <SheetRouteProvider><Pages /></SheetRouteProvider> }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return () => router.state.location.pathname;
}
const field = (name: string) => screen.findByRole('textbox', { name }) as Promise<HTMLInputElement>;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const save = () => screen.getByRole('button', { name: '儲存' });
const patches = () => onWrite.mock.calls.filter(([m]) => m === 'PATCH').map(([, body]) => body);

describe('編輯應用', () => {
  it('從清單打開，看到現有內容；沒有改動時不能儲存；不顯示 client secret', async () => {
    const at = open('/developer/apps');
    fireEvent.click(await screen.findByRole('button', { name: '編輯 Trip Buddy' }));
    expect(await field('應用程式名稱')).toHaveValue('Trip Buddy');
    expect(at()).toBe('/developer/apps/tp_abc/edit');
    expect(await field('描述')).toHaveValue('說明');
    expect(await field('首頁 URL')).toHaveValue('https://example.com');
    expect(await field('重新導向 URI')).toHaveValue('https://example.com/cb\nhttps://example.com/cb2');
    expect(screen.getByRole('checkbox', { name: 'openid' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'email' })).not.toBeChecked();
    expect(screen.getByRole('dialog')).toHaveTextContent('應用程式類型建立後無法變更。');
    expect(save()).toBeDisabled();
    expect(document.body.innerHTML).not.toContain(LEFTOVER);
  });

  it('只送出改過的欄位，回到更新後的清單', async () => {
    const at = open();
    type(await field('應用程式名稱'), '  新名稱 ');
    type(await field('描述'), ' ');
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe('/developer/apps'));
    expect(patches()).toEqual([{ app_name: '新名稱', app_description: null }]);
    expect(await screen.findByRole('heading', { name: '新名稱' })).toBeInTheDocument();
    expect(screen.getByText('已儲存 新名稱')).toBeInTheDocument();
  });

  it('網址、重新導向 URI 與權限也能改；清單外的權限會保留', async () => {
    app.allowed_scopes = ['openid', 'profile', 'trips:read'];
    open();
    type(await field('首頁 URL'), 'https://new.example.com');
    type(await field('重新導向 URI'), '\nhttps://a.example.com \n\nhttps://b.example.com');
    fireEvent.click(screen.getByRole('checkbox', { name: 'email' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'profile' }));
    fireEvent.click(save());
    await waitFor(() => expect(patches()).toEqual([{
      homepage_url: 'https://new.example.com',
      redirect_uris: ['https://a.example.com', 'https://b.example.com'],
      allowed_scopes: ['openid', 'email', 'trips:read'],
    }]));
  });

  it('名稱、URI、權限沒填：錯誤標在各自的欄位，不送出', async () => {
    open();
    const name = await field('應用程式名稱');
    const uris = await field('重新導向 URI');
    type(name, 'a');
    type(uris, ' ');
    fireEvent.click(screen.getByRole('checkbox', { name: 'openid' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'profile' }));
    fireEvent.click(save());
    expect(name).toHaveAccessibleDescription('名稱需 2-80 字');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveFocus();
    expect(uris).toHaveAccessibleDescription(expect.stringContaining('至少需要一個 Redirect URI'));
    expect(screen.getByRole('group', { name: '申請的權限' })).toHaveAccessibleDescription('至少需要一個 scope');
    expect(patches()).toEqual([]);
    type(name, 'ab');
    expect(name).not.toHaveAttribute('aria-invalid');
  });

  it.each([
    ['redirect_uris[1] 必須使用 https', '重新導向 URI', '第 3 行不正確：必須使用 https'],
    ['homepage_url 必須是 https 網址', '首頁 URL', '首頁 URL 必須是 https 網址'],
    ['app_name 長度需 2-80 字', '應用程式名稱', '應用程式名稱 長度需 2-80 字'],
  ])('api 退回「%s」時標在該欄，輸入保留', async (message, label, shown) => {
    onWrite.mockResolvedValueOnce(invalid(message));
    const at = open();
    const typed = 'https://a.example.com\n\nhttp://b.example.com';
    type(await field('重新導向 URI'), typed);
    fireEvent.click(save());
    const target = await field(label);
    await waitFor(() => expect(target).toHaveAccessibleDescription(expect.stringContaining(shown)));
    expect(target).toHaveFocus();
    expect(await field('重新導向 URI')).toHaveValue(typed);
    expect(at()).toBe('/developer/apps/tp_abc/edit');
  });

  it('儲存失敗：說明並保留輸入，可以再送一次', async () => {
    onWrite.mockResolvedValueOnce(reply({}, 500));
    const at = open();
    type(await field('應用程式名稱'), '新名稱');
    fireEvent.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('儲存應用程式失敗，請稍後再試');
    expect(await field('應用程式名稱')).toHaveValue('新名稱');
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe('/developer/apps'));
  });

  it('改過再關閉會先問是否捨棄；沒改過直接關閉', async () => {
    const at = open();
    type(await field('應用程式名稱'), '新名稱');
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(at()).toBe('/developer/apps/tp_abc/edit');
    fireEvent.click(screen.getByRole('button', { name: '捨棄變更' }));
    await waitFor(() => expect(at()).toBe('/developer/apps'));
    expect(onWrite).not.toHaveBeenCalled();
  });

  it('載入失敗可以重試；找不到應用時說明', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => (String(input) === '/api/dev/apps' ? reply({ apps: [] }) : reply({}, 500)));
    open();
    const error = await screen.findByTestId('dev-app-edit-load-error');
    expect(error).toHaveTextContent('無法載入應用程式');
    vi.mocked(fetch).mockImplementation(async (input) => (String(input) === '/api/dev/apps' ? reply({ apps: [] }) : reply({ error: { code: 'APP_NOT_FOUND' } }, 404)));
    fireEvent.click(within(error).getByRole('button', { name: '重試' }));
    expect(await screen.findByText('找不到這個應用程式')).toBeInTheDocument();
    expect(within(screen.getByTestId('dev-app-edit-load-error')).queryByRole('button')).toBeNull();
  });
});

describe('停用應用', () => {
  const ask = async () => {
    fireEvent.click(await screen.findByRole('button', { name: '停用應用程式' }));
    return screen.findByRole('alertdialog', { name: '停用 Trip Buddy？' });
  };

  it('先確認並說明影響；停用後清單狀態更新', async () => {
    const at = open();
    const dialog = await ask();
    expect(dialog).toHaveTextContent('使用這個應用的人會無法再登入');
    expect(onWrite).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '停用' }));
    await waitFor(() => expect(at()).toBe('/developer/apps'));
    expect(onWrite.mock.calls).toEqual([['DELETE', null]]);
    expect(await within(screen.getByTestId('dev-apps-row-tp_abc')).findByText('已停用')).toBeInTheDocument();
    expect(screen.getByText('已停用 Trip Buddy')).toBeInTheDocument();
  });

  it('取消不停用；失敗時留在畫面並保留輸入', async () => {
    onWrite.mockResolvedValueOnce(reply({}, 500));
    const at = open();
    type(await field('描述'), '新說明');
    fireEvent.click(within(await ask()).getByRole('button', { name: '取消' }));
    expect(onWrite).not.toHaveBeenCalled();
    fireEvent.click(within(await ask()).getByRole('button', { name: '停用' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('停用應用程式失敗，請稍後再試');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(await field('描述')).toHaveValue('新說明');
    expect(at()).toBe('/developer/apps/tp_abc/edit');
  });

  it('已停用的應用不再顯示停用', async () => {
    app.status = 'suspended';
    open();
    await field('應用程式名稱');
    await act(async () => {});
    expect(screen.getByRole('dialog')).toHaveTextContent('已停用');
    expect(screen.queryByRole('button', { name: '停用應用程式' })).toBeNull();
  });
});
