import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import EditEntryPage from '../../src/pages/EditEntryPage';
import TimelineRail from '../../src/components/trip/TimelineRail';
import type { TimelineEntryData } from '../../src/components/trip/TimelineEvent';
import { TripIdContext } from '../../src/contexts/TripIdContext';
import { EntryEditAccessContext } from '../../src/contexts/EntryEditAccessContext';
import { TripDaysContext } from '../../src/contexts/TripDaysContext';
import { getToasts, resetToasts } from '../../src/lib/toastBus';
import { __resetTravelRecomputeState } from '../../src/lib/travelRecompute';
import { passTime } from './__helpers__/fakeClock';

vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { email: 'owner@test.com' }, loading: false }),
}));
vi.mock('../../src/components/shell/AppShell', () => ({
  default: ({ main }: { main: React.ReactNode }) => <>{main}</>,
}));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const reads = vi.fn<(path: string) => Promise<unknown>>();
const writes = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
let segments: Array<Record<string, unknown>>;
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (path: string) => reads(path),
  apiFetchRaw: (path: string, init?: RequestInit) => writes(path, init),
}));

beforeEach(() => {
  resetToasts();
  __resetTravelRecomputeState();
  reads.mockReset();
  writes.mockReset();
  segments = [{ id: 9, tripId: 't1', fromEntryId: 41, toEntryId: 42,
    mode: 'driving', submode: null, min: 11, computedAt: 1, noTravel: null }];
  reads.mockImplementation(async (path) => {
    if (path.endsWith('/entries/42')) return { id: 42, dayId: 7, startTime: '12:00', endTime: '13:30', description: '原說明' };
    if (path.endsWith('/days')) return [{ id: 7, dayNum: 3 }];
    if (path.endsWith('/days/3')) return { id: 7, dayNum: 3, timeline: [
      { id: 41, master: { poiId: 91, name: '首里城' } },
      { id: 42, master: { poiId: 92, name: '花織そば' } },
    ] };
    if (path.endsWith('/segments')) return segments;
    return { id: 't1', name: '沖繩行程' };
  });
  writes.mockImplementation(async (path) => path.includes('/segments/9')
    ? new Response('{}', { status: 500 })
    : new Response('{}', { status: 200 }));
});
afterEach(() => { vi.useRealTimers(); });

const railEntries: TimelineEntryData[] = [41, 42].map((id) => ({
  id, title: `景點 ${id}`, masterLat: 26 + id / 1000, masterLng: 127 + id / 1000,
  stopPois: [{ poiId: id + 100, sortOrder: 1, name: `景點 ${id}` }],
}));

function renderRail() {
  render(<MemoryRouter>
    <TripIdContext.Provider value="t1">
      <TripDaysContext.Provider value={[{ dayId: 7, dayNum: 3, label: 'Day 3', stopCount: 2 }]}>
        <EntryEditAccessContext.Provider value>
          <TimelineRail events={railEntries} dayId={7} />
        </EntryEditAccessContext.Provider>
      </TripDaysContext.Provider>
    </TripIdContext.Provider>
  </MemoryRouter>);
}

function chooseWalking() {
  fireEvent.click(screen.getByTestId('travel-method-walking'));
  fireEvent.click(screen.getByTestId('travel-submit'));
}

function renderEdit() {
  const router = createMemoryRouter([
    { path: '/trip/:tripId/stop/:entryId/edit', element: <EditEntryPage /> },
  ], { initialEntries: ['/trip/t2/stop/52/edit', '/trip/t1/stop/42/edit'], initialIndex: 1 });
  render(<RouterProvider router={router} />);
  return router;
}

it('時間軸既有 segment 改方式後重讀並顯示新方式', async () => {
  writes.mockImplementation(async (path, init) => {
    if (path.endsWith('/segments/9')) {
      const body = JSON.parse(String(init?.body));
      segments = [{ ...segments[0], mode: body.mode, min: 6, computedAt: 2 }];
      return new Response(JSON.stringify({ ...segments[0], version: 2 }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
  renderRail();
  fireEvent.click(await screen.findByTestId('travel-pill'));
  chooseWalking();
  await waitFor(() => expect(screen.getByTestId('travel-pill').getAttribute('aria-label')).toContain('步行'));
  expect(writes.mock.calls.filter(([path]) => path.endsWith('/segments/9'))).toHaveLength(1);
});

it('改交通方式不送交通說明，既有說明仍顯示', async () => {
  segments = [{ ...segments[0], description: '10:05 特急' }];
  const bodies: Array<Record<string, unknown>> = [];
  writes.mockImplementation(async (path, init) => {
    if (path.endsWith('/segments/9')) {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      segments = [{ ...segments[0], mode: body.mode, min: 6, computedAt: 2 }];
      return new Response(JSON.stringify({ ...segments[0], version: 2 }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
  renderRail();
  expect((await screen.findByTestId('travel-desc')).textContent).toBe('10:05 特急');
  fireEvent.click(screen.getByTestId('travel-pill'));
  chooseWalking();
  await waitFor(() => expect(screen.getByTestId('travel-pill').getAttribute('aria-label')).toContain('步行'));
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).not.toHaveProperty('description');
  expect(screen.getByTestId('travel-desc').textContent).toBe('10:05 特急');
});

it('交通儲存成功後刷新失敗，保留已知畫面且不重送修改', async () => {
  const read = reads.getMockImplementation()!;
  let segmentReads = 0;
  reads.mockImplementation((path) => {
    if (path.endsWith('/segments') && ++segmentReads > 1) return Promise.reject(new Error('讀取失敗'));
    return read(path);
  });
  writes.mockImplementation(async (path) => path.endsWith('/segments/9')
    ? new Response(JSON.stringify({ ...segments[0], mode: 'walking', version: 2 }), { status: 200 })
    : new Response('{}', { status: 200 }));
  renderRail();
  fireEvent.click(await screen.findByTestId('travel-pill'));
  vi.useFakeTimers();
  chooseWalking();
  await passTime(199);
  expect(segmentReads).toBe(1);
  await passTime(1);
  expect(segmentReads).toBe(2);
  await passTime(1000);
  expect(screen.getByTestId('travel-pill').getAttribute('aria-label')).toContain('開車');
  expect(writes.mock.calls.filter(([path]) => path.endsWith('/segments/9'))).toHaveLength(1);
  expect(getToasts().some((t) => t.type === 'error')).toBe(false);
});

it('時間軸缺少 segment 時可建立，成功重讀後顯示交通方式', async () => {
  segments = [];
  writes.mockImplementation(async (path, init) => {
    if (path.includes('/recompute-travel')) return new Promise<Response>(() => {});
    if (path.endsWith('/segments') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      segments = [{ id: 9, tripId: 't1', fromEntryId: 41, toEntryId: 42,
        mode: body.mode, submode: null, min: 6, computedAt: 2, noTravel: null }];
      return new Response(JSON.stringify({ ...segments[0], version: 1 }), { status: 201 });
    }
    return new Response('{}', { status: 200 });
  });
  renderRail();
  await screen.findByTestId('travel-pill-stale');
  await waitFor(() => expect(screen.getByTestId('travel-pill').tagName).toBe('BUTTON'));
  fireEvent.click(screen.getByTestId('travel-pill'));
  chooseWalking();
  await waitFor(() => expect(screen.getByTestId('travel-pill').getAttribute('aria-label')).toContain('步行'));
  const post = writes.mock.calls.find(([path, init]) => path.endsWith('/segments') && init?.method === 'POST');
  expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ from_entry_id: 41, to_entry_id: 42, mode: 'walking' });
});

it('交通版本舊了但別人沒改方式（例如剛重算）→ 重新讀取版本並完成原修改', async () => {
  let patchCount = 0;
  writes.mockImplementation(async (path, init) => {
    if (path.endsWith('/segments/9')) {
      patchCount++;
      if (patchCount === 1) return new Response(JSON.stringify({ error: { code: 'STALE_ENTRY', message: '版本已變更' } }), { status: 409 });
      segments = [{ ...segments[0], mode: 'walking', min: 6, computedAt: 2 }];
      return new Response(JSON.stringify({ ...segments[0], version: 4 }), { status: 200 });
    }
    if (path.endsWith('/segments') && !init?.method) {
      return new Response(JSON.stringify([{ ...segments[0], version: 3 }]), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
  renderRail();
  fireEvent.click(await screen.findByTestId('travel-pill'));
  chooseWalking();
  await waitFor(() => expect(screen.getByTestId('travel-pill').getAttribute('aria-label')).toContain('步行'));
  expect(patchCount).toBe(2);
  const retry = writes.mock.calls.filter(([path]) => path.endsWith('/segments/9'))[1];
  expect(JSON.parse(String(retry?.[1]?.body)).expectedVersion).toBe(3);
});

it('別人先改成別的交通方式 → 不蓋掉，確認後才存成我的版本', async () => {
  const bodies: Array<Record<string, unknown>> = [];
  segments = [{ ...segments[0], version: 2 }];
  writes.mockImplementation(async (path, init) => {
    if (path.endsWith('/segments/9')) {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      if (body.expectedVersion !== 3) {
        segments = [{ ...segments[0], mode: 'transit', submode: 'bus', min: 25, version: 3 }];
        return new Response(JSON.stringify({ error: { code: 'STALE_ENTRY' } }), { status: 409 });
      }
      segments = [{ ...segments[0], mode: body.mode, submode: null, min: 6, version: 4 }];
      return new Response(JSON.stringify(segments[0]), { status: 200 });
    }
    if (path.endsWith('/segments')) return new Response(JSON.stringify(segments), { status: 200 });
    return new Response('{}', { status: 200 });
  });
  renderRail();
  fireEvent.click(await screen.findByTestId('travel-pill'));
  chooseWalking();
  expect(await screen.findByTestId('travel-error')).toHaveTextContent('已載入最新交通設定。你的修改已保留；再次儲存前請確認是否覆蓋對方版本。');
  expect(screen.getByTestId('travel-method-walking')).toBeChecked();
  expect(bodies).toHaveLength(1);
  fireEvent.click(screen.getByTestId('travel-submit'));
  fireEvent.click(await screen.findByRole('button', { name: '保留我的版本' }));
  await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).toBeNull());
  expect(bodies.map((body) => [body.mode, body.expectedVersion])).toEqual([['walking', 2], ['walking', 3]]);
});

it.each([
  ['讀不到最新設定 → 內容留著、可以重試', () => new Response('{}', { status: 500 }), '無法載入最新交通設定。你的修改已保留，請重試。'],
  ['旅伴已改成一樣的方式 → 視為存好，關閉視窗', () => new Response(JSON.stringify([{ ...segments[0], mode: 'walking', submode: null, min: 6, version: 3 }]), { status: 200 }), null],
])('交通方式版本衝突：%s', async (_name, latest, message) => {
  segments = [{ ...segments[0], version: 2 }];
  let conflicted = false;
  let sent = 0;
  writes.mockImplementation(async (path) => {
    if (path.endsWith('/segments/9')) { sent += 1; conflicted = true; return new Response(JSON.stringify({ error: { code: 'STALE_ENTRY' } }), { status: 409 }); }
    if (path.endsWith('/segments')) return conflicted ? latest() : new Response(JSON.stringify(segments), { status: 200 });
    return new Response('{}', { status: 200 });
  });
  renderRail();
  fireEvent.click(await screen.findByTestId('travel-pill'));
  chooseWalking();
  if (message) {
    expect(await screen.findByTestId('travel-error')).toHaveTextContent(message);
    expect(screen.getByTestId('travel-method-walking')).toBeChecked();
    expect(screen.getByRole('button', { name: '重試' })).toBeEnabled();
  } else {
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).toBeNull());
  }
  expect(sent).toBe(1);
});

it('換到別的停留點：改過先問；儲存中不能走；存不了的錯誤不會帶到新的停留點', async () => {
  const readT1 = reads.getMockImplementation()!;
  reads.mockImplementation(async (path) => {
    if (!path.includes('/trips/t2')) return readT1(path);
    if (path.endsWith('/entries/52')) return { id: 52, dayId: 8, startTime: '13:00', endTime: '14:00', description: '乙說明' };
    if (path.endsWith('/days')) return [{ id: 8, dayNum: 4 }];
    return { id: 8, dayNum: 4, timeline: [{ id: 52, master: { poiId: 152, name: '乙景點' } }] };
  });
  let release!: (response: Response) => void;
  writes.mockImplementation(async (path) => path.endsWith('/entries/42')
    ? new Promise<Response>((resolve) => { release = resolve; })
    : new Response('{}', { status: 200 }));
  const router = renderEdit();
  fireEvent.change(await screen.findByTestId('edit-entry-description-input'), { target: { value: '甲的新說明' } });
  fireEvent.click(screen.getByTestId('edit-entry-submit'));
  await waitFor(() => expect(writes.mock.calls.some(([path]) => path.endsWith('/entries/42'))).toBe(true));
  await router.navigate(-1);
  expect(screen.getByTestId('edit-entry-description-input')).toHaveValue('甲的新說明');
  expect(screen.queryByTestId('edit-entry-page-discard')).toBeNull();
  release(new Response('{}', { status: 500 }));
  expect(await screen.findByTestId('edit-entry-error')).toBeInTheDocument();
  await router.navigate(-1);
  fireEvent.click(await screen.findByTestId('edit-entry-page-discard'));
  await waitFor(() => expect(screen.getByTestId('edit-entry-description-input')).toHaveValue('乙說明'));
  expect(screen.queryByTestId('edit-entry-error')).toBeNull();
  expect(writes.mock.calls.some(([path]) => path.includes('/trips/t2/'))).toBe(false);
});

const QUOTA_503 = () => new Response(JSON.stringify({ error: { code: 'MAPS_QUOTA_EXHAUSTED', message: '本月查詢額度已用完', reason: 'monthly_limit', resumeAt: '2027-01-01T08:00:00.000Z', resumeDate: '2027-01-01' } }), { status: 503, headers: { 'Content-Type': 'application/json' } });

it('時間軸改交通方式遇到額度用完（503）時顯示共用額度文案', async () => {
  writes.mockImplementation(async (path) => path.endsWith('/segments/9') ? QUOTA_503() : new Response('{}', { status: 200 }));
  renderRail();
  fireEvent.click(await screen.findByTestId('travel-pill'));
  chooseWalking();
  expect(await screen.findByTestId('travel-error', undefined, { timeout: 2500 })).toHaveTextContent('本月查詢額度已用完，1 月 1 日恢復');
});
