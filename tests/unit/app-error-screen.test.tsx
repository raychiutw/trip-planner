/**
 * 頁面出錯時的畫面與 Sentry 回報。路由表、視窗、provider、AppRouter 的接線都是真的，
 * 只有頁面換成替身，Sentry 換成計數。
 */
import { readdirSync } from 'node:fs';
import { StrictMode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, useLocation, useNavigate, type RouteObject } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import ReloadToContinue from '../../src/components/shared/ReloadToContinue';
import { useAccountSheet } from '../../src/contexts/AccountSheetContext';
import { setReloadNotice } from '../../src/lib/lazyWithRetry';
import { watchUnsavedWork } from '../../src/lib/unsavedWork';

const captureException = vi.hoisted(() => vi.fn());
vi.mock('@sentry/react', async (original) => ({ ...(await original<object>()), captureException }));

/** 下載不到的頁面。lazy 會記住結果，所以每個情境各用一頁。 */
const MISSING = ['BotPage', 'ExplorePage', 'PrivacyPage'];
const error = new Error('頁面壞掉');
let broken: string | null = null;

function TripsListStub() {
  const { openSheet } = useAccountSheet();
  const location = useLocation();
  const navigate = useNavigate();
  if (broken === 'TripsListPage') throw error;
  return <div data-testid="TripsListPage"><button onClick={() => { openSheet(location); navigate('/account'); }}>開帳號</button></div>;
}

let appRoutes: RouteObject[];
let AppRouter: typeof import('../../src/entries/AppRouter').AppRouter;
beforeAll(async () => {
  for (const name of readdirSync('src/pages').filter((f) => f.endsWith('.tsx')).map((f) => f.replace('.tsx', ''))) {
    vi.doMock(`../../src/pages/${name}.tsx`, () => {
      if (MISSING.includes(name)) throw new Error('Failed to fetch dynamically imported module');
      if (name === 'TripsListPage') return { default: TripsListStub };
      return { default: function PageStub() { if (broken === name) throw error; return <div data-testid={name} />; } };
    });
  }
  ({ appRoutes } = await import('../../src/entries/appRoutes'));
  ({ AppRouter } = await import('../../src/entries/AppRouter'));
  setReloadNotice(ReloadToContinue);
});

const reload = vi.fn();
beforeEach(() => {
  broken = null;
  captureException.mockReset();
  reload.mockReset();
  sessionStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('location', { ...window.location, reload });
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.includes('/my-trips') ? [] : { id: 'u1', sub: 'u1', email: 'u@example.com', name: 'U' })));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

type Router = ReturnType<typeof createMemoryRouter>;
async function open(path: string): Promise<Router> {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  await act(async () => { render(<StrictMode><AppRouter router={router} /></StrictMode>); });
  return router;
}
const go = (router: Router, to: string | number) => act(async () => { await router.navigate(to as string); });

const ERROR_TITLE = '哎呀，出了點狀況';
function expectReportedOnce() {
  expect(captureException).toHaveBeenCalledTimes(1);
  expect(captureException.mock.calls[0]![0]).toBe(error);
  expect(captureException.mock.calls[0]![1].extra.componentStack).toContain('PageStub');
}
async function expectErrorScreen() {
  expect(await screen.findByRole('heading', { level: 1, name: ERROR_TITLE })).toBeInTheDocument();
  expect(screen.queryByText(/Unexpected Application Error/)).toBeNull();
}

describe('頁面渲染出錯', () => {
  it('整頁：看到中文錯誤畫面，按「重新載入」會重新載入', async () => {
    broken = 'LoginPage';
    await open('/login');
    await expectErrorScreen();
    act(() => { screen.getByRole('button', { name: '重新載入' }).click(); });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('表單視窗：看到同一個錯誤畫面，按上一頁回到原本那一頁', async () => {
    const router = await open('/trips');
    await screen.findByTestId('TripsListPage');
    broken = 'NewTripPage';
    await go(router, '/trips/new');
    await expectErrorScreen();
    expectReportedOnce();
    await go(router, -1);
    expect(await screen.findByTestId('TripsListPage')).toBeInTheDocument();
    expect(screen.queryByText(ERROR_TITLE)).toBeNull();
  });

  it('帳號視窗：看到同一個錯誤畫面', async () => {
    const router = await open('/trips');
    await act(async () => { screen.getByText('開帳號').click(); });
    await within(await screen.findByRole('dialog', { name: '帳號' })).findByTestId('AccountPage');
    broken = 'AppearanceSettingsPage';
    await go(router, '/account/appearance');
    await expectErrorScreen();
    expectReportedOnce();
  });

  it('Sentry 剛好收到一次，帶原始錯誤與 component stack', async () => {
    broken = 'LoginPage';
    await open('/login');
    await expectErrorScreen();
    expectReportedOnce();
  });
});

describe('頁面檔案下載失敗', () => {
  const settle = { timeout: 5000 };

  it('重試後仍失敗：自動重新載入一次，不出現錯誤畫面也不回報', async () => {
    await open('/bot');
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1), settle);
    expect(screen.queryByText(ERROR_TITLE)).toBeNull();
    expect(captureException).not.toHaveBeenCalled();
  });

  it('有沒存到的修改：不自動重新載入，改顯示重新整理提示', async () => {
    const stop = watchUnsavedWork(() => true);
    try {
      await open('/explore');
      expect(await screen.findByTestId('reload-to-continue', {}, settle)).toBeInTheDocument();
      expect(reload).not.toHaveBeenCalled();
      expect(captureException).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });

  it('剛重新載入過又失敗：不再自動重新載入，看到中文錯誤畫面並回報一次', async () => {
    sessionStorage.setItem('lazyWithRetry_reloaded', String(Date.now()));
    await open('/privacy');
    await screen.findByText(ERROR_TITLE, {}, settle);
    await expectErrorScreen();
    expect(reload).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0]![0]).toHaveProperty('message', 'Failed to load module after retry and reload');
  });
});
