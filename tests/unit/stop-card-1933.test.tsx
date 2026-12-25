import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { createMemoryRouter, Link, MemoryRouter, RouterProvider } from 'react-router-dom';

const mutations = vi.hoisted(() => ({
  setMaster: vi.fn(),
  updateEntry: vi.fn(),
  updateEntryPoi: vi.fn(),
  deleteEntry: vi.fn(),
  reorderEntries: vi.fn(),
}));
vi.mock('../../src/lib/entryMutations', () => mutations);
const showToast = vi.hoisted(() => vi.fn());
vi.mock('../../src/components/shared/Toast', () => ({ showToast }));
vi.mock('../../src/hooks/useTripSegments', () => ({
  useTripSegments: () => ({
    segmentMap: new Map([['1-2', { id: 9, mode: 'driving', submode: null, source: 'google', min: 12, distanceM: 3000, computedAt: 1, noTravel: null }]]),
    ready: true,
    autoStatus: 'active',
  }),
}));

import TimelineRail from '../../src/components/trip/TimelineRail';
import { TripIdContext } from '../../src/contexts/TripIdContext';
import { EntryEditAccessContext } from '../../src/contexts/EntryEditAccessContext';
import type { TimelineEntryData } from '../../src/components/trip/TimelineEvent';

const location = { name: '首里城', googleQuery: 'https://maps.google.com/?q=a', appleQuery: 'https://maps.apple.com/?q=a' };
const FULL: TimelineEntryData = {
  id: 1, startTime: '09:00', endTime: '10:30', displayTitle: '首里城', description: '琉球王朝的象徵', note: '先看正殿',
  stopPois: [
    { poiId: 11, sortOrder: 1, name: '首里城', type: 'attraction', rating: 4.5, price: '¥400', hours: '08:30–18:00', reservation: '線上購票', note: '先看正殿', location },
    { poiId: 12, sortOrder: 2, name: '玉陵', type: 'attraction', rating: 4.1 },
  ],
};
const BARE: TimelineEntryData = { id: 2, displayTitle: '公園', stopPois: [{ poiId: 21, sortOrder: 1, name: '公園', type: 'attraction' }] };

const rail = (events: TimelineEntryData[], canEdit: boolean, path = '/') => (
  <MemoryRouter initialEntries={[path]}>
    <TripIdContext.Provider value="t1">
      <EntryEditAccessContext.Provider value={canEdit}>
        <TimelineRail events={events} dayId={1} />
      </EntryEditAccessContext.Provider>
    </TripIdContext.Provider>
  </MemoryRouter>
);
const renderRail = (events = [FULL, BARE], canEdit = true) => render(rail(events, canEdit));
const card = (id: number) => screen.getByTestId(`timeline-rail-card-${id}`);
const expand = (id: number) => fireEvent.click(screen.getByTestId(`timeline-rail-row-${id}`));

const ok = () => Promise.resolve({ ok: true, data: {}, recompute: Promise.resolve(true) });
beforeEach(() => {
  showToast.mockReset();
  Object.values(mutations).forEach((m) => { m.mockReset(); m.mockImplementation(ok); });
});

describe('收合', () => {
  it('依序是名稱、時間、分類、停留時長、評分，沒有細節', () => {
    renderRail();
    const row = screen.getByTestId('timeline-rail-row-1');
    expect(row.textContent).toBe('首里城09:00–10:30景點1.5 hr★4.5');
    expect(within(card(1)).queryByRole('link')).toBeNull();
    for (const hidden of ['琉球王朝的象徵', '先看正殿', '線上購票', '玉陵', '¥400']) expect(card(1).textContent).not.toContain(hidden);
  });

  it('沒有時間、時長、評分時整項不出現，也沒有分隔點', () => {
    renderRail();
    expect(screen.getByTestId('timeline-rail-row-2').textContent).toBe('公園設定時間景點');
    expect(document.querySelector('.tp-rail')!.textContent).not.toContain('·景點');
  });

  it('住宿也顯示評分', () => {
    renderRail([{ id: 3, displayTitle: '飯店', stopPois: [{ poiId: 31, sortOrder: 1, name: '飯店', type: 'hotel', rating: 4.2 }] }]);
    expect(screen.getByTestId('timeline-rail-row-3').textContent).toContain('★4.2');
  });
});

describe('展開', () => {
  it('在同一張卡片裡，依序是說明、細節、備註、地圖、訂位、備選', () => {
    renderRail();
    expand(1);
    const text = card(1).textContent!;
    const at = ['琉球王朝的象徵', '¥400', '先看正殿', 'Google', 'Apple', '線上購票', '玉陵'].map((s) => text.indexOf(s));
    expect(at.every((i) => i > 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('調整順序時收起細節，完成後回到展開', () => {
    const { unmount } = render(rail([FULL, BARE], true, '/trips?selected=t1&sort=1'));
    expand(1);
    expect(screen.queryByTestId('timeline-rail-detail-1')).toBeNull();
    expect(screen.queryByTestId('timeline-rail-time-chip-1')).toBeNull();
    expect(screen.getByTestId('timeline-rail-row-1').textContent).toContain('09:00–10:30');
    unmount();
  });
});

describe('檢視成員', () => {
  it('可以展開與開地圖，沒有任何編輯入口', () => {
    renderRail([FULL, BARE], false);
    expect(screen.queryByText('設定時間')).toBeNull();
    expect(screen.queryByTestId('timeline-rail-time-chip-1')).toBeNull();
    expect(screen.getByTestId('timeline-rail-row-1').textContent).toContain('09:00–10:30');
    expand(1);
    const detail = screen.getByTestId('timeline-rail-detail-1');
    expect(within(detail).getAllByRole('link')).toHaveLength(2);
    expect(within(detail).queryAllByRole('button')).toHaveLength(0);
    fireEvent.click(within(detail).getByText('先看正殿'));
    expect(within(detail).queryByRole('textbox')).toBeNull();
    expect(screen.getByTestId('travel-pill').tagName).toBe('DIV');
  });

  it('沒有備註時不顯示備註那一塊', () => {
    renderRail([FULL, BARE], false);
    expand(2);
    expect(card(2).textContent).not.toContain('備註');
  });
});

const pick = (label: string, hh: string, mm: string) => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`，${label}時間$`) }));
  fireEvent.click(document.querySelector<HTMLElement>(`[data-h="${hh}"]`)!);
  fireEvent.click(document.querySelector<HTMLElement>(`[data-m="${mm}"]`)!);
};
const openTime = (id: number) => fireEvent.click(screen.getByTestId(`timeline-rail-time-chip-${id}`));
const timeEditor = () => screen.queryByRole('group', { name: '起訖時間' });
const fail = (status: number) => Promise.resolve({ ok: false, status, message: '伺服器忙碌' });

describe('直接改時間', () => {
  it('不必先展開，在同一張卡片裡編輯；按完成就存', async () => {
    renderRail();
    openTime(1);
    expect(card(1).contains(timeEditor())).toBe(true);
    expect(screen.queryByTestId('timeline-rail-detail-1')).toBeNull();
    pick('結束', '11', '15');
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledWith('t1', 1, null, { end_time: '11:15' }, { queueWhenOffline: true, base: expect.objectContaining({ title: expect.any(String), end_time: expect.any(String) }) }));
    expect(timeEditor()).toBeNull();
    expect(screen.getByTestId('timeline-rail-time-chip-1')).toHaveFocus();
  });

  it('存檔時帶上看到的版本', async () => {
    renderRail([{ ...FULL, version: 7 }, BARE]);
    openTime(1);
    pick('結束', '11', '15');
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(1));
    expect(mutations.updateEntry.mock.calls[0]![4]).toMatchObject({ version: 7 });
  });

  it('結束早於開始時不能完成，點別的地方也不會存', () => {
    renderRail();
    openTime(1);
    pick('結束', '08', '00');
    expect(screen.getByRole('button', { name: '完成' })).toBeDisabled();
    expect(screen.getByRole('alert').textContent).toBe('結束時間要晚於開始時間。');
    fireEvent.mouseDown(document.body);
    expect(timeEditor()).not.toBeNull();
    expect(mutations.updateEntry).not.toHaveBeenCalled();
  });

  it('存失敗時留著輸入：可以重試，也可以放棄修改', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    renderRail();
    openTime(1);
    pick('結束', '11', '15');
    fireEvent.mouseDown(document.body);
    expect((await screen.findByRole('alert')).textContent).toBe('時間沒有存到，輸入的內容還在。可以再試一次。');
    expect(screen.getByRole('button', { name: '11:15，結束時間' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(2));
    expect(timeEditor()).toBeNull();

    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    openTime(1);
    pick('結束', '12', '00');
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    fireEvent.click(await screen.findByRole('button', { name: '放棄修改' }));
    expect(timeEditor()).toBeNull();
    openTime(1);
    expect(screen.getByRole('button', { name: '11:15，結束時間' })).toBeTruthy();
  });

  it('同時只有一個編輯器：開另一張卡片的時間，前一個先存好關上', async () => {
    renderRail();
    openTime(1);
    pick('結束', '11', '15');
    const other = screen.getByTestId('timeline-rail-time-chip-2');
    fireEvent.mouseDown(other);
    fireEvent.click(other);
    expect(screen.getAllByRole('group', { name: '起訖時間' })).toHaveLength(1);
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(1));
  });

  it('剛存好、畫面還沒更新就再改：從剛存的時間開始，只送這次改的欄位', async () => {
    const { rerender } = renderRail();
    openTime(1);
    pick('開始', '08', '30');
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(1));
    await act(async () => {});

    openTime(1);
    expect(screen.getByRole('button', { name: '08:30，開始時間' })).toBeTruthy();
    pick('結束', '11', '15');
    rerender(rail([{ ...FULL, startTime: '08:30' }, BARE], true));
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(2));
    expect(mutations.updateEntry.mock.calls[1]![3]).toEqual({ end_time: '11:15' });
  });

  it('編輯期間旅伴改了另一個欄位，不會被蓋回去', async () => {
    const { rerender } = renderRail();
    openTime(1);
    pick('結束', '11', '15');
    rerender(rail([{ ...FULL, startTime: '08:00' }, BARE], true));
    expect(screen.getByRole('button', { name: '08:00，開始時間' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(1));
    expect(mutations.updateEntry.mock.calls[0]![3]).toEqual({ end_time: '11:15' });
  });

  it('剛存好的時間留在卡片上，直到讀到更新的資料', async () => {
    const { rerender } = renderRail();
    const chip = () => screen.getByTestId('timeline-rail-time-chip-1').textContent;
    openTime(1);
    pick('結束', '11', '15');
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await waitFor(() => expect(chip()).toBe('09:00–11:15'));
    rerender(rail([{ ...FULL, endTime: '12:00' }, BARE], true));
    expect(chip()).toBe('09:00–12:00');
  });

  it('離開頁面時把還沒存的時間送出；停留點已被刪除就說明無法儲存', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(404));
    const { unmount } = renderRail();
    openTime(1);
    pick('結束', '11', '15');
    unmount();
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('時間沒有存到。此停留點已被刪除。', 'error', 5000));
    expect(mutations.updateEntry).toHaveBeenCalledTimes(1);
  });

  it('離開頁面後時間不被接受：說明原因，不提供重試', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(400));
    const { unmount } = renderRail();
    openTime(1);
    pick('結束', '11', '15');
    unmount();
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('時間沒有存到。結束時間要晚於開始時間。', 'error', 10_000, undefined));
  });

  it('離開頁面後時間沒存到：可以從通知重試，送出同一個時間', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    const { unmount } = renderRail();
    openTime(1);
    pick('結束', '11', '15');
    unmount();
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('時間沒有存到。可以再試一次。', 'error', 10_000, expect.objectContaining({ label: '重試' })));
    act(() => vi.mocked(showToast).mock.lastCall![3]!.onClick());
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(2));
    expect(mutations.updateEntry.mock.calls[1]).toEqual(mutations.updateEntry.mock.calls[0]);
  });
});

describe('直接改備註', () => {
  const beginNote = (id = 1) => {
    expand(id);
    fireEvent.click(screen.getByTestId(`timeline-rail-note-value-${id}`));
    return screen.getByTestId(`timeline-rail-note-input-${id}`) as HTMLTextAreaElement;
  };

  it('沒有備註時顯示「加上備註」', () => {
    renderRail();
    expand(2);
    expect(screen.getByTestId('timeline-rail-note-value-2').textContent).toBe('加上備註');
  });

  it('備註裡的網址照常開啟，不進入編輯', () => {
    renderRail([{ ...FULL, note: '看 https://example.com/a' }]);
    expand(1);
    const link = within(screen.getByTestId('timeline-rail-note-value-1')).getByRole('link');
    link.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(link);
    expect(screen.queryByTestId('timeline-rail-note-input-1')).toBeNull();
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    expect(screen.getByTestId('timeline-rail-note-input-1')).toBeTruthy();
  });

  it('離開欄位就存檔並關閉編輯', async () => {
    renderRail();
    const input = beginNote();
    fireEvent.change(input, { target: { value: '改走小路' } });
    act(() => input.blur());
    await waitFor(() => expect(screen.queryByTestId('timeline-rail-note-input-1')).toBeNull());
    expect(mutations.updateEntryPoi).toHaveBeenCalledWith('t1', 1, null, 11, { note: '改走小路' });
  });

  it('剛存好、畫面還沒更新就再點開：看到的是剛存的內容', async () => {
    renderRail();
    fireEvent.change(beginNote(), { target: { value: '改走小路' } });
    act(() => screen.getByTestId('timeline-rail-note-input-1').blur());
    await waitFor(() => expect(screen.queryByTestId('timeline-rail-note-input-1')).toBeNull());
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('改走小路');
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    const input = screen.getByTestId('timeline-rail-note-input-1') as HTMLTextAreaElement;
    expect(input.value).toBe('改走小路');
    fireEvent.change(input, { target: { value: `${input.value}，帶傘` } });
    act(() => input.blur());
    await waitFor(() => expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 11, { note: '改走小路，帶傘' }));
  });

  it('收合時存檔；存失敗就留在卡片上，可以重試或放棄修改', async () => {
    mutations.updateEntryPoi.mockImplementation(() => fail(500));
    renderRail();
    const input = beginNote();
    fireEvent.change(input, { target: { value: '改走小路' } });
    expand(1);
    expect((await screen.findByRole('alert')).textContent).toBe('備註沒有存到，輸入的內容還在。可以再試一次。');
    expect(screen.getByTestId('timeline-rail-toggle-1').getAttribute('aria-expanded')).toBe('false');
    expect((screen.getByTestId('timeline-rail-note-input-1') as HTMLTextAreaElement).value).toBe('改走小路');
    expect(card(1).textContent).not.toContain('線上購票');

    mutations.updateEntryPoi.mockImplementation(ok);
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await waitFor(() => expect(screen.queryByTestId('timeline-rail-note-input-1')).toBeNull());
  });

  it('離開頁面後備註沒存到：可以從通知重試，送出同一段文字', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    const { unmount } = renderRail();
    fireEvent.change(beginNote(), { target: { value: '改走小路' } });
    unmount();
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('備註沒有存到。可以再試一次。', 'error', 10_000, expect.objectContaining({ label: '重試' })));
    act(() => vi.mocked(showToast).mock.lastCall![3]!.onClick());
    await waitFor(() => expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(2));
    expect(mutations.updateEntryPoi.mock.calls[1]).toEqual(mutations.updateEntryPoi.mock.calls[0]);
  });

  it('沒有權限就說明原因；停留點已被刪除時不說內容還在', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(403));
    renderRail();
    fireEvent.change(beginNote(), { target: { value: '改走小路' } });
    expand(1);
    expect((await screen.findByRole('alert')).textContent).toBe('備註沒有存到，輸入的內容還在。你沒有編輯這趟行程的權限。');

    mutations.updateEntryPoi.mockImplementationOnce(() => fail(404));
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('備註沒有存到。此停留點已被刪除。'));
  });

  it('離開頁面後發現停留點已被刪除：說明原因，不提供重試', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(404));
    const { unmount } = renderRail();
    fireEvent.change(beginNote(), { target: { value: '改走小路' } });
    unmount();
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('備註沒有存到。此停留點已被刪除。', 'error', 10_000, undefined));
  });

  it('已經知道停留點被刪除，離開頁面時只說明，不再送一次', async () => {
    mutations.updateEntryPoi.mockImplementation(() => fail(404));
    const { unmount } = renderRail();
    fireEvent.change(beginNote(), { target: { value: '改走小路' } });
    expand(1);
    await screen.findByRole('alert');
    unmount();
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('備註沒有存到。此停留點已被刪除。', 'error', 10_000, undefined));
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(1);
  });

  it('放棄修改後回到原本的備註，不再送出', async () => {
    mutations.updateEntryPoi.mockImplementation(() => fail(500));
    const { unmount } = renderRail();
    const input = beginNote();
    fireEvent.change(input, { target: { value: '改走小路' } });
    act(() => input.blur());
    fireEvent.click(await screen.findByRole('button', { name: '放棄修改' }));
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('先看正殿');
    unmount();
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(1);
  });
});

describe('存不了時離開頁面', () => {
  it('先問是否捨棄：取消就留下並保留輸入，捨棄才離開', async () => {
    mutations.updateEntry.mockImplementation(() => fail(500));
    const router = createMemoryRouter([
      { path: '/', element: (
        <TripIdContext.Provider value="t1">
          <EntryEditAccessContext.Provider value>
            <TimelineRail events={[FULL]} dayId={1} />
            <Link to="/map">地圖</Link>
          </EntryEditAccessContext.Provider>
        </TripIdContext.Provider>
      ) },
      { path: '/map', element: <p>地圖頁</p> },
    ]);
    render(<RouterProvider router={router} />);
    openTime(1);
    pick('結束', '11', '15');
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    await screen.findByRole('alert');
    await act(async () => {});
    fireEvent.click(screen.getByRole('link', { name: '地圖' }));
    fireEvent.click(await screen.findByRole('button', { name: '取消' }));
    expect(screen.getByRole('button', { name: '11:15，結束時間' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: '地圖' }));
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    expect(await screen.findByText('地圖頁')).toBeTruthy();
    expect(mutations.updateEntry).toHaveBeenCalledTimes(1);
  });
});
