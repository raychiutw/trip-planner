/**
 * 全站路由表（src/entries/appRoutes.tsx）的行為：轉址、每個網址畫哪一頁、找不到頁面、
 * 帳號視窗與表單視窗、分頁標題、掛在路由之上的常駐元件。
 * 頁面換成只顯示檔名的替身，其餘（路由表、視窗、provider）都是真的。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { useEffect, type ComponentType } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, Outlet, RouterProvider, useLocation, useNavigate, type RouteObject } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../../src/components/shared/ErrorBoundary';
import { useAccountSheet } from '../../src/contexts/AccountSheetContext';
import { lsSet } from '../../src/lib/localStorage';

const pages = readdirSync('src/pages').filter((f) => f.endsWith('.tsx')).map((f) => f.replace('.tsx', ''));
const mounts = new Map<string, number>();

let broken: string | null = null;

function stub(name: string): ComponentType {
  return function PageStub() {
    if (broken === name) throw new Error(`${name} 壞掉`);
    useEffect(() => { mounts.set(name, (mounts.get(name) ?? 0) + 1); }, []);
    return <div data-testid={name} id="contact">{name.endsWith('Layout') && <Outlet />}</div>;
  };
}

/** 行程一覽另外帶一顆「開帳號視窗」，真的走 AccountSheetContext。 */
function TripsListStub() {
  const { openSheet } = useAccountSheet();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => { mounts.set('TripsListPage', (mounts.get('TripsListPage') ?? 0) + 1); }, []);
  return (
    <div data-testid="TripsListPage">
      <Link to="/privacy#contact">隱私權</Link>
      <button onClick={() => { openSheet(location); navigate('/account'); }}>開帳號</button>
    </div>
  );
}

let appRoutes: RouteObject[];
beforeAll(async () => {
  for (const name of pages) {
    vi.doMock(`../../src/pages/${name}.tsx`, () => ({ default: name === 'TripsListPage' ? TripsListStub : stub(name) }));
  }
  ({ appRoutes } = await import('../../src/entries/appRoutes'));
});

const TRIPS = [{ tripId: 't1', name: 'okinawa', title: '沖繩之旅' }, { tripId: 't2', name: '京都' }];
let wide = false;

beforeEach(() => {
  mounts.clear();
  broken = null;
  wide = false;
  document.title = '';
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return wide && query.includes('min-width'); },
    media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
  }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.includes('/my-trips')) return Response.json(TRIPS);
    if (url.includes('/userinfo')) return Response.json({ id: 'u1', sub: 'u1', email: 'u@example.com', name: 'U' });
    return Response.json({});
  }));
});
afterEach(() => { vi.unstubAllGlobals(); document.body.className = ''; localStorage.clear(); });

type Router = ReturnType<typeof createMemoryRouter>;
/** 放進 act 才不會吃到 React 每次換下載入畫面的 300ms 節流。 */
async function open(...entries: string[]): Promise<Router> {
  const router = createMemoryRouter(appRoutes, { initialEntries: entries });
  await act(async () => { render(<RouterProvider router={router} />); });
  return router;
}
const go = (router: Router, to: string | number) => act(async () => { await router.navigate(to as string); });
const urlOf = (router: Router) => {
  const { pathname, search, hash } = router.state.location;
  return pathname + search + hash;
};

describe('舊網址轉址', () => {
  it.each([
    ['/admin', '/trips'],
    ['/admin/', '/trips'],
    ['/manage', '/bot'],
    ['/manage/', '/bot'],
    ['/chat', '/bot'],
    ['/chat/', '/bot'],
    ['/account/access-tokens', '/bot'],
    ['/account/access-tokens/guide', '/bot'],
    ['/account/access-tokens/new', '/bot/connect'],
    ['/account/connected-apps', '/bot'],
    ['/settings/connected-apps', '/bot'],
    ['/account/notifications', '/account'],
    ['/settings/notifications', '/account'],
    ['/trip/t1', '/trips?selected=t1'],
    ['/trip/t1?focus=entry-1#day2', '/trips?focus=entry-1&selected=t1#day2'],
    ['/trip/t1/stop/42', '/trips?selected=t1&focus=42'],
    ['/trip/t1/add-entry?day=2', '/trip/t1/add-stop?day=2'],
    ['/trip/t1/add-custom-stop?day=2', '/trip/t1/add-stop?day=2&tab=custom'],
    ['/trip/t1/stop/0/change-poi?day=2', '/trip/t1/add-stop?day=2'],
  ])('%s → %s，取代原本那一筆瀏覽紀錄', async (from, to) => {
    const router = await open('/privacy', from);
    await waitFor(() => expect(urlOf(router)).toBe(to));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(mounts.get('TripLayout'), '只做轉址的網址不可先掛 TripLayout（會多抓一次行程）').toBeUndefined();
    await go(router, -1);
    expect(urlOf(router)).toBe('/privacy');
  });
});

describe('找不到頁面', () => {
  it.each([
    ['/nope', '/trips'],
    ['/trip/t1/nope', '/trips'],
    ['/old-trip?trip=t1&focus=entry-1#day2', '/trips?focus=entry-1&selected=t1#day2'],
    ['/old-trip?trip=../x', '/trips'],
    ['/mobile/oauth/callback', '/trips'],
  ])('%s → %s', async (from, to) => {
    const router = await open(from);
    await waitFor(() => expect(urlOf(router)).toBe(to));
    expect(await screen.findByTestId('TripsListPage')).toBeInTheDocument();
  });
});

describe('網址對應的頁面', () => {
  it.each([
    ['/', 'LandingPage'],
    ['/trips', 'TripsListPage'],
    ['/bot', 'BotPage'],
    ['/bot/token/at-1', 'MyBotDetailPage'],
    ['/bot/connect', 'ConnectBotPage'],
    ['/map', 'GlobalMapPage'],
    ['/expense', 'ExpensePage'],
    ['/explore', 'ExplorePage'],
    ['/favorites', 'PoiFavoritesPage'],
    ['/favorites/12/add-to-trip', 'AddPoiFavoriteToTripPage'],
    ['/add-to-trip', 'AddPoiFavoriteToTripPage'],
    ['/privacy', 'PrivacyPage'],
    ['/login', 'LoginPage'],
    ['/signup', 'SignupPage'],
    ['/signup/check-email', 'EmailVerifyPendingPage'],
    ['/login/forgot', 'ForgotPasswordPage'],
    ['/auth/password/reset', 'ResetPasswordPage'],
    ['/auth/verify-email', 'VerifyEmailPage'],
    ['/s/tok', 'TripSharePage'],
    ['/developer/apps', 'DeveloperAppsPage'],
    ['/developer/apps/new', 'DeveloperAppNewPage'],
    ['/settings/sessions', 'SessionsPage'],
    ['/settings/sessions/s1', 'SessionDetailPage'],
    ['/settings/appearance', 'AppearanceSettingsPage'],
    ['/account', 'AccountPage'],
    ['/account/appearance', 'AppearanceSettingsPage'],
    ['/account/sessions', 'SessionsPage'],
    ['/account/sessions/s1', 'SessionDetailPage'],
    ['/account/password', 'ChangePasswordPage'],
    ['/oauth/consent', 'ConsentPage'],
    ['/oauth/authorize', 'OauthAuthorizePage'],
    ['/invite', 'InvitePage'],
    ['/trip/t1/expense', 'ExpensePage'],
    ['/trip/t1/map', 'MapPage'],
    ['/trip/t1/stop/42/map', 'MapPage'],
    ['/trip/t1/print', 'TripPrintPage'],
    ['/trip/t1/notes', 'TripNotesPage'],
    ['/trip/t1/notes/flights', 'TripNotesPage'],
    ['/trip/t1/collab', 'CollabPage'],
    ['/trip/t1/health', 'TripHealthCheckPage'],
    ['/trip/t1/history', 'TripHistoryPage'],
    ['/trip/t1/share', 'ShareLinksPage'],
  ])('%s → %s', async (path, page) => {
    const router = await open(path);
    expect(await screen.findByTestId(page)).toBeInTheDocument();
    expect(urlOf(router)).toBe(path);
  });
});

describe('疊在前一頁上的表單視窗', () => {
  it.each([
    ['/trips/new', 'NewTripPage'],
    ['/trip/t1/edit', 'EditTripPage'],
    ['/trip/t1/add-stop', 'AddStopPage'],
    ['/trip/t1/stop/42/edit', 'EditEntryPage'],
    ['/trip/t1/stop/42/places', 'EditEntryPage'],
    ['/trip/t1/stop/42/place-info', 'EditEntryPage'],
    ['/trip/t1/stop/42/change-poi', 'EditEntryPage'],
    ['/trip/t1/stop/42/move', 'EntryActionPage'],
    ['/trip/t1/stop/42/copy', 'EntryActionPage'],
    ['/trip/t1/expense/conflicts', 'ExpenseConflictsPage'],
    ['/developer/apps/c1/edit', 'DeveloperAppEditPage'],
  ])('%s 開 %s，底下那一頁不重新掛載', async (path, page) => {
    const router = await open('/trips');
    await screen.findByTestId('TripsListPage');
    await go(router, path);
    expect(await screen.findByTestId(page)).toBeInTheDocument();
    expect(screen.getByTestId('TripsListPage')).toBeInTheDocument();
    await go(router, -1);
    expect(screen.queryByTestId(page)).toBeNull();
    expect(mounts.get('TripsListPage')).toBe(1);
  });
});

describe('帳號視窗', () => {
  async function openSheet() {
    const router = await open('/trips');
    await act(async () => { screen.getByText('開帳號').click(); });
    return { router, sheet: await screen.findByRole('dialog', { name: '帳號' }) };
  }

  it.each([
    ['/account', 'AccountPage'],
    ['/account/appearance', 'AppearanceSettingsPage'],
    ['/account/sessions', 'SessionsPage'],
    ['/account/sessions/s1', 'SessionDetailPage'],
    ['/account/password', 'ChangePasswordPage'],
    ['/account/notifications', 'AccountPage'],
  ])('%s 在視窗內畫 %s，背景頁不重新掛載', async (path, page) => {
    const { router, sheet } = await openSheet();
    await go(router, path);
    expect(await within(sheet).findByTestId(page)).toBeInTheDocument();
    expect(screen.getByTestId('TripsListPage')).toBeInTheDocument();
    expect(mounts.get('TripsListPage')).toBe(1);
  });

  it.each([
    ['/account/access-tokens/new', '/bot/connect', 'ConnectBotPage'],
    ['/account/access-tokens/guide', '/bot', 'BotPage'],
    ['/account/connected-apps', '/bot', 'BotPage'],
  ])('視窗內開舊網址 %s → 關掉視窗並到 %s', async (path, to, page) => {
    const { router } = await openSheet();
    await go(router, path);
    expect(await screen.findByTestId(page)).toBeInTheDocument();
    expect(urlOf(router)).toBe(to);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '帳號' })).toBeNull());
  });

  it('上一頁離開帳號後視窗關閉，直接開 /account 不再是視窗', async () => {
    const { router } = await openSheet();
    await go(router, -1);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '帳號' })).toBeNull());
    await go(router, '/account');
    expect(await screen.findByTestId('AccountPage')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '帳號' })).toBeNull();
  });
});

describe('分頁標題', () => {
  it.each([
    ['/trips', '行程 — Tripline'],
    ['/trip/t1', '行程 · 沖繩之旅 — Tripline'],
    ['/trips?selected=t2', '行程 · 京都 — Tripline'],
    ['/trip/t1/map?day=all', '地圖 · 沖繩之旅 — Tripline'],
    ['/trip/t2/notes', '筆記 · 京都 — Tripline'],
    ['/nope', '行程 — Tripline'],
    ['/', 'Tripline'],
  ])('%s → %s', async (path, title) => {
    await open(path);
    await waitFor(() => expect(document.title).toBe(title));
  });

  it('站內切換後跟著更新，離開行程就不留行程名', async () => {
    const router = await open('/trip/t1');
    await waitFor(() => expect(document.title).toBe('行程 · 沖繩之旅 — Tripline'));
    await go(router, '/favorites');
    expect(document.title).toBe('收藏 — Tripline');
    await go(router, '/trips');
    expect(document.title).toBe('行程 — Tripline');
  });
});

describe('掛在路由之上的常駐元件', () => {
  it('沒有自己處理深淺色的頁面也套用深色', async () => {
    lsSet('color-mode', 'dark');
    await open('/bot');
    await screen.findByTestId('BotPage');
    expect(document.body).toHaveClass('dark');
  });

  it('桌機在行程與右欄操作頁之間切換，行程內容只掛載一次', async () => {
    wide = true;
    const router = await open('/trips?selected=t1');
    await screen.findByTestId('TripPage');
    await go(router, '/trip/t1/share');
    await screen.findByTestId('ShareLinksPage');
    expect(within(screen.getByTestId('TripStackLayout')).getByTestId('ShareLinksPage')).toBeInTheDocument();
    await go(router, '/trip/t1/history');
    await screen.findByTestId('TripHistoryPage');
    await go(router, '/trips?selected=t1');
    expect(mounts.get('TripPage')).toBe(1);
  });
});

describe('React Router 的預設行為', () => {
  it('頁面渲染出錯：由 React Router 的預設錯誤畫面接住，傳不到外層 ErrorBoundary（現況）', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    broken = 'BotPage';
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/bot'] });
    await act(async () => { render(<ErrorBoundary><RouterProvider router={router} /></ErrorBoundary>); });
    expect(screen.getByText('Unexpected Application Error!')).toBeInTheDocument();
    expect(screen.getByText('BotPage 壞掉')).toBeInTheDocument();
  });

  it('點連結換頁：帶著 # 也不由路由捲動，捲動位置交給各頁處理', async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    const intoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = intoView;
    try {
      const router = await open('/trips');
      await act(async () => { screen.getByRole('link', { name: '隱私權' }).click(); });
      expect(await screen.findByTestId('PrivacyPage')).toBeInTheDocument();
      expect(urlOf(router)).toBe('/privacy#contact');
      await go(router, -1);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(intoView).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});

describe('首次載入的大小', () => {
  it('每一頁都延遲載入，沒有靜態匯入', () => {
    const source = readFileSync('src/entries/appRoutes.tsx', 'utf8');
    expect(source).not.toMatch(/^import [^;]*\/pages\//m);
    const lazyPages = [...source.matchAll(/lazyWithRetry\(\(\) => import\('\.\.\/pages\/(\w+)'\)\)/g)].map((m) => m[1]!);
    // TripPage 由 TripPageHost 自己延遲載入
    expect(lazyPages.sort()).toEqual(pages.filter((name) => name !== 'TripPage').sort());
  });
});
