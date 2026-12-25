import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const USER = { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: null, avatarUrl: null, createdAt: '' };
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user: USER, reload: () => {} }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: USER, reload: () => {} }) }));

import MyBotDetailPage from '../../src/pages/MyBotDetailPage';
import BotPage from '../../src/pages/BotPage';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const NOW = new Date('2026-12-11T04:00:00Z').getTime();
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

const FAMILY = {
  id: 'at_1', name: '家族群組 MuseBot', tokenHint: 'aB3x', scopes: ['trips:read'], tripRange: { kind: 'selected', tripIds: ['okinawa', 'kyoto'] },
  createdAt: iso(NOW - 2 * DAY), expiresAt: iso(NOW + 28 * DAY), lastUsedAt: iso(NOW - 2 * 60 * 60 * 1000),
};
const MINE = {
  id: 'at_2', name: '我的 MuseBot', tokenHint: 'Zz9q', scopes: ['trips:read', 'trips:write', 'favorites:read'], tripRange: { kind: 'all' },
  createdAt: iso(NOW - 23 * DAY), expiresAt: iso(NOW + 5 * DAY), lastUsedAt: null,
};
const CLAUDE_ID = 'https://claude.ai/oauth/mcp-client-metadata';
const CLAUDE = {
  client_id: CLAUDE_ID, app_name: 'Claude', app_description: null, app_logo_url: null, homepage_url: null,
  status: 'active', scopes: ['trips:read', 'trips:write'], granted_at: Date.UTC(2026, 11, 2), kind: 'mcp_oauth', trip_range: { kind: 'all' },
};
const TRIPS = [
  { tripId: 'okinawa', name: '沖繩五日', startDate: '2026-12-24', endDate: '2026-12-28', role: 'owner' },
  { tripId: 'kyoto', name: '京都賞楓', startDate: '2026-11-20', endDate: '2026-11-24', role: 'member' },
];

interface Call { method: string; path: string }
function fakeApi(opts: { revokeStatus?: number; revokeBody?: unknown; tokens?: Array<Record<string, unknown>>; apps?: Array<Record<string, unknown>> } = {}) {
  let tokens: Array<Record<string, unknown>> = opts.tokens ?? [FAMILY, MINE];
  let apps: Array<Record<string, unknown>> = opts.apps ?? [CLAUDE];
  const calls: Call[] = [];
  const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', vi.fn((url: unknown, init?: RequestInit) => {
    const path = new URL(String(url), 'http://x').pathname;
    const method = init?.method ?? 'GET';
    calls.push({ method, path });
    if (path.endsWith('/my-trips')) return json(TRIPS);
    if (path.endsWith('/account/access-tokens')) return json({ accessTokens: tokens });
    if (path.endsWith('/account/connected-apps')) return json({ apps });
    if (method === 'DELETE' && opts.revokeStatus) return json({ error: { code: 'X', message: 'x' } }, opts.revokeStatus);
    if (method === 'DELETE' && opts.revokeBody) return json(opts.revokeBody);
    let m = /\/account\/access-tokens\/([^/]+)$/.exec(path);
    if (m && method === 'DELETE') { tokens = tokens.filter((t) => t.id !== m![1]); return json({ ok: true, revokedId: m[1] }); }
    m = /\/account\/connected-apps\/([^/]+)$/.exec(path);
    if (m && method === 'DELETE') { const id = decodeURIComponent(m[1]!); apps = apps.filter((a) => a.client_id !== id); return json({ ok: true, revoked_client_id: id }); }
    return json({ error: { code: 'NOT_FOUND', message: path } }, 404);
  }));
  return { calls };
}

function renderDetail(path: string) {
  return render(
    <MemoryRouter initialEntries={['/bot', path]} initialIndex={1}>
      <Routes>
        <Route path="/bot" element={<BotPage />} />
        <Route path="/bot/:kind/:id" element={<MyBotDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  __clearMyTripsCache();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('我的 Bot 詳情頁：存取權杖', () => {
  it('顯示類型、完整權限與行程清單、最後使用與到期日；有「撤銷」與「重新建立」', async () => {
    fakeApi();
    renderDetail('/bot/token/at_1');
    expect(await screen.findByRole('heading', { level: 1, name: '家族群組 MuseBot' })).toBeTruthy();
    const page = screen.getByTestId('my-bot-detail');
    expect(page.textContent).toContain('存取權杖');
    expect(within(screen.getByTestId('my-bot-scopes')).getByText('查看行程')).toBeTruthy();
    expect(screen.getByTestId('my-bot-scopes').textContent).toContain('讀取行程、停留點與筆記');
    const trips = screen.getByTestId('my-bot-trips');
    expect(await within(trips).findByText('沖繩五日')).toBeTruthy();
    expect(within(trips).getByText('京都賞楓')).toBeTruthy();
    expect(page.textContent).toContain('2 小時前');
    expect(page.textContent).toContain('2027/01/08');
    expect(page.textContent).toContain('…aB3x');
    expect(page.textContent).not.toContain('即將到期');
    expect(screen.getByRole('link', { name: '重新建立' }).getAttribute('href')).toBe('/bot/connect?from=at_1');
    expect(screen.getByRole('button', { name: '撤銷' })).toBeTruthy();
    expect(within(screen.getByTestId('my-bot-facts')).getByText('到期日')).toBeTruthy();
    expect(screen.getByRole('button', { name: '撤銷' }).className).toContain('is-danger');
    expect(screen.getByRole('link', { name: '重新建立' }).closest('.tp-form-group')).not.toBe(screen.getByRole('button', { name: '撤銷' }).closest('.tp-form-group'));
  });

  it('全部行程寫明包含之後新建的行程；到期前 7 天標「即將到期」並提示重新建立', async () => {
    fakeApi();
    renderDetail('/bot/token/at_2');
    await screen.findByRole('heading', { level: 1, name: '我的 MuseBot' });
    expect(screen.getByTestId('my-bot-trips').textContent).toContain('全部行程');
    expect(screen.getByTestId('my-bot-detail').textContent).toContain('即將到期');
    expect(screen.getByTestId('my-bot-expiring').textContent).toContain('重新建立');
    for (const label of ['查看行程', '修改行程', '查看收藏']) {
      expect(within(screen.getByTestId('my-bot-scopes')).getByText(label)).toBeTruthy();
    }
  });

  it('撤銷先確認，確認後回清單且那一列消失', async () => {
    const { calls } = fakeApi();
    renderDetail('/bot/token/at_1');
    fireEvent.click(await screen.findByRole('button', { name: '撤銷' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('撤銷「家族群組 MuseBot」？');
    expect(dialog.textContent).toContain('「家族群組 MuseBot」會立即失去存取權，貼在 Bot 設定裡的這組存取權杖會失效，無法復原。');
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(await screen.findByTestId('my-bots')).toBeTruthy();
    await screen.findByRole('link', { name: /我的 MuseBot/ });
    expect(screen.queryByRole('link', { name: /家族群組 MuseBot/ })).toBeNull();
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual(['/api/account/access-tokens/at_1']);
  });

  it('取消不撤銷；撤銷失敗留在詳情頁並提示', async () => {
    const { calls } = fakeApi({ revokeStatus: 500 });
    renderDetail('/bot/token/at_1');
    fireEvent.click(await screen.findByRole('button', { name: '撤銷' }));
    fireEvent.click(screen.getByTestId('confirm-modal-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '撤銷' }));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(await screen.findByText('撤銷失敗，請重試。')).toBeTruthy();
    expect(screen.getByTestId('my-bot-detail')).toBeTruthy();
  });
});

describe('我的 Bot 詳情頁：伺服器沒確認', () => {
  it('回應成功但撤銷的不是這一個：不當作已撤銷，留在詳情頁並提示', async () => {
    fakeApi({ revokeBody: { ok: true, revokedId: 'someone_else' } });
    renderDetail('/bot/token/at_1');
    fireEvent.click(await screen.findByRole('button', { name: '撤銷' }));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(await screen.findByText('撤銷失敗，請重試。')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: '家族群組 MuseBot' })).toBeTruthy();
  });

  it('指定行程查不到名稱（已退出或刪除）時顯示行程 id', async () => {
    fakeApi({ tokens: [{ ...FAMILY, tripRange: { kind: 'selected', tripIds: ['okinawa', 'gone-trip'] } }] });
    renderDetail('/bot/token/at_1');
    const trips = await screen.findByTestId('my-bot-trips');
    expect(await within(trips).findByText('沖繩五日')).toBeTruthy();
    expect(within(trips).getByText('gone-trip')).toBeTruthy();
  });
});

describe('我的 Bot 詳情頁：登入授權', () => {
  it('只有「撤銷」，顯示授權時間；撤銷後回清單且那一列消失', async () => {
    const { calls } = fakeApi();
    renderDetail(`/bot/oauth/${encodeURIComponent(CLAUDE_ID)}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Claude' })).toBeTruthy();
    const page = screen.getByTestId('my-bot-detail');
    expect(page.textContent).toContain('帳號登入');
    expect(page.textContent).toContain('2026年12月2日');
    expect(screen.queryByRole('link', { name: '重新建立' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '撤銷' }));
    expect((await screen.findByRole('alertdialog')).textContent).toContain('「Claude」會立即失去存取權，登入授權會被撤銷，要再用得在 Bot 那邊重新登入同意，無法復原。');
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await screen.findByRole('link', { name: /家族群組 MuseBot/ });
    expect(screen.queryByRole('link', { name: /Claude/ })).toBeNull();
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([`/api/account/connected-apps/${encodeURIComponent(CLAUDE_ID)}`]);
  });

  it('預先註冊的應用沒有行程範圍時顯示全部行程', async () => {
    fakeApi({ apps: [{ ...CLAUDE, client_id: 'calendar-exporter', app_name: 'Calendar Exporter', kind: 'oauth', app_description: '匯出到行事曆', trip_range: undefined }] });
    renderDetail('/bot/oauth/calendar-exporter');
    expect(await screen.findByRole('heading', { level: 1, name: 'Calendar Exporter' })).toBeTruthy();
    expect(screen.getByTestId('my-bot-trips').textContent).toContain('全部行程');
    expect(screen.getByTestId('my-bot-detail').textContent).toContain('匯出到行事曆');
  });
});

describe('我的 Bot 詳情頁：找不到', () => {
  it('已撤銷或不存在的 Bot 顯示找不到並可回清單', async () => {
    fakeApi();
    renderDetail('/bot/token/at_gone');
    expect((await screen.findByTestId('my-bot-not-found')).textContent).toContain('找不到這個 Bot');
    fireEvent.click(screen.getByRole('link', { name: '回到我的 Bot' }));
    expect(await screen.findByTestId('my-bots')).toBeTruthy();
  });
});
