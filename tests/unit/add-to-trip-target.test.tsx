import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { pickFromTripSelect } from './__helpers__/tripSelect';
import { pickTime } from './__helpers__/tripTimePicker';

const apiFetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init),
  apiFetchRaw: async (path: string, init?: RequestInit) => {
    const data = await apiFetchMock(path, init);
    return new Response(JSON.stringify(data ?? {}), { status: 200 });
  },
}));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

import AddPoiFavoriteToTripPage from '../../src/pages/AddPoiFavoriteToTripPage';
import { ApiError } from '../../src/lib/errors';

const favorite = { id: 5, poiId: 100, poiName: '沖繩咖啡', poiAddress: '沖繩', poiType: 'restaurant', favoritedAt: '', note: null };
const trips = [{ tripId: 't1', name: 'T1' }, { tripId: 't2', name: 'T2' }];
const day1 = [{ dayNum: 1, date: '2026-09-26', label: '第一天' }];
const day2 = [{ dayNum: 2, date: '2026-09-27', label: '第二天' }];

function renderFavorite() {
  render(<MemoryRouter initialEntries={['/favorites/5/add-to-trip']}><Routes>
    <Route path="/favorites/:id/add-to-trip" element={<AddPoiFavoriteToTripPage />} />
  </Routes></MemoryRouter>);
}

beforeEach(() => {
  apiFetchMock.mockReset();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) === '/api/oauth/userinfo') {
      return new Response(JSON.stringify({ id: 'u1', email: 'test@example.com', emailVerified: true, displayName: 'Test', avatarUrl: null, createdAt: '' }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${String(input)}`);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('add-to-trip target day', () => {
  it('favorite: failed day load offers retry without losing POI or time; submits a loaded day', async () => {
    let attempts = 0;
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([favorite]);
      if (path === '/my-trips') return Promise.resolve(trips);
      if (path === '/trips/t1/days') return ++attempts === 1 ? Promise.reject(new Error('server error')) : Promise.resolve(day1);
      return Promise.resolve({});
    });
    renderFavorite();
    await waitFor(() => expect(screen.getByTestId('favorites-add-to-trip-trip')).toBeTruthy());
    await pickFromTripSelect('favorites-add-to-trip-trip', /T1/);
    pickTime('favorites-add-to-trip-start', '12:00');
    pickTime('favorites-add-to-trip-end', '13:00');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('載入失敗'));
    expect(screen.queryByText('該行程沒有天數')).toBeNull();
    expect((screen.getByTestId('favorites-add-to-trip-submit') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await waitFor(() => expect(screen.getByTestId('favorites-add-to-trip-day')).toBeTruthy());
    expect(screen.getByText('沖繩咖啡')).toBeTruthy();
    fireEvent.click(screen.getByTestId('favorites-add-to-trip-submit'));
    await waitFor(() => {
      const call = apiFetchMock.mock.calls.find(([path]) => path === '/poi-favorites/5/add-to-trip');
      expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ tripId: 't1', dayNum: 1, startTime: '12:00' });
    });
  });

  it('favorite: switching trips rejects a late old day response and submits only the new trip day', async () => {
    let resolveOld!: (days: typeof day1) => void;
    const oldDays = new Promise<typeof day1>((resolve) => { resolveOld = resolve; });
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([favorite]);
      if (path === '/my-trips') return Promise.resolve(trips);
      if (path === '/trips/t1/days') return oldDays;
      if (path === '/trips/t2/days') return Promise.resolve(day2);
      return Promise.resolve({});
    });
    renderFavorite();
    await waitFor(() => expect(screen.getByTestId('favorites-add-to-trip-trip')).toBeTruthy());
    await pickFromTripSelect('favorites-add-to-trip-trip', /T1/);
    await pickFromTripSelect('favorites-add-to-trip-trip', /T2/);
    await waitFor(() => expect(screen.getByText(/Day 2/)).toBeTruthy());
    resolveOld(day1);
    await waitFor(() => expect(screen.queryByText(/Day 1/)).toBeNull());
    // 收藏快速路徑時間必填
    pickTime('favorites-add-to-trip-start', '12:00');
    pickTime('favorites-add-to-trip-end', '13:00');
    fireEvent.click(screen.getByTestId('favorites-add-to-trip-submit'));
    await waitFor(() => {
      const call = apiFetchMock.mock.calls.find(([path]) => path === '/poi-favorites/5/add-to-trip');
      expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ tripId: 't2', dayNum: 2 });
    });
  });

  it('a successful empty day list shows the empty state and blocks submit', async () => {
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([favorite]);
      if (path === '/my-trips') return Promise.resolve(trips);
      if (path.endsWith('/days')) return Promise.resolve([]);
      return Promise.resolve({ id: 't1' });
    });
    renderFavorite();
    await waitFor(() => expect(screen.getByTestId('favorites-add-to-trip-trip')).toBeTruthy());
    await pickFromTripSelect('favorites-add-to-trip-trip', /T1/);
    await waitFor(() => expect(screen.getByText('該行程沒有天數')).toBeTruthy());
    expect((screen.getByTestId('favorites-add-to-trip-submit') as HTMLButtonElement).disabled).toBe(true);
  });

  it.each(['403', '404', '500', 'network'])('favorite: %s day failure remains retryable', async (failure) => {
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return Promise.resolve([favorite]);
      if (path === '/my-trips') return Promise.resolve(trips);
      if (path === '/trips/t1/days') return Promise.reject(
        failure === 'network' ? new Error('network') : new ApiError('SYS_INTERNAL', Number(failure), failure),
      );
      return Promise.resolve({});
    });
    renderFavorite();
    await waitFor(() => expect(screen.getByTestId('favorites-add-to-trip-trip')).toBeTruthy());
    await pickFromTripSelect('favorites-add-to-trip-trip', /T1/);
    await waitFor(() => expect(screen.getByTestId('favorites-add-to-trip-day-error')).toBeTruthy());
    expect(screen.queryByText('該行程沒有天數')).toBeNull();
    expect(screen.getByRole('button', { name: '重試' })).toBeTruthy();
  });

  it('favorite: an initial read failure can retry without losing the target POI', async () => {
    let attempts = 0;
    apiFetchMock.mockImplementation((path) => {
      if (path === '/poi-favorites') return ++attempts === 1 ? Promise.reject(new Error('offline')) : Promise.resolve([favorite]);
      if (path === '/my-trips') return Promise.resolve(trips);
      return Promise.resolve(day1);
    });
    renderFavorite();
    await waitFor(() => expect(screen.getByTestId('favorites-add-to-trip-load-error')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await waitFor(() => expect(screen.getByText('沖繩咖啡')).toBeTruthy());
    expect(screen.getByTestId('favorites-add-to-trip-trip')).toBeTruthy();
  });
});
