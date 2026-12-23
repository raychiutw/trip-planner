/**
 * #1783 建立行程失敗時顯示正確原因：
 *   - 行程數達上限（400 DATA_VALIDATION + detail）顯示 api 的 detail，不是籠統的「資料格式不正確」
 *   - 限流（429 SYS_RATE_LIMIT）維持「操作太頻繁，請稍等」
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NewTripPage from '../../src/pages/NewTripPage';

const apiFetchRaw = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
vi.mock('../../src/lib/apiClient', () => ({ apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init) }));

const user = { id: 'u1', email: 'owner@example.com' };
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));
vi.mock('../../src/hooks/useNavigateBack', () => ({ useNavigateBack: () => vi.fn() }));
vi.mock('../../src/components/shell/AppShell', () => ({ default: ({ main }: { main: React.ReactNode }) => <>{main}</> }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const poi = { place_id: 'tokyo', name: '東京', address: '日本', lat: 35.6, lng: 139.7, country: 'JP' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function mockCreateTrip(response: () => Response) {
  apiFetchRaw.mockImplementation(async (path, init) => {
    if (path.startsWith('/poi-search')) return json({ results: [poi] });
    if (path === '/trips' && init?.method === 'POST') return response();
    return json({});
  });
}

async function submitNewTrip() {
  render(<MemoryRouter initialEntries={['/trips/new']}><NewTripPage /></MemoryRouter>);
  fireEvent.change(screen.getByTestId('new-trip-destination-input'), { target: { value: 'tokyo' } });
  fireEvent.click(await screen.findByTestId('new-trip-dest-result-tokyo'));
  fireEvent.click(screen.getByTestId('new-trip-date-mode-flexible'));
  fireEvent.click(screen.getByTestId('new-trip-submit'));
  return screen.findByTestId('new-trip-error');
}

beforeEach(() => {
  apiFetchRaw.mockReset();
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
});

describe('NewTripPage 建立失敗訊息（#1783）', () => {
  it('行程數達上限：顯示 api 的 detail', async () => {
    mockCreateTrip(() => json({ error: { code: 'DATA_VALIDATION', message: '資料格式不正確', detail: '行程數已達上限（1000）' } }, 400));
    const banner = await submitNewTrip();
    expect(banner).toHaveTextContent('行程數已達上限（1000）');
    expect(banner).not.toHaveTextContent('資料格式不正確');
  });

  it('429 限流：維持「操作太頻繁，請稍等」', async () => {
    mockCreateTrip(() => json({ error: { code: 'SYS_RATE_LIMIT', message: '操作太頻繁，請稍等', detail: 'Too many requests' } }, 429));
    const banner = await submitNewTrip();
    expect(banner).toHaveTextContent('操作太頻繁，請稍等');
    expect(banner).not.toHaveTextContent('Too many requests');
  });
});
