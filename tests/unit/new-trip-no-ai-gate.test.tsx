import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NewTripPage from '../../src/pages/NewTripPage';

const apiFetchRaw = vi.fn(async () => new Response('{}', { status: 200 }));
vi.mock('../../src/lib/apiClient', () => ({ apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init) }));

const user = { id: 'u1', email: 'owner@example.com' };
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));
vi.mock('../../src/components/shell/AppShell', () => ({ default: ({ main }: { main: React.ReactNode }) => <>{main}</> }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

it('新增行程頁沒有 AI 授權卡，也不讀 AI 授權或資料同意', async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ authorized: false }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  render(<MemoryRouter initialEntries={['/trips/new']}><NewTripPage /></MemoryRouter>);
  expect(await screen.findByTestId('new-trip-preferences-input')).toBeTruthy();
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByTestId('new-trip-ai-authorize-row')).toBeNull();
  expect(screen.queryByTestId('ai-authorize-btn')).toBeNull();
  const paths = [...fetchMock.mock.calls, ...apiFetchRaw.mock.calls].map((c) => String((c as unknown[])[0]));
  expect(paths.filter((p) => /ai-authorization|ai-data-consent/.test(p))).toEqual([]);
  vi.unstubAllGlobals();
});
