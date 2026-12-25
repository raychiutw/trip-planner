import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import EditTripPage from '../../src/pages/EditTripPage';

const apiFetchRaw = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
const user = vi.hoisted(() => ({ id: 'u1', email: 'owner@example.com' }));
vi.mock('../../src/lib/apiClient', () => ({
  apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRaw(path, init),
  apiFetch: async (path: string, init?: RequestInit) => (await apiFetchRaw(path, init)).json(),
}));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const days = [
  { id: 1, dayNum: 1, date: '2026-04-01', dayOfWeek: '三', timeline: [{ id: 11 }] },
  { id: 2, dayNum: 2, date: '2026-04-02', dayOfWeek: '四', timeline: [{ id: 22 }] },
  { id: 3, dayNum: 3, date: '2026-04-03', dayOfWeek: '五', timeline: [] },
];

function mount() {
  return render(<MemoryRouter initialEntries={['/trip/t1/edit']}><Routes>
    <Route path="/trip/:tripId/edit" element={<EditTripPage />} />
  </Routes></MemoryRouter>);
}

beforeEach(() => {
  apiFetchRaw.mockReset();
  apiFetchRaw.mockImplementation(async (path) => {
    if (path === '/trips/t1') return json({ id: 't1', title: '東京旅行', description: '保留的描述', destinations: [], published: 1 });
    if (path === '/trips/t1/days?all=1') return json(days);
    return json({});
  });
  window.scrollTo = vi.fn();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
});

async function pickStart(day: string) {
  const row = await screen.findByTestId('edit-trip-shift-date-input');
  fireEvent.click(within(row).getByRole('button', { name: /開始日期/ }));
  fireEvent.click(within(row).getByRole('button', { name: day }));
}

describe('EditTripPage 日期變更', () => {
  it('開始日期在欄位下方展開，Escape 只收起日期並把焦點還給欄位', async () => {
    mount();
    const row = await screen.findByTestId('edit-trip-shift-date-input');
    const trigger = within(row).getByRole('button', { name: /開始日期/ });
    fireEvent.click(trigger);
    const day = within(row).getByRole('button', { name: '2026 年 4 月 3 日 星期五' });
    fireEvent.keyDown(day, { key: 'Escape' });
    expect(within(row).queryByRole('grid')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(screen.getByTestId('edit-trip-page')).toBeInTheDocument();
    expect(screen.queryByTestId('edit-trip-shift-preview')).toBeNull();
  });

  it('選了新日期還沒套用就關閉：先問是否捨棄', async () => {
    mount();
    await pickStart('2026 年 4 月 3 日 星期五');
    fireEvent.click(screen.getByTestId('edit-trip-done'));
    expect(await screen.findByRole('button', { name: '捨棄變更' })).toBeInTheDocument();
  });

  it('剛改名稱又選了新日期：選「捨棄變更」只丟掉日期，名稱已經存好', async () => {
    mount();
    await pickStart('2026 年 4 月 3 日 星期五');
    fireEvent.change(screen.getByTestId('edit-trip-title-input'), { target: { value: '東京賞櫻' } });
    fireEvent.click(screen.getByTestId('edit-trip-done'));
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    const writes = apiFetchRaw.mock.calls.filter(([, init]) => init?.method && init.method !== 'GET');
    expect(writes.map(([path, init]) => [path, JSON.parse(String(init!.body))])).toEqual([['/trips/t1', { title: '東京賞櫻' }]]);
  });

  it('每天的公里數用最新的路段，和時間軸相同', async () => {
    const segment = { id: 1, tripId: 't1', fromEntryId: 11, toEntryId: 12, mode: 'driving', submode: null, min: 20, distanceM: 9000, source: 'google', computedAt: 1, updatedAt: 1, noTravel: null };
    const original = apiFetchRaw.getMockImplementation()!;
    apiFetchRaw.mockImplementation(async (path, init) => {
      if (path === '/trips/t1/segments') return json([segment]);
      if (path === '/trips/t1/days?all=1') return json([{ ...days[0], timeline: [{ id: 11, travel: { distanceM: 4600 } }, { id: 12, travel: { distanceM: 25500 } }] }]);
      return original(path, init);
    });
    mount();
    await waitFor(() => expect(screen.getByTestId('edit-trip-day-row-1')).toHaveTextContent('2 個停留點 · 9 km'));
  });

  it('日期預覽與提交反映實際平移，失敗時保留選擇與已填表單', async () => {
    let currentDays = days;
    let submissions = 0;
    apiFetchRaw.mockImplementation(async (path, init) => {
      if (path === '/trips/t1') return json({ id: 't1', title: '東京旅行', description: '保留的描述', destinations: [], published: 1 });
      if (path === '/trips/t1/days?all=1') return json(currentDays);
      if (path === '/trips/t1/days/shift' && init?.method === 'POST') {
        submissions++;
        if (submissions === 1) return json({ error: { message: '暫時無法變更' } }, 503);
        currentDays = days.map((day, index) => ({
          ...day, date: `2026-04-0${index + 3}`, dayOfWeek: ['五', '六', '日'][index],
        }));
        return json({ ok: true, daysShifted: 3 });
      }
      return json({});
    });
    mount();
    await pickStart('2026 年 4 月 3 日 星期五');
    expect(screen.getByTestId('edit-trip-shift-preview')).toHaveTextContent('4/3（五）–4/5（日）');
    expect(screen.getByTestId('edit-trip-shift-preview')).toHaveTextContent('原本是 4/1（三）–4/3（五），整趟往後 2 天');
    fireEvent.click(screen.getByRole('button', { name: '套用新日期' }));
    expect(await screen.findByText('暫時無法變更')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /開始日期/ })).toHaveTextContent('4 月 3 日（五）');
    expect(screen.getByTestId('edit-trip-desc-input')).toHaveValue('保留的描述');
    expect(screen.getByRole('switch', { name: '公開行程', hidden: true })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: '套用新日期' }));
    await waitFor(() => expect(screen.queryByTestId('edit-trip-shift-preview')).not.toBeInTheDocument());
    expect(screen.getByTestId('edit-trip-day-row-1')).toHaveTextContent('4/3');
    expect(submissions).toBe(2);
  });

  it('刪天失敗保留確認與表單，重複送出只送一次', async () => {
    let reject!: (reason: Error) => void;
    const pending = new Promise<Response>((_, fail) => { reject = fail; });
    apiFetchRaw.mockImplementation(async (path, init) => {
      if (path === '/trips/t1') return json({ id: 't1', title: '東京旅行', description: '保留的描述', destinations: [], published: 1 });
      if (path === '/trips/t1/days?all=1') return json(days);
      if (init?.method === 'DELETE') return pending;
      return json({});
    });
    mount();
    fireEvent.click(await screen.findByTestId('edit-trip-day-menu-2'));
    fireEvent.click(screen.getByTestId('edit-trip-day-remove-2'));
    const dialog = screen.getByRole('alertdialog', { name: '刪除 Day 2？' });
    expect(dialog).toHaveTextContent('1 個停留點');
    expect(dialog).toHaveTextContent('後續天數的 Day 編號會往前遞補');
    const confirm = within(dialog).getByRole('button', { name: '刪除 Day 2' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(apiFetchRaw.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(1);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('confirm-modal-backdrop'));
    expect(screen.getByRole('alertdialog', { name: '刪除 Day 2？' })).toBeInTheDocument();
    await act(async () => reject(new Error('offline')));
    expect(screen.getByRole('alertdialog', { name: '刪除 Day 2？' })).toBeInTheDocument();
    expect(screen.getByTestId('edit-trip-day-row-2')).toBeInTheDocument();
    expect(screen.getByTestId('edit-trip-desc-input')).toHaveValue('保留的描述');
    expect(screen.getByRole('switch', { name: '公開行程', hidden: true })).toBeChecked();
  });

  it('空白天刪除前也說明後續 Day 編號與日期的影響', async () => {
    apiFetchRaw.mockImplementation(async (path) => {
      if (path === '/trips/t1') return json({ id: 't1', title: '東京旅行', destinations: [], published: 1 });
      if (path === '/trips/t1/days?all=1') return json(days.map((day) => day.dayNum === 2 ? { ...day, timeline: [] } : day));
      return json({});
    });
    mount();
    fireEvent.click(await screen.findByTestId('edit-trip-day-menu-2'));
    fireEvent.click(screen.getByTestId('edit-trip-day-remove-2'));
    const dialog = screen.getByRole('alertdialog', { name: '刪除 Day 2？' });
    expect(dialog).toHaveTextContent('目前是空的');
    expect(dialog).toHaveTextContent('後續天數的 Day 編號會往前遞補');
  });

  it('刪除已成功但日期重讀失敗時不顯示舊清單或重送刪除，讀取恢復後顯示新日期', async () => {
    let reads = 0;
    let deletes = 0;
    apiFetchRaw.mockImplementation(async (path, init) => {
      if (path === '/trips/t1') return json({ id: 't1', title: '東京旅行', description: '保留的描述', destinations: [], published: 1 });
      if (path === '/trips/t1/days?all=1') {
        reads++;
        if (reads === 2) throw new Error('read offline');
        return json(reads >= 3 ? [days[0], { ...days[2], dayNum: 2 }] : days);
      }
      if (init?.method === 'DELETE') { deletes++; return json({ ok: true, removedEntryCount: 1 }); }
      return json({});
    });
    mount();
    fireEvent.click(await screen.findByTestId('edit-trip-day-menu-2'));
    fireEvent.click(screen.getByTestId('edit-trip-day-remove-2'));
    fireEvent.click(within(screen.getByRole('alertdialog', { name: '刪除 Day 2？' })).getByRole('button', { name: '刪除 Day 2' }));
    const retry = await screen.findByRole('button', { name: '重新讀取行程日期' });
    expect(screen.queryByTestId('edit-trip-day-row-2')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog', { name: '刪除 Day 2？' })).not.toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByTestId('edit-trip-day-row-2')).toHaveTextContent('4/3'));
    expect(deletes).toBe(1);
  });

  it('每天一列：名稱或日期、停留點數與里程；中間少一天可以補回來，頭尾可以加天', async () => {
    const requests: unknown[] = [];
    const leg = (id: number, distance: number) => ({ id, travel: { type: 'driving', distanceM: distance } });
    apiFetchRaw.mockImplementation(async (path, init) => {
      if (path === '/trips/t1') return json({ id: 't1', title: '東京旅行', destinations: [], published: 0 });
      if (path === '/trips/t1/days?all=1') return json([{ ...days[0], label: '淺草散步', timeline: [leg(11, 0), leg(12, 4600)] }, { ...days[2], dayNum: 2 }]);
      if (init?.method === 'POST') { requests.push(JSON.parse(String(init.body))); return json({ ok: true, dayNum: 1, date: '2026-04-02' }); }
      return json({});
    });
    mount();
    expect(await screen.findByTestId('edit-trip-day-row-1')).toHaveTextContent(/淺草散步4\/1（三） · 2 個停留點/);
    expect(screen.getByTestId('edit-trip-day-row-2')).toHaveTextContent('4/3（五）沒有停留點');
    fireEvent.click(screen.getByRole('button', { name: '補上 4/2（四）' }));
    await waitFor(() => expect(requests).toEqual([{ position: 'insert', date: '2026-04-02' }]));
    await waitFor(() => expect(screen.getByTestId('edit-trip-day-prepend')).toBeEnabled());
    fireEvent.click(screen.getByTestId('edit-trip-day-prepend'));
    await waitFor(() => expect(requests.at(-1)).toEqual({ position: 'start' }));
    await waitFor(() => expect(screen.getByTestId('edit-trip-day-append')).toBeEnabled());
    fireEvent.click(screen.getByTestId('edit-trip-day-append'));
    await waitFor(() => expect(requests.at(-1)).toEqual({ position: 'end' }));
  });
});
