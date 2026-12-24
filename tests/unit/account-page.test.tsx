/**
 * AccountPage unit test — Section 2 (terracotta-account-hub-page)
 *
 * 驗 mockup section 19 align：
 *   - hero (avatar + name + email + 3 stats)
 *   - 設定分組：偏好 / 安全性 / 隱私與帳號，登出自成一組
 *   - row Link to= /account/appearance / /account/notifications / /settings/* /
 *     登出 (button onClick → confirm modal)
 *   - logout confirm modal open + 確認 → logoutSession()（撤銷新 api 的 token，見 logout.ts）+ navigate /login
 *   - stats fetch /account/stats render values
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const apiFetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
const apiFetchRawMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
const logoutSessionMock = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../src/lib/logout', () => ({ logoutSession: logoutSessionMock }));
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init),
  apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRawMock(path, init),
}));

vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({
    user: { id: 'u1', email: 'ray@x.com', emailVerified: true, displayName: 'Ray', avatarUrl: null, createdAt: '' },
    reload: () => {},
  }),
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({
    user: { id: 'u1', email: 'ray@x.com', emailVerified: true, displayName: 'Ray', avatarUrl: null, createdAt: '' },
    reload: () => {},
  }),
}));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const navigateMock = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

import AccountPage from '../../src/pages/AccountPage';
import { ApiError } from '../../src/lib/errors';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/account']}>
      <AccountPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  apiFetchMock.mockReset();
  navigateMock.mockReset();
  // Default — empty stats so render 不 throw；個別 case overrides via mockResolvedValueOnce
  apiFetchMock.mockResolvedValue({ tripCount: 0, totalDays: 0, collaboratorCount: 0 });
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }) as typeof fetch;
});

describe('AccountPage', () => {
  it('render hero with avatar initial + displayName + email', async () => {
    apiFetchMock.mockResolvedValueOnce({ tripCount: 5, totalDays: 12, collaboratorCount: 3 });
    renderPage();
    expect(screen.getByTestId('account-page')).toBeTruthy();
    const hero = screen.getByTestId('account-hero');
    // avatar initial 'R'
    expect(hero.querySelector('.tp-account-hero-avatar')?.textContent).toBe('R');
    // name = displayName (Ray)
    expect(hero.querySelector('.tp-account-hero-name')?.textContent).toBe('Ray');
    expect(hero.textContent).toContain('ray@x.com');
  });

  it('hero stats fetch /account/stats + render value', async () => {
    apiFetchMock.mockReset();
    apiFetchMock.mockResolvedValue({ tripCount: 7, totalDays: 21, collaboratorCount: 4 });
    renderPage();
    await waitFor(() => {
      expect(apiFetchMock.mock.calls.some((c) => c[0] === '/account/stats')).toBe(true);
    });
    await waitFor(() => {
      expect(screen.getByTestId('account-hero').textContent).toContain('7');
      expect(screen.getByTestId('account-hero').textContent).toContain('21');
      expect(screen.getByTestId('account-hero').textContent).toContain('4');
    });
  });

  it('stats 非 ApiError（網路層）失敗 → 統計區警示列顯示「網路錯誤」文案與重試', async () => {
    apiFetchMock.mockReset();
    apiFetchMock.mockRejectedValue(new Error('boom'));
    renderPage();
    const alert = await within(screen.getByRole('group', { name: '帳號統計' })).findByRole('alert');
    expect(alert.textContent).toContain('網路錯誤，請稍後再試');
    expect(alert.textContent).toContain('重試');
  });

  it('stats ApiError 失敗 → 統計區警示列顯示「無法載入統計」', async () => {
    apiFetchMock.mockReset();
    apiFetchMock.mockRejectedValue(new ApiError('SYS_INTERNAL', 500));
    renderPage();
    const alert = await within(screen.getByRole('group', { name: '帳號統計' })).findByRole('alert');
    expect(alert.textContent).toContain('無法載入統計');
  });

  it('分組、名稱與順序和 App 相同', async () => {
    apiFetchMock.mockReset();
    apiFetchMock.mockImplementation(async (p) => (p === '/account' ? { hasPassword: true, tripsOwned: 1, collaboratorsAffected: 0 } : { tripCount: 0, totalDays: 0, collaboratorCount: 0 }));
    renderPage();
    await waitFor(() => expect(screen.getByTestId('account-row-change-password')).toBeTruthy());
    const groups = screen.getAllByTestId(/^account-group-/).map((group) => [
      within(group).queryByRole('heading')?.textContent ?? null,
      within(group).getAllByTestId(/^account-row-/).map((row) => row.textContent?.trim()),
    ]);
    expect(groups).toEqual([
      ['偏好', ['外觀 跟隨系統', '通知 尚未開放']],
      ['安全性', ['變更密碼', '登入裝置', '開發者應用']],
      ['隱私與帳號', ['隱私權政策', '刪除帳號永久刪除帳號與擁有的行程']],
      [null, ['登出']],
    ]);
  });

  it('外觀列寫目前的選擇', () => {
    localStorage.setItem('tp-color-mode', JSON.stringify({ v: 'dark', exp: Date.now() + 1e6 }));
    renderPage();
    expect(screen.getByTestId('account-row-appearance').textContent).toBe('外觀 深色');
    localStorage.removeItem('tp-color-mode');
  });

  it('帳號頁沒有「AI 與資料」設定，也不讀 AI 資料同意', async () => {
    apiFetchMock.mockReset();
    apiFetchMock.mockImplementation(async (p) => (p === '/account' ? { hasPassword: true, tripsOwned: 1, collaboratorsAffected: 0 } : { tripCount: 0, totalDays: 0, collaboratorCount: 0 }));
    const consent = {
      status: 'none', currentVersion: 'v1', acceptedVersion: null, acceptedAt: null, enforced: true,
      text: { version: 'v1', title: 't', intro: 'i', sections: [], withdrawal: [] },
    };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(consent), { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;
    renderPage();
    await waitFor(() => expect(screen.getByTestId('account-row-change-password')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole('region', { name: 'AI 與資料' })).toBeNull();
    expect(screen.queryByText(/AI 助理/)).toBeNull();
    const paths = [...fetchMock.mock.calls, ...apiFetchMock.mock.calls].map((c) => String((c as unknown[])[0]));
    expect(paths.some((p) => p.includes('ai-data-consent'))).toBe(false);
  });

  it('每個 settings row 有對應 testid', () => {
    renderPage();
    expect(screen.getByTestId('account-row-appearance')).toBeTruthy();
    expect(screen.getByTestId('account-row-notifications')).toBeTruthy();
    expect(screen.getByTestId('account-row-developer')).toBeTruthy();
    expect(screen.getByTestId('account-row-sessions')).toBeTruthy();
    expect(screen.getByTestId('account-row-logout')).toBeTruthy();
  });

  it('row Link href: appearance → /account/appearance, notifications → /account/notifications', () => {
    renderPage();
    expect(screen.getByTestId('account-row-appearance').getAttribute('href')).toBe('/account/appearance');
    expect(screen.getByTestId('account-row-notifications').getAttribute('href')).toBe('/account/notifications');
    // 1c15055 fix: row to=/developer/apps (was /settings/developer-apps which 404'd —
    // canonical route per src/lib/routes.ts:36 developerApps())
    expect(screen.getByTestId('account-row-developer').getAttribute('href')).toBe('/developer/apps');
    expect(screen.getByTestId('account-row-sessions').getAttribute('href')).toBe('/settings/sessions');
  });

  it('登出 row 是 button (有 onClick → 開 modal)，套 .is-danger', () => {
    renderPage();
    const logoutRow = screen.getByTestId('account-row-logout');
    expect(logoutRow.tagName).toBe('BUTTON');
    expect(logoutRow.className).toContain('is-danger');
  });

  it('click 登出 → confirm modal 開啟', () => {
    renderPage();
    expect(screen.queryByTestId('confirm-modal-confirm')).toBeNull();
    fireEvent.click(screen.getByTestId('account-row-logout'));
    expect(screen.getByTestId('confirm-modal-confirm')).toBeTruthy();
  });

  it('confirm logout → logoutSession() + navigate /login', async () => {
    renderPage();
    fireEvent.click(screen.getByTestId('account-row-logout'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(logoutSessionMock).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      // v2.33.47 round 7b: navigate 改 { replace: true } 不留 history entry
      expect(navigateMock).toHaveBeenCalledWith('/login', { replace: true });
    });
  });

  it('confirm modal 取消 button → modal 關閉，fetch 不被打', () => {
    renderPage();
    fireEvent.click(screen.getByTestId('account-row-logout'));
    expect(screen.getByTestId('confirm-modal-confirm')).toBeTruthy();
    fireEvent.click(screen.getByText('取消'));
    expect(screen.queryByTestId('confirm-modal-confirm')).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
