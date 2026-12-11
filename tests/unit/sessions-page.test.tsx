/**
 * SessionsPage unit test — V2-P6 multi-device session management UI
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { readAuthHint, writeAuthHint } from '../../src/lib/authHint';

// Bypass V2 auth gate — page is rendered as if user is logged in
vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({
    user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' },
    reload: () => {},
  }),
}));
// Mock useCurrentUser too — DesktopSidebarConnected (now wrapping the page in
// AppShell) reads from it, and would otherwise consume the stubbed fetch
// Response body before the page-level fetch could read it.
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({
    user: { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' },
    reload: () => {},
  }),
}));

import SessionsPage from '../../src/pages/SessionsPage';

const NOW = new Date('2026-04-25T12:00:00Z').getTime();

const SAMPLE_SESSIONS = [
  {
    sid: 'sess_current',
    ua_summary: 'Chrome on macOS',
    ip_hash_prefix: 'a1b2c3',
    created_at: new Date(NOW - 2 * 60 * 60 * 1000).toISOString(), // 2h ago
    last_seen_at: new Date(NOW - 30 * 1000).toISOString(), // 30s ago → "剛才"
    is_current: true,
  },
  {
    sid: 'sess_phone',
    ua_summary: 'Safari on iOS',
    ip_hash_prefix: 'd4e5f6',
    created_at: new Date(NOW - 24 * 60 * 60 * 1000).toISOString(), // 1 day ago
    last_seen_at: new Date(NOW - 3 * 60 * 60 * 1000).toISOString(), // 3h ago
    is_current: false,
  },
  {
    sid: 'sess_old',
    ua_summary: null,
    ip_hash_prefix: null,
    created_at: new Date(NOW - 7 * 24 * 60 * 60 * 1000).toISOString(),
    last_seen_at: new Date(NOW - 5 * 24 * 60 * 60 * 1000).toISOString(),
    is_current: false,
  },
];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-04-25T12:00:00Z'));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

describe('SessionsPage', () => {
  it('shows loading initially', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})));
    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    expect(screen.getByTestId('sessions-loading')).toBeTruthy();
  });

  it('renders empty state when no sessions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: [] }), { status: 200 }),
    ));
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-empty')).toBeTruthy());
    expect(screen.getByText(/目前沒有登入裝置紀錄/)).toBeTruthy();
  });

  it('renders sessions list with current pill', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }),
    ));
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-row-sess_current')).toBeTruthy());
    expect(screen.getByTestId('sessions-row-sess_phone')).toBeTruthy();
    expect(screen.getByTestId('sessions-row-sess_old')).toBeTruthy();
    expect(screen.getByText('Chrome on macOS')).toBeTruthy();
    expect(screen.getByText('Safari on iOS')).toBeTruthy();
    // ua_summary === null → "未知裝置"
    expect(screen.getByText('未知裝置')).toBeTruthy();
    // current pill
    expect(screen.getByText('目前')).toBeTruthy();
  });

  it('keeps relative activity prominent with a local calendar date beside each session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }),
    ));
    vi.useRealTimers();
    vi.spyOn(Date, 'now').mockReturnValue(NOW);

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    const current = await screen.findByTestId('sessions-row-sess_current');
    expect(within(current).getByText('剛才')).toBeTruthy();
    expect(within(current).getAllByText(/2026/)).toHaveLength(2);
    expect(within(screen.getByTestId('sessions-row-sess_phone')).getByText('3 小時前')).toBeTruthy();
  });

  it('current session has no revoke button; non-current does', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }),
    ));
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-row-sess_current')).toBeTruthy());
    expect(screen.queryByTestId('sessions-revoke-sess_current')).toBeNull();
    expect(screen.queryByTestId('sessions-revoke-sess_phone')).toBeTruthy();
    expect(screen.queryByTestId('sessions-revoke-sess_old')).toBeTruthy();
  });

  it('shows 「登出其他全部裝置」 button only when other sessions exist', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }),
    ));
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-revoke-all')).toBeTruthy());
  });

  it('指向已連結的應用程式頁的連結用頁面標題文案', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }),
    ));
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    const link = await screen.findByRole('link', { name: '已連結的應用程式' });
    expect(link.getAttribute('href')).toBe('/settings/connected-apps');
  });

  it('hides 「登出其他全部裝置」 when only current session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: [SAMPLE_SESSIONS[0]!] }), { status: 200 }),
    ));
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-row-sess_current')).toBeTruthy());
    expect(screen.queryByTestId('sessions-revoke-all')).toBeNull();
  });

  it('Revoke single session → DELETE + remove from list', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-revoke-sess_phone')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-revoke-sess_phone'));

    await waitFor(() => expect(screen.queryByTestId('sessions-row-sess_phone')).toBeNull());
    // current + sess_old still there
    expect(screen.queryByTestId('sessions-row-sess_current')).toBeTruthy();
    expect(screen.queryByTestId('sessions-row-sess_old')).toBeTruthy();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const deleteCall = fetchMock.mock.calls[1]!;
    expect(deleteCall[0]).toBe('/api/account/sessions/sess_phone');
    expect((deleteCall[1] as RequestInit).method).toBe('DELETE');
  });

  it('「登出其他全部裝置」 confirmed via ConfirmModal → DELETE + filter to current only', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, revoked_count: 2 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-revoke-all')).toBeTruthy());
    // Click 觸發 → 開 ConfirmModal（不直接 DELETE）
    fireEvent.click(screen.getByTestId('sessions-revoke-all'));
    await waitFor(() => expect(screen.queryByTestId('confirm-modal')).toBeTruthy());
    // Click ConfirmModal 內的「登出全部」 → 真的 DELETE
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));

    await waitFor(() => expect(screen.queryByTestId('sessions-row-sess_phone')).toBeNull());
    expect(screen.queryByTestId('sessions-row-sess_old')).toBeNull();
    // current remains
    expect(screen.queryByTestId('sessions-row-sess_current')).toBeTruthy();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const deleteCall = fetchMock.mock.calls[1]!;
    expect(deleteCall[0]).toBe('/api/account/sessions');
    expect((deleteCall[1] as RequestInit).method).toBe('DELETE');
  });

  it('「登出其他全部裝置」 ConfirmModal cancel → no DELETE call', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-revoke-all')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-revoke-all'));
    await waitFor(() => expect(screen.queryByTestId('confirm-modal')).toBeTruthy());
    fireEvent.click(screen.getByTestId('confirm-modal-cancel'));

    // No additional fetch beyond initial GET
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // All rows still present
    expect(screen.queryByTestId('sessions-row-sess_phone')).toBeTruthy();
    expect(screen.queryByTestId('sessions-row-sess_old')).toBeTruthy();
  });

  it('the other-devices confirmation starts on the safe action and Escape returns focus', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    const trigger = await screen.findByTestId('sessions-revoke-all');
    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('confirm-modal-cancel')));
    fireEvent.keyDown(screen.getByTestId('confirm-modal'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('confirm-modal')).toBeNull());
    expect(document.activeElement).toBe(trigger);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('GET fail → existing list frame contains a page error with retry and back', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('net')));
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    const error = await screen.findByTestId('sessions-load-error');
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.closest('.tp-list')).toBeTruthy();
    expect(screen.getByText('裝置')).toBeTruthy();
    expect(screen.getByText('上次活動')).toBeTruthy();
    expect(within(error).getByRole('button', { name: '重新載入裝置' })).toBeTruthy();
    expect(within(error).getByRole('button', { name: '返回帳號' })).toBeTruthy();
    expect(screen.queryByTestId('sessions-revoke-all')).toBeNull();
  });

  it('GET non-200 → page error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 500 })));
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await screen.findByTestId('sessions-load-error');
  });

  it('failed GET can retry in place and return to the confirmed device list', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('failed', { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    const error = await screen.findByTestId('sessions-load-error');
    const retry = within(error).getByRole('button', { name: '重新載入裝置' });
    retry.focus();
    fireEvent.click(retry);
    await screen.findByTestId('sessions-row-sess_current');
    expect(screen.queryByTestId('sessions-load-error')).toBeNull();
    expect(screen.getByTestId('sessions-row-sess_phone')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('Revoke fail → keeps row + shows error', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockResolvedValueOnce(new Response('forbidden', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-revoke-sess_phone')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-revoke-sess_phone'));

    await waitFor(() => expect(screen.queryByTestId('sessions-error')).toBeTruthy());
    // Row still there because DELETE failed
    expect(screen.queryByTestId('sessions-row-sess_phone')).toBeTruthy();
  });

  it('retrying a failed single-device revoke clears the stale error after confirmed success', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockResolvedValueOnce(new Response('forbidden', { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('sessions-revoke-sess_phone')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-revoke-sess_phone'));
    await waitFor(() => expect(screen.getByTestId('sessions-error')).toBeTruthy());
    expect(screen.getByTestId('sessions-row-sess_phone')).toBeTruthy();

    fireEvent.click(screen.getByTestId('sessions-revoke-sess_phone'));
    await waitFor(() => expect(screen.queryByTestId('sessions-row-sess_phone')).toBeNull());
    expect(screen.queryByTestId('sessions-error')).toBeNull();
    expect(screen.getByTestId('sessions-row-sess_current')).toBeTruthy();
  });

  it('failed revoke of other devices retains every row and can be confirmed again', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockResolvedValueOnce(new Response('server error', { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, revoked: 2 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('sessions-revoke-all')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-revoke-all'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(screen.getByTestId('sessions-error')).toBeTruthy());
    expect(screen.getByTestId('sessions-row-sess_phone')).toBeTruthy();
    expect(screen.getByTestId('sessions-row-sess_old')).toBeTruthy();

    fireEvent.click(screen.getByTestId('sessions-revoke-all'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(screen.queryByTestId('sessions-row-sess_phone')).toBeNull());
    expect(screen.queryByTestId('sessions-row-sess_old')).toBeNull();
    expect(screen.getByTestId('sessions-row-sess_current')).toBeTruthy();
    expect(screen.queryByTestId('sessions-error')).toBeNull();
  });

  it('current-device logout rejects an HTTP failure without changing login state', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockResolvedValueOnce(new Response('server error', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();
    writeAuthHint(true);

    render(<MemoryRouter initialEntries={['/settings/sessions']}><SessionsPage /><LocationProbe /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('sessions-logout')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-logout'));
    await waitFor(() => expect(screen.getByTestId('sessions-error')).toBeTruthy());
    expect(screen.getByTestId('current-path').textContent).toBe('/settings/sessions');
    expect(readAuthHint()).toBe(true);
  });

  it('a lost logout response still returns to login when the server says the session was revoked', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockRejectedValueOnce(new Error('response lost'))
      .mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();
    writeAuthHint(true);

    render(<MemoryRouter initialEntries={['/settings/sessions']}><SessionsPage /><LocationProbe /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('sessions-row-sess_current')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-logout'));

    await waitFor(() => expect(screen.getByTestId('current-path').textContent).toBe('/login'));
    expect(readAuthHint()).toBe(false);
    expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/oauth/userinfo');
  });

  it('current-device logout failure keeps the session page and allows retry', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'u1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();
    writeAuthHint(true);

    render(<MemoryRouter initialEntries={['/settings/sessions']}><SessionsPage /><LocationProbe /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('sessions-row-sess_current')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-logout'));

    await waitFor(() => expect(screen.getByTestId('sessions-error')).toBeTruthy());
    expect(screen.getByTestId('current-path').textContent).toBe('/settings/sessions');
    expect(readAuthHint()).toBe(true);

    fireEvent.click(screen.getByTestId('sessions-logout'));
    await waitFor(() => expect(screen.getByTestId('current-path').textContent).toBe('/login'));
    expect(readAuthHint()).toBe(false);
  });

  it('#1587 24：登出此帳號失敗（確定仍登入）→ 說明仍保持登入，橫幅「重試」重跑同一個登出，進行中停用', async () => {
    let releaseRetry!: () => void;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockResolvedValueOnce(new Response('server error', { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'u1' }), { status: 200 }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { releaseRetry = () => resolve(new Response(null, { status: 200 })); }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();
    writeAuthHint(true);

    render(<MemoryRouter initialEntries={['/settings/sessions']}><SessionsPage /><LocationProbe /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('sessions-row-sess_current')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-logout'));
    const banner = await screen.findByTestId('sessions-error');
    expect(banner.textContent).toContain('仍保持登入');
    const retry = within(banner).getByRole('button', { name: '重試' });
    fireEvent.click(retry);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(fetchMock.mock.calls[3]?.[0]).toBe('/api/oauth/logout');
    // 進行中：橫幅收起、登出鈕停用，再點不會重複送出
    expect((screen.getByTestId('sessions-logout') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('sessions-logout'));
    expect(fetchMock).toHaveBeenCalledTimes(4);
    releaseRetry();
    await waitFor(() => expect(screen.getByTestId('current-path').textContent).toBe('/login'));
  });

  it('#1587 24：登出結果無法確認 → 說明無法確認是否仍登入，並提供重試', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: SAMPLE_SESSIONS }), { status: 200 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter initialEntries={['/settings/sessions']}><SessionsPage /><LocationProbe /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('sessions-row-sess_current')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-logout'));
    const banner = await screen.findByTestId('sessions-error');
    expect(banner.textContent).toMatch(/無法確認/);
    expect(banner.textContent).toMatch(/是否仍(?:保持)?登入/);
    expect(within(banner).getByRole('button', { name: '重試' })).toBeTruthy();
  });

  it('encodes sid in DELETE URL (path injection defence)', async () => {
    const trickySession = {
      ...SAMPLE_SESSIONS[1]!,
      sid: 'sess/x?y=1',
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        sessions: [SAMPLE_SESSIONS[0]!, trickySession],
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useRealTimers();

    render(<MemoryRouter><SessionsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByTestId('sessions-revoke-sess/x?y=1')).toBeTruthy());
    fireEvent.click(screen.getByTestId('sessions-revoke-sess/x?y=1'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const url = fetchMock.mock.calls[1]![0] as string;
    expect(url).toBe('/api/account/sessions/sess%2Fx%3Fy%3D1');
  });
});
