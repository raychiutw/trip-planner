/**
 * EntryActionPage move/copy 車程重算 scope（2026-07-06 車程重算缺口修正）
 *
 * move 影響來源日 + 目標日兩天的 adjacency、copy 只影響目標日。
 * 驗：
 *   - copy → 恰 1 次 recompute（targetDayNum）
 *   - move 跨日 → 恰 2 次（target + source）
 *   - move 的 source==target dedupe（同日不雙發燒 quota）— 實務上同日 move
 *     被 canConfirm 擋，但 dedupe 邏輯仍該鎖定
 *   - dayNumFromId 三分支直測（found / miss / null）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import EntryActionPage from '../../src/pages/EntryActionPage';
import { dayNumFromId, type DayOption } from '../../src/lib/entryAction';
import { resetToasts } from '../../src/lib/toastBus';
import { pickTime } from './__helpers__/tripTimePicker';

const navigateSpy = vi.fn();
// 穩定 reference — 每 render 回新 object 會讓依賴 auth.user 的 load effect
// 無限重跑（loading 閃爍，confirm 鈕時有時無）
const AUTH_RESULT = { user: { id: 'u1', email: 'user@test.com' }, loading: false };
vi.mock('../../src/hooks/useRequireAuth', () => ({
  useRequireAuth: () => AUTH_RESULT,
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => AUTH_RESULT,
}));
vi.mock('../../src/contexts/SheetRouteContext', async (load) => ({
  ...await load<typeof import('../../src/contexts/SheetRouteContext')>(),
  useCloseSheet: () => () => navigateSpy('close'),
}));

const apiFetchMock = vi.fn();
const apiFetchRawMock = vi.fn();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: (...a: unknown[]) => apiFetchMock(...a),
  apiFetchRaw: (...a: unknown[]) => apiFetchRawMock(...a),
}));

const recomputeMock = vi.fn(() => Promise.resolve(null));
vi.mock('../../src/lib/travelRecompute', () => ({
  requestTravelRecompute: (...a: unknown[]) => recomputeMock(...a),
  getAutoRecomputeStatus: () => 'active',
  recomputeFailedMessage: (message: string) => message,
}));

// GET /days?all=1（day 選單）+ GET /entries/:eid（current day）
const DAYS_API = [
  { id: 71, dayNum: 1, date: '2026-07-26', dayOfWeek: '日', timeline: [{ id: 42 }] },
  { id: 72, dayNum: 2, date: '2026-07-27', dayOfWeek: '一', timeline: [{ id: 2, startTime: '09:00', travel: { distanceM: 5200 } }, { id: 3, startTime: '15:00' }] },
  { id: 73, dayNum: 3, date: '2026-07-28', dayOfWeek: '二', timeline: [] },
];

function renderPage(action: 'move' | 'copy') {
  return render(
    <MemoryRouter initialEntries={[`/trip/t1/stop/42/${action}`]}>
      <Routes>
        <Route path="/trip/:tripId/stop/:entryId/move" element={<EntryActionPage action="move" />} />
        <Route path="/trip/:tripId/stop/:entryId/copy" element={<EntryActionPage action="copy" />} />
      </Routes>
    </MemoryRouter>,
  );
}

const sent = () => (apiFetchRawMock.mock.calls as Array<[string, RequestInit]>).map(([url, init]) => [url, JSON.parse(String(init.body))] as const);

beforeEach(() => {
  resetToasts();
  apiFetchRawMock.mockReset();
  vi.clearAllMocks();
  apiFetchMock.mockImplementation((path: string) => {
    if (String(path).includes('/days')) return Promise.resolve(DAYS_API);
    if (String(path).includes('/entries/')) return Promise.resolve({ id: 42, dayId: 71, startTime: '10:00', endTime: '11:00', master: { name: '首里城' } });
    return Promise.resolve({});
  });
  apiFetchRawMock.mockImplementation(() => Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })));
});

describe('EntryActionPage — move/copy 車程重算 scope', () => {
  it('自訂時段驗證起訖並寫入目標日', async () => {
    renderPage('move');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByRole('radio', { name: '自訂時間' }));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    expect(await screen.findByText('請選擇開始與結束時間，結束要晚於開始。')).toBeInTheDocument();
    expect(apiFetchRawMock).not.toHaveBeenCalled();
    pickTime('entry-action-custom-start', '14:00');
    pickTime('entry-action-custom-end', '16:30');
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    await waitFor(() => expect(apiFetchRawMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String((apiFetchRawMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body).toEqual({ updates: [
      { id: 2, sort_order: 0 },
      { id: 42, day_id: 72, sort_order: 1, start_time: '14:00', end_time: '16:30' },
      { id: 3, sort_order: 2 },
    ] });
  });

  it('時段選擇實際寫入複製的目標 entry', async () => {
    renderPage('copy');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByRole('radio', { name: '18:00–20:00 晚餐' }));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('close'));
    expect(sent()).toEqual([['/trips/t1/entries/42/copy', { targetDayId: 72, time: '18:00 - 20:00' }]]);
  });

  it('移動：用原本的開始時間插進目標日，只送一次請求', async () => {
    renderPage('move');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('close'));
    expect(sent()).toEqual([['/trips/t1/entries/batch', { updates: [
      { id: 2, sort_order: 0 }, { id: 42, day_id: 72, sort_order: 1 }, { id: 3, sort_order: 2 },
    ] }]]);
  });

  it('移動沒有時間的停留點：排在最後', async () => {
    const load = apiFetchMock.getMockImplementation()!;
    apiFetchMock.mockImplementation((path: string) => String(path).includes('/entries/')
      ? Promise.resolve({ id: 42, dayId: 71, startTime: null, master: { name: '首里城' } }) : load(path));
    renderPage('move');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('close'));
    expect(sent()[0]![1]).toEqual({ updates: [
      { id: 2, sort_order: 0 }, { id: 3, sort_order: 1 }, { id: 42, day_id: 72, sort_order: 2 },
    ] });
  });

  it('複製到中間：複製後只調整一次順序，交通只重算一次', async () => {
    apiFetchRawMock.mockResolvedValueOnce(new Response('{"id":77}', { status: 200 }));
    renderPage('copy');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('close'));
    expect(sent()).toEqual([
      ['/trips/t1/entries/42/copy', { targetDayId: 72 }],
      ['/trips/t1/entries/batch', { updates: [{ id: 2, sort_order: 0 }, { id: 77, sort_order: 1 }, { id: 3, sort_order: 2 }] }],
    ]);
    expect(recomputeMock.mock.calls).toEqual([['t1', 2]]);
  });

  it('複製好了但順序沒有更新：說明後關閉，不留在原處重複複製', async () => {
    apiFetchRawMock
      .mockResolvedValueOnce(new Response('{"id":77}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 500 }));
    renderPage('copy');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    expect(await screen.findByText('已複製到 Day 2，順序沒有更新，請自行調整')).toBeInTheDocument();
    expect(navigateSpy).toHaveBeenCalledWith('close');
    expect(sent().filter(([url]) => url.endsWith('/copy'))).toHaveLength(1);
  });

  it('移動失敗後重試：用重新讀到的目標日順序', async () => {
    apiFetchRawMock.mockResolvedValueOnce(new Response('{"error":{"message":"找不到停留點"}}', { status: 404 }));
    renderPage('move');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    const load = apiFetchMock.getMockImplementation()!;
    apiFetchMock.mockImplementation((path: string) => String(path).includes('/days')
      ? Promise.resolve([DAYS_API[0], { ...DAYS_API[1], timeline: [{ id: 3, startTime: '15:00' }] }, DAYS_API[2]]) : load(path));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    expect(await screen.findByText('找不到停留點')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('entry-action-confirm')).toBeEnabled());
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('close'));
    expect(sent()[1]![1]).toEqual({ updates: [{ id: 42, day_id: 72, sort_order: 0 }, { id: 3, sort_order: 1 }] });
  });

  it('copy 可選目前日，move 仍須換日', async () => {
    const page = renderPage('copy');
    fireEvent.click(await screen.findByTestId('entry-action-day-1'));
    expect(screen.getByTestId('entry-action-confirm')).toBeEnabled();
    page.unmount();
    renderPage('move');
    expect(await screen.findByTestId('entry-action-day-1')).toBeDisabled();
    expect(screen.getByTestId('entry-action-confirm')).toBeDisabled();
  });

  it('列出每一天的日期、停留點數與距離，標出目前這天', async () => {
    renderPage('move');
    const days = await screen.findByRole('group', { name: '首里城要移動到' });
    expect(within(days).getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual([
      'Day 1 7/26（日）1 個停留點 目前這天',
      'Day 2 7/27（一）2 個停留點 · 5 km',
      'Day 3 7/28（二）還沒有停留點',
    ]);
    expect(screen.getByRole('heading', { name: '移動停留點' })).toBeInTheDocument();
  });

  it('切換成複製：換網址、選好的日期與時段留著；切回移動時不能選目前這天', async () => {
    renderPage('move');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByRole('radio', { name: '12:00–13:30 午餐' }));
    fireEvent.click(screen.getByRole('button', { name: '複製', pressed: false }));
    expect(await screen.findByRole('heading', { name: '複製停留點' })).toBeInTheDocument();
    expect(screen.getByTestId('entry-action-day-2')).toBeChecked();
    expect(screen.getByRole('radio', { name: '12:00–13:30 午餐' })).toBeChecked();
    expect(screen.getByTestId('entry-action-confirm')).toHaveTextContent('複製');
    fireEvent.click(screen.getByTestId('entry-action-day-1'));
    fireEvent.click(screen.getByRole('button', { name: '移動', pressed: false }));
    expect(await screen.findByRole('heading', { name: '移動停留點' })).toBeInTheDocument();
    expect(screen.getByTestId('entry-action-confirm')).toBeDisabled();
  });

  it('選過日期後按 ✕ 先問是否捨棄；沒改過直接關', async () => {
    renderPage('move');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(navigateSpy).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    expect(navigateSpy).toHaveBeenCalledWith('close');
  });

  it('已經移動、只剩交通沒更新時按 ✕ 直接關閉', async () => {
    recomputeMock.mockRejectedValueOnce(new Error('travel failed'));
    renderPage('move');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    await screen.findByText(/交通更新失敗/);
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith('close'));
  });

  it('雙擊送出只建立一次', async () => {
    let resolveWrite!: (value: unknown) => void;
    apiFetchRawMock.mockReturnValueOnce(new Promise((resolve) => { resolveWrite = resolve; }));
    renderPage('copy');
    fireEvent.click(await screen.findByTestId('entry-action-day-3'));
    const confirm = screen.getByTestId('entry-action-confirm');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);
    resolveWrite(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledTimes(1));
  });

  it('409 保留選擇與錯誤，可重新提交', async () => {
    apiFetchRawMock.mockResolvedValueOnce(new Response('{"error":{"message":"目標日期衝突"}}', { status: 409 }));
    renderPage('move');
    fireEvent.click(await screen.findByTestId('entry-action-day-2'));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    expect(await screen.findByText('目標日期衝突')).toBeInTheDocument();
    expect(screen.getByTestId('entry-action-day-2')).toBeChecked();
    expect(screen.getByTestId('entry-action-confirm')).toBeEnabled();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('日期載入失敗可重試', async () => {
    const load = apiFetchMock.getMockImplementation()!;
    let failed = false;
    apiFetchMock.mockImplementation((path: string) => {
      if (!failed && String(path).includes('/days')) { failed = true; return Promise.reject(new Error('日期載入失敗')); }
      return load(path);
    });
    renderPage('copy');
    expect(await screen.findByText('日期載入失敗')).toBeInTheDocument();
    fireEvent.click(screen.getByText('重試載入'));
    expect(await screen.findByTestId('entry-action-day-2')).toBeInTheDocument();
  });

  it('寫入成功但目標日交通失敗時保留頁面，重試不重送 copy', async () => {
    recomputeMock.mockRejectedValueOnce(new Error('travel failed')).mockResolvedValue(null);
    renderPage('copy');
    fireEvent.click(await screen.findByTestId('entry-action-day-3'));
    fireEvent.click(screen.getByTestId('entry-action-confirm'));

    expect(await screen.findByText(/交通更新失敗/)).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('entry-action-confirm'));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledTimes(1));
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);
    expect(recomputeMock).toHaveBeenCalledTimes(2);
  });

  it('copy → 恰 1 次 recompute，scope = 目標日 dayNum', async () => {
    renderPage('copy');
    // 等 day 選項載入（entry 在 day 71 / dayNum 1，選 day 72 / dayNum 2）
    const day2 = await screen.findByTestId('entry-action-day-2');
    fireEvent.click(day2);
    fireEvent.click(screen.getByTestId('entry-action-confirm'));

    await waitFor(() => expect(recomputeMock).toHaveBeenCalledTimes(1));
    expect(recomputeMock).toHaveBeenCalledWith('t1', 2);
  });

  it('move 跨日 → 恰 2 次 recompute（target=2 + source=1）', async () => {
    renderPage('move');
    const day2 = await screen.findByTestId('entry-action-day-2');
    fireEvent.click(day2);
    fireEvent.click(screen.getByTestId('entry-action-confirm'));

    await waitFor(() => expect(recomputeMock).toHaveBeenCalledTimes(2));
    expect(recomputeMock).toHaveBeenNthCalledWith(1, 't1', 2);
    expect(recomputeMock).toHaveBeenNthCalledWith(2, 't1', 1);
  });
});

describe('dayNumFromId 三分支', () => {
  const DAYS: DayOption[] = [
    { dayId: 71, dayNum: 1, label: 'Day 1', stopCount: 1 },
    { dayId: 72, dayNum: 2, label: 'Day 2', stopCount: 1 },
  ];

  it('hit → dayNum；miss → null；dayId null/undefined → null；days null → null', () => {
    expect(dayNumFromId(DAYS, 72)).toBe(2);
    expect(dayNumFromId(DAYS, 999)).toBeNull();
    expect(dayNumFromId(DAYS, null)).toBeNull();
    expect(dayNumFromId(DAYS, undefined)).toBeNull();
    expect(dayNumFromId(null, 72)).toBeNull();
  });
});
