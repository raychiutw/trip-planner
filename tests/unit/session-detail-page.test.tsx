/** #1928：裝置詳情，以及登出其他裝置前輸入密碼。 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const auth = { user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' }, reload: () => {} };
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => auth }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => auth }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

import SessionsPage from '../../src/pages/SessionsPage';
import SessionDetailPage from '../../src/pages/SessionDetailPage';
import { resetToasts } from '../../src/components/shared/Toast';

const session = (sid: string, extra: Record<string, unknown> = {}) => ({
  sid, client_id: 'web', ua_summary: `裝置 ${sid}`, ip_hash_prefix: null,
  created_at: '2026-04-20T01:00:00Z', last_seen_at: '2026-04-25T09:00:00Z', is_current: false, ...extra,
});
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const fail = (code: string, status: number, headers?: Record<string, string>) => reply({ error: { code, message: code } }, status, headers);

let sessions: ReturnType<typeof session>[];
let hasPassword: boolean;
const onDelete = vi.fn<(path: string, body: string) => Response | Promise<Response>>();
const deletes = () => onDelete.mock.calls;

beforeEach(() => {
  sessions = [session('me', { is_current: true }), session('phone'), session('tablet')];
  hasPassword = true;
  onDelete.mockReset();
  onDelete.mockImplementation((path) => {
    const sid = path.split('/')[4];
    sessions = sessions.filter((s) => s.is_current || (sid !== undefined && s.sid !== decodeURIComponent(sid)));
    return reply({ ok: true });
  });
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = String(input);
    if (init?.method === 'DELETE') return onDelete(path, String(init.body ?? ''));
    if (path === '/api/account/sessions') return reply({ current_sid: 'me', sessions });
    if (path === '/api/account') return reply({ hasPassword, tripsOwned: 0, collaboratorsAffected: 0 });
    return reply({}, 404);
  }));
});
afterEach(() => { cleanup(); resetToasts(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function Path() { return <output data-testid="path">{useLocation().pathname}</output>; }
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/settings/sessions" element={<SessionsPage />} />
        <Route path="/settings/sessions/:sid" element={<SessionDetailPage />} />
      </Routes>
      <Path />
    </MemoryRouter>,
  );
}
const at = () => screen.getByTestId('path').textContent;
async function askRevoke(sid = 'phone') {
  open(`/settings/sessions/${sid}`);
  fireEvent.click(await screen.findByRole('button', { name: '登出此裝置' }));
  await waitFor(() => expect(screen.getByTestId('confirm-modal-cancel')).toHaveFocus());
  return screen.findByLabelText('目前密碼') as Promise<HTMLInputElement>;
}
const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } });
const confirm = () => screen.getByTestId('confirm-modal-confirm') as HTMLButtonElement;

describe('裝置詳情', () => {
  it('從清單點一台裝置進入，看到名稱與時間，可以返回清單', async () => {
    open('/settings/sessions');
    fireEvent.click(await screen.findByRole('link', { name: /裝置 phone/ }));
    expect(at()).toBe('/settings/sessions/phone');
    const card = await screen.findByTestId('session-detail-card');
    expect(card).toHaveTextContent('裝置 phone');
    expect(card).toHaveTextContent('最近活動');
    expect(card).toHaveTextContent('首次登入');
    expect(card).not.toHaveTextContent('安全識別碼');
    expect(card).not.toHaveTextContent('目前裝置');
    fireEvent.click(screen.getByRole('button', { name: '返回登入裝置' }));
    expect(at()).toBe('/settings/sessions');
  });

  it('日期時間用 24 小時制（#1922）', async () => {
    const at15 = new Date(2026, 3, 20, 15, 5).toISOString();
    sessions = [session('pm', { created_at: at15, last_seen_at: new Date(2026, 3, 25, 0, 7).toISOString() })];
    open('/settings/sessions/pm');
    const card = await screen.findByTestId('session-detail-card');
    expect(card).toHaveTextContent('2026/4/20 15:05');
    expect(card).toHaveTextContent('2026/4/25 00:07');
    expect(card).not.toHaveTextContent(/上午|下午/);
  });

  it('目前這台：有標示，沒有登出這台裝置的動作', async () => {
    open('/settings/sessions/me');
    expect(await screen.findByTestId('session-detail-card')).toHaveTextContent('目前裝置');
    expect(screen.queryByRole('button', { name: '登出此裝置' })).toBeNull();
  });

  it('沒有的資料不顯示：api 只有一個時間時只寫最近活動', async () => {
    sessions = [session('old', { ua_summary: null, last_seen_at: '2026-04-20T01:00:00Z' }), session('bare', { created_at: '', last_seen_at: '' })];
    open('/settings/sessions/old');
    const card = await screen.findByTestId('session-detail-card');
    expect(card).toHaveTextContent('未知裝置');
    expect(card).toHaveTextContent('最近活動');
    expect(card).not.toHaveTextContent('首次登入');
    cleanup();
    open('/settings/sessions/bare');
    expect(await screen.findByTestId('session-detail-card')).not.toHaveTextContent(/最近活動|首次登入/);
  });

  it('裝置已被登出：說明原因並可回到清單', async () => {
    open('/settings/sessions/gone');
    expect(await screen.findByTestId('session-detail-gone')).toHaveTextContent('這台裝置已經登出');
    fireEvent.click(screen.getByRole('button', { name: '回到登入裝置' }));
    expect(at()).toBe('/settings/sessions');
  });

  it('讀不到清單時可以重試，不會誤說已登出', async () => {
    const load = vi.mocked(fetch);
    load.mockImplementationOnce(async () => reply({}, 500));
    open('/settings/sessions/phone');
    const error = await screen.findByRole('alert');
    expect(screen.queryByTestId('session-detail-gone')).toBeNull();
    fireEvent.click(within(error).getByRole('button', { name: '重試' }));
    expect(await screen.findByTestId('session-detail-card')).toBeInTheDocument();
  });
});

describe('登出單一裝置要輸入密碼', () => {
  it('沒填密碼不能送出；填了才送出，完成後回到更新過的清單', async () => {
    const input = await askRevoke();
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
    expect(confirm()).toBeDisabled();
    fireEvent.submit(input.form!);
    expect(deletes()).toEqual([]);
    type(input, 'pw-示意');
    fireEvent.click(confirm());
    await waitFor(() => expect(at()).toBe('/settings/sessions'));
    expect(deletes()).toEqual([['/api/account/sessions/phone', JSON.stringify({ password: 'pw-示意' })]]);
    expect(await screen.findByTestId('sessions-row-tablet')).toBeInTheDocument();
    expect(screen.queryByTestId('sessions-row-phone')).toBeNull();
    expect(screen.getByText('已登出該裝置')).toBeInTheDocument();
  });

  it('網址的特殊字元會編碼', async () => {
    sessions.push(session('a/b?c=1'));
    type(await askRevoke(encodeURIComponent('a/b?c=1')), 'pw');
    fireEvent.click(confirm());
    await waitFor(() => expect(deletes()[0]?.[0]).toBe('/api/account/sessions/a%2Fb%3Fc%3D1'));
  });

  it('密碼不正確：只送一次，視窗留著，錯誤標在欄位；改字後錯誤消失', async () => {
    onDelete.mockResolvedValueOnce(fail('SESSION_REVOKE_PASSWORD_INVALID', 403));
    const input = await askRevoke();
    type(input, 'wrong');
    fireEvent.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent('密碼不正確');
    expect(input).toHaveAccessibleDescription('密碼不正確');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveFocus();
    expect(deletes()).toHaveLength(1);
    expect(at()).toBe('/settings/sessions/phone');
    type(input, 'right');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('嘗試太多次：寫出要等多久，不自動重送', async () => {
    onDelete.mockResolvedValueOnce(fail('SESSION_REVOKE_RATE_LIMITED', 429, { 'Retry-After': '120' }));
    const input = await askRevoke();
    type(input, 'pw');
    fireEvent.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent('嘗試次數過多，請在 2 分鐘後再試');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(deletes()).toHaveLength(1);
  });

  it('連線失敗：視窗留著，說明裝置可能仍登入', async () => {
    onDelete.mockRejectedValueOnce(new TypeError('net'));
    type(await askRevoke(), 'pw');
    fireEvent.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent('登出此裝置失敗，該裝置可能仍保持登入。');
    expect(confirm()).toBeEnabled();
  });

  it('離線：不送出請求', async () => {
    const input = await askRevoke();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    type(input, 'pw');
    fireEvent.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent('目前離線，連線後才能登出裝置。');
    expect(deletes()).toEqual([]);
  });

  it('送出中不會重複送出，也不能關閉', async () => {
    let finish!: (r: Response) => void;
    onDelete.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const input = await askRevoke();
    type(input, 'pw');
    fireEvent.click(confirm());
    fireEvent.submit(input.form!);
    fireEvent.click(screen.getByTestId('confirm-modal-backdrop'));
    expect(screen.getByTestId('confirm-modal')).toBeInTheDocument();
    expect(deletes()).toHaveLength(1);
    finish(reply({ ok: true }));
    await waitFor(() => expect(at()).toBe('/settings/sessions'));
  });

  it('取消不登出；重新打開時密碼是空的，也沒有留在網址或儲存空間', async () => {
    type(await askRevoke(), 'secret-示意');
    fireEvent.click(screen.getByTestId('confirm-modal-cancel'));
    expect(screen.queryByTestId('confirm-modal')).toBeNull();
    expect(deletes()).toEqual([]);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage }) + window.location.href).not.toContain('secret-示意');
    fireEvent.click(screen.getByRole('button', { name: '登出此裝置' }));
    expect(await screen.findByLabelText('目前密碼')).toHaveValue('');
  });

  it('送出前已被別處登出：改成說明畫面', async () => {
    onDelete.mockResolvedValueOnce(fail('SESSION_NOT_FOUND', 404));
    type(await askRevoke(), 'pw');
    fireEvent.click(confirm());
    expect(await screen.findByTestId('session-detail-gone')).toBeInTheDocument();
    expect(screen.queryByTestId('confirm-modal')).toBeNull();
  });
});

describe('帳號沒有密碼', () => {
  it('不送出請求，說明要先設定密碼並給入口', async () => {
    hasPassword = false;
    open('/settings/sessions/phone');
    fireEvent.click(await screen.findByRole('button', { name: '登出此裝置' }));
    expect(await screen.findByText('此帳號沒有設定密碼，要先設定密碼才能登出其他裝置。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '設定密碼' })).toHaveAttribute('href', '/login/forgot');
    expect(screen.queryByLabelText('目前密碼')).toBeNull();
    expect(confirm()).toBeDisabled();
    expect(deletes()).toEqual([]);
  });

  it('api 回覆沒有密碼時同樣改成說明', async () => {
    onDelete.mockResolvedValueOnce(fail('SESSION_REVOKE_NO_PASSWORD', 403));
    type(await askRevoke(), 'pw');
    fireEvent.click(confirm());
    expect(await screen.findByRole('link', { name: '設定密碼' })).toBeInTheDocument();
  });

  it('無法確認帳號有沒有密碼時可以重試', async () => {
    const real = vi.mocked(fetch).getMockImplementation()!;
    let broken = true;
    vi.mocked(fetch).mockImplementation(async (input, init) => (String(input) === '/api/account' && broken ? reply({}, 500) : real(input, init)));
    open('/settings/sessions/phone');
    fireEvent.click(await screen.findByRole('button', { name: '登出此裝置' }));
    const error = await screen.findByRole('alert');
    expect(confirm()).toBeDisabled();
    broken = false;
    fireEvent.click(within(error).getByRole('button', { name: '重試' }));
    expect(await screen.findByLabelText('目前密碼')).toBeInTheDocument();
  });
});

describe('登出其他所有裝置要輸入密碼', () => {
  it('標題與按鈕用同一個說法；密碼正確後只留目前這台', async () => {
    open('/settings/sessions');
    fireEvent.click(await screen.findByRole('button', { name: '登出其他所有裝置' }));
    const dialog = within(screen.getByRole('alertdialog', { name: '登出其他所有裝置？' }));
    const input = await dialog.findByLabelText('目前密碼') as HTMLInputElement;
    expect(confirm()).toBeDisabled();
    type(input, 'pw');
    fireEvent.click(dialog.getByRole('button', { name: '登出其他所有裝置' }));
    await waitFor(() => expect(screen.queryByTestId('sessions-row-phone')).toBeNull());
    expect(deletes()).toEqual([['/api/account/sessions', JSON.stringify({ password: 'pw' })]]);
    expect(screen.getByTestId('sessions-row-me')).toBeInTheDocument();
    expect(screen.queryByTestId('confirm-modal')).toBeNull();
    expect(screen.getByText('已登出其他所有裝置')).toBeInTheDocument();
  });

  it('失敗時每一台都還在，可以再送一次', async () => {
    onDelete.mockResolvedValueOnce(fail('SESSION_REVOKE_PASSWORD_INVALID', 403));
    open('/settings/sessions');
    fireEvent.click(await screen.findByTestId('sessions-revoke-all'));
    type(await screen.findByLabelText('目前密碼') as HTMLInputElement, 'wrong');
    fireEvent.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent('密碼不正確');
    for (const sid of ['me', 'phone', 'tablet']) expect(screen.getByTestId(`sessions-row-${sid}`)).toBeInTheDocument();
    type(screen.getByLabelText('目前密碼') as HTMLInputElement, 'right');
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.queryByTestId('sessions-row-phone')).toBeNull());
  });
});
