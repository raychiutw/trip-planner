import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mutations = vi.hoisted(() => ({ setMaster: vi.fn(), updateEntry: vi.fn(), updateEntryPoi: vi.fn(), deleteEntry: vi.fn(), reorderEntries: vi.fn() }));
vi.mock('../../src/lib/entryMutations', () => mutations);
vi.mock('../../src/hooks/useTripSegments', () => ({ useTripSegments: () => ({ segmentMap: new Map(), ready: true, autoStatus: 'active' }) }));

import ToastContainer, { resetToasts } from '../../src/components/shared/Toast';
import TimelineRail from '../../src/components/trip/TimelineRail';
import type { TimelineEntryData } from '../../src/components/trip/TimelineEvent';
import { EntryEditAccessContext } from '../../src/contexts/EntryEditAccessContext';
import { TripIdContext } from '../../src/contexts/TripIdContext';
import { unsavedEdits } from '../../src/lib/unsavedEdits';

const stop = (over: Partial<TimelineEntryData> = {}, note = '先看正殿', poiVersion = 3): TimelineEntryData => ({
  id: 1, version: 3, startTime: '09:00', endTime: '10:30', displayTitle: '首里城', note,
  stopPois: [{ poiId: 11, sortOrder: 1, name: '首里城', type: 'attraction', note, version: poiVersion }], ...over,
});
const other: TimelineEntryData = { id: 2, version: 1, startTime: '12:00', endTime: '13:00', displayTitle: '公園', stopPois: [{ poiId: 21, sortOrder: 1, name: '公園', type: 'attraction', version: 1 }] };

let server: TimelineEntryData[];
let show: (events: TimelineEntryData[]) => void;
let go: (path: string) => void;
let canEdit = true;

function Timeline() {
  const [events, setEvents] = useState(server);
  show = setEvents;
  const tripId = new URLSearchParams(useLocation().search).get('selected') ?? 't1';
  return (
    <TripIdContext.Provider value={tripId}>
      <EntryEditAccessContext.Provider value={canEdit}>
        <TimelineRail events={events} dayId={1} />
      </EntryEditAccessContext.Provider>
    </TripIdContext.Provider>
  );
}
function Nav() {
  go = useNavigate();
  const { pathname, search } = useLocation();
  return <p data-testid="at">{pathname + search}</p>;
}
const open = () => render(
  <MemoryRouter initialEntries={['/trips?selected=t1']}>
    <Nav /><ToastContainer />
    <Routes><Route path="/trips" element={<Timeline />} /><Route path="/map" element={<p>地圖頁</p>} /></Routes>
  </MemoryRouter>,
);
const leave = () => act(async () => go('/map'));
const back = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: '回去處理' })); });

const ok = (version?: number) => Promise.resolve({ ok: true, data: { version }, recompute: Promise.resolve(true) });
const fail = (status: number, code?: string) => Promise.resolve({ ok: false, status, code, message: '忙碌' });
const theirs = (fields: { startTime?: string; endTime?: string; note?: string }, version = 9) => {
  server = [stop({ version, ...(fields.startTime && { startTime: fields.startTime }), ...(fields.endTime && { endTime: fields.endTime }) }, fields.note ?? '先看正殿', version), other];
  const { startTime, endTime, note, stopPois } = server[0]!;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 1, version, startTime, endTime, master: { ...stopPois![0], note } }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
};

const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const deleted = () => vi.stubGlobal('fetch', answer(404, { error: { code: 'DATA_NOT_FOUND' } }));

const chip = (id = 1) => screen.getByTestId(`timeline-rail-time-chip-${id}`);
const editor = () => screen.queryByRole('group', { name: '起訖時間' });
const pick = (label: string, hh: string, mm: string) => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`，${label}時間$`) }));
  fireEvent.click(document.querySelector<HTMLElement>(`[data-h="${hh}"]`)!);
  fireEvent.click(document.querySelector<HTMLElement>(`[data-m="${mm}"]`)!);
};
const editTime = () => { fireEvent.click(chip()); pick('結束', '11', '15'); };
const noteInput = () => screen.queryByTestId('timeline-rail-note-input-1') as HTMLTextAreaElement | null;
const editNote = (value: string) => {
  fireEvent.click(screen.getByTestId('timeline-rail-row-1'));
  fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
  fireEvent.change(noteInput()!, { target: { value } });
};
const later = () => {
  let finish!: (r: unknown) => void;
  const reply = new Promise((resolve) => { finish = resolve; });
  return { reply, fail: () => act(async () => finish({ ok: false, status: 500, message: '' })), save: (version: number) => act(async () => finish({ ok: true, data: { version }, recompute: Promise.resolve(true) })) };
};
const home = () => act(async () => go('/trips?selected=t1'));
const times = () => screen.getAllByRole('button', { name: /，(開始|結束)時間$/ }).map((b) => b.getAttribute('aria-label') ?? b.textContent);
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const notice = (text: string) => screen.findByText(text);

beforeEach(() => {
  server = [stop(), other];
  canEdit = true;
  unsavedEdits.clear();
  resetToasts();
  Object.values(mutations).forEach((m) => { m.mockReset(); m.mockImplementation(() => ok()); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('離開之後才知道沒存到', () => {
  it('時間：從通知回去，編輯器展開、輸入還在，可以再存', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    open();
    editTime();
    await leave();
    await notice('「首里城」的時間沒有存到，輸入的內容還在。可以再試一次。');
    expect(screen.queryByRole('button', { name: '重試' })).toBeNull();
    await back();
    expect(screen.getByTestId('at').textContent).toBe('/trips?selected=t1&focus=1');
    expect(screen.getByRole('button', { name: '11:15，結束時間' })).toBeTruthy();
    expect(screen.queryByText(/「首里城」的時間沒有存到/)).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('時間沒有存到，輸入的內容還在。可以再試一次。');
    await press('重試');
    expect(mutations.updateEntry).toHaveBeenLastCalledWith('t1', 1, null, { end_time: '11:15', expectedVersion: 3 }, expect.anything());
    expect(editor()).toBeNull();
  });

  it('不按通知、自己回到時間軸也會帶回來；放棄後就沒有了', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    open();
    editTime();
    await leave();
    await notice('「首里城」的時間沒有存到，輸入的內容還在。可以再試一次。');
    await act(async () => go('/trips?selected=t1'));
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    await press('放棄修改');
    expect(chip().textContent).toBe('09:00–10:30');
    await leave();
    await act(async () => go('/trips?selected=t1'));
    expect(editor()).toBeNull();
    expect(mutations.updateEntry).toHaveBeenCalledTimes(1);
  });

  it('按完成後還在儲存就離開，失敗一樣留住輸入', async () => {
    let finish!: (r: unknown) => void;
    mutations.updateEntry.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    open();
    editTime();
    await press('完成');
    await leave();
    await act(async () => finish({ ok: false, status: 500, message: '' }));
    await back();
    expect(screen.getByRole('button', { name: '11:15，結束時間' })).toBeTruthy();
  });

  it('備註：從通知回去，卡片展開、文字還在，不會自己送出', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(0));
    open();
    editNote('離線寫的');
    await leave();
    await notice('「首里城」的備註沒有存到，輸入的內容還在。目前無法連線，請檢查網路後再試。');
    await back();
    expect(noteInput()!.value).toBe('離線寫的');
    expect(screen.getByTestId('timeline-rail-toggle-1').getAttribute('aria-expanded')).toBe('true');
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(1);
    await press('重試');
    expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 11, { note: '離線寫的', expectedVersion: 3 });
    expect(noteInput()).toBeNull();
  });

  it('填到一半的無效時間也留著，不送出', async () => {
    open();
    fireEvent.click(chip());
    pick('結束', '08', '00');
    await leave();
    await notice('「首里城」的時間沒有存到，輸入的內容還在。結束時間要晚於開始時間。');
    await back();
    expect(screen.getByRole('button', { name: '08:00，結束時間' })).toBeTruthy();
    expect(mutations.updateEntry).not.toHaveBeenCalled();
  });

  it.each([[403, '你沒有編輯這趟行程的權限。'], [404, '此停留點已被刪除。']])('%i：只說明，不提供回去', async (status, reason) => {
    mutations.updateEntry.mockImplementationOnce(() => fail(status));
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(status));
    deleted();
    open();
    editTime();
    await leave();
    await notice(`「首里城」的時間沒有存到。${reason}`);
    await act(async () => go('/trips?selected=t1'));
    expect(editor()).toBeNull();
    editNote('改走小路');
    await leave();
    await notice(`「首里城」的備註沒有存到。${reason}`);
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
  });

  it.each([
    ['時間', editTime, { endTime: '12:00' }, '結束時間', () => screen.getByRole('button', { name: '11:15，結束時間' })],
    ['備註', () => editNote('我的'), { note: '對方的' }, '備註', () => screen.getByDisplayValue('我的')],
  ] as const)('旅伴改過同一個%s：不蓋掉，回去後先問', async (what, edit, change, label, mine) => {
    const send = what === '時間' ? mutations.updateEntry : mutations.updateEntryPoi;
    send.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    open();
    edit();
    theirs(change);
    await leave();
    await notice(`「首里城」的${what}沒有存到，輸入的內容還在。協作者也修改了${label}。`);
    expect(send).toHaveBeenCalledTimes(1);
    await back();
    expect(mine()).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(`協作者也修改了${label}。你的修改已保留；再次儲存前請確認是否覆蓋對方的版本。`);
    await press('完成');
    expect(send).toHaveBeenCalledTimes(1);
    await press('保留我的版本');
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.lastCall!.find((arg) => typeof arg === 'object' && arg !== null)).toEqual({ ...(what === '時間' ? { end_time: '11:15' } : { note: '我的' }), expectedVersion: 9 });
  });

  it('登出或換帳號：草稿與通知都清掉，還沒回來的失敗也不留', async () => {
    unsavedEdits.setOwner('u1');
    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    open();
    editTime();
    await leave();
    await notice('「首里城」的時間沒有存到，輸入的內容還在。可以再試一次。');
    act(() => unsavedEdits.setOwner('u2'));
    expect(screen.queryByText(/沒有存到/)).toBeNull();
    await act(async () => go('/trips?selected=t1'));
    expect(editor()).toBeNull();

    let finish!: (r: unknown) => void;
    mutations.updateEntry.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    editTime();
    await leave();
    act(() => unsavedEdits.clear());
    await act(async () => finish({ ok: false, status: 500, message: '' }));
    expect(screen.queryByText(/沒有存到/)).toBeNull();
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
  });

  it('別的行程與別的停留點不會拿到這份草稿', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    open();
    editTime();
    await leave();
    await act(async () => go('/trips?selected=t2'));
    expect(editor()).toBeNull();
    await leave();
    await act(async () => go('/trips?selected=t1'));
    expect(screen.getByTestId('timeline-rail-card-1').contains(editor())).toBe(true);
  });

  it('只能檢視時不打開編輯器', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    open();
    editTime();
    await leave();
    canEdit = false;
    await back();
    expect(editor()).toBeNull();
  });
});

describe('舊的儲存失敗較晚回來', () => {
  const twoSaves = (send = mutations.updateEntry) => {
    const first = later(), second = later();
    send.mockImplementationOnce(() => first.reply).mockImplementationOnce(() => second.reply);
    return { first, second };
  };
  const editStart = () => { fireEvent.click(chip()); pick('開始', '08', '00'); };
  const editEnd = (hh: string, mm: string) => { fireEvent.click(chip()); pick('結束', hh, mm); };

  it.each(['先改的先失敗', '後改的先失敗'])('時間：兩次離開各改一欄、都沒存到，%s，兩欄都還在', async (order) => {
    const { first, second } = twoSaves();
    open();
    editTime(); await leave(); await home();
    editStart(); await leave();
    for (const save of order === '先改的先失敗' ? [first, second] : [second, first]) await save.fail();
    expect(screen.getAllByRole('button', { name: '回去處理' })).toHaveLength(1);
    await back();
    expect(times()).toEqual(['08:00，開始時間', '11:15，結束時間']);
    await press('重試');
    expect(mutations.updateEntry.mock.lastCall![3]).toEqual({ start_time: '08:00', end_time: '11:15', expectedVersion: 3 });
  });

  it('時間：兩欄各自記得改之前的內容，旅伴後來改的那一欄先問', async () => {
    const { first, second } = twoSaves();
    open();
    editTime(); await leave();
    server = [stop({ endTime: '12:00', version: 9 }), other];
    await home();
    editStart(); await leave();
    await first.fail(); await second.fail();
    await back();
    expect(times()).toEqual(['08:00，開始時間', '11:15，結束時間']);
    expect(screen.getByRole('alert').textContent).toContain('協作者也修改了結束時間。');
  });

  it('時間：回來改另一欄途中舊失敗才到，按完成存好這次的，之前的接著帶回來', async () => {
    const { first, second } = twoSaves();
    open();
    editTime(); await leave(); await home();
    editStart();
    await first.fail();
    await press('完成');
    expect(editor()).toBeNull();
    await second.save(4);
    expect(times()).toEqual(['08:00，開始時間', '11:15，結束時間']);
    expect(chip().textContent).toBe('08:00–10:30');
    await press('重試');
    expect(mutations.updateEntry.mock.lastCall![3]).toEqual({ end_time: '11:15', expectedVersion: 4 });
  });

  it.each(['先改的先失敗', '後改的先失敗'])('時間：同一欄改兩次都沒存到，%s，留後來輸入的', async (order) => {
    const { first, second } = twoSaves();
    open();
    editTime(); await leave(); await home();
    editEnd('11', '30'); await leave();
    for (const save of order === '先改的先失敗' ? [first, second] : [second, first]) await save.fail();
    await back();
    expect(times()).toEqual(['09:00，開始時間', '11:30，結束時間']);
  });

  it.each(['存好之前', '存好之後'])('時間：後來輸入的同一欄已經存好，舊失敗在%s才到都不帶回來', async (when) => {
    const { first, second } = twoSaves();
    open();
    editTime(); await leave(); await home();
    editEnd('11', '30');
    if (when === '存好之前') await first.fail();
    await press('完成');
    await second.save(4);
    if (when === '存好之後') await first.fail();
    expect(editor()).toBeNull();
    expect(chip().textContent).toBe('09:00–11:30');
    expect(screen.queryByText(/沒有存到/)).toBeNull();
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
  });

  it.each(['離開之前', '離開之後'])('時間：合起來才有效時，不再說順序不對（舊失敗在再次%s才到）', async (when) => {
    const { first } = twoSaves();
    open();
    editTime(); await leave(); await home();
    fireEvent.click(chip()); pick('開始', '10', '45');
    if (when === '離開之前') await first.fail();
    await leave();
    if (when === '離開之後') await first.fail();
    await back();
    expect(times()).toEqual(['10:45，開始時間', '11:15，結束時間']);
    expect(screen.getByRole('alert').textContent).toBe('時間沒有存到，輸入的內容還在。可以再試一次。');
  });

  it('時間：合起來變成順序不對時說明原因，不能按重試', async () => {
    const { first, second } = twoSaves();
    open();
    fireEvent.click(chip()); pick('開始', '10', '15'); await leave(); await home();
    editEnd('10', '00'); await leave();
    await first.fail(); await second.fail();
    await back();
    expect(times()).toEqual(['10:15，開始時間', '10:00，結束時間']);
    expect(screen.getByRole('alert').textContent).toContain('結束時間要晚於開始時間。');
    expect(screen.getByRole('button', { name: '重試' })).toHaveProperty('disabled', true);
  });

  it.each(['先寫的先失敗', '後寫的先失敗'])('備註：寫兩次都沒存到，%s，留後來寫的', async (order) => {
    const { first, second } = twoSaves(mutations.updateEntryPoi);
    open();
    editNote('舊的一段'); await leave(); await home();
    editNote('新的一段'); await leave();
    for (const save of order === '先寫的先失敗' ? [first, second] : [second, first]) await save.fail();
    await back();
    expect(noteInput()!.value).toBe('新的一段');
  });

  it.each(['存好之前', '存好之後'])('備註：後來寫的已經存好，舊失敗在%s才到都不帶回來', async (when) => {
    const { first, second } = twoSaves(mutations.updateEntryPoi);
    open();
    editNote('舊的一段'); await leave(); await home();
    editNote('新的一段');
    if (when === '存好之前') await first.fail();
    await press('完成');
    await second.save(4);
    if (when === '存好之後') await first.fail();
    expect(noteInput()).toBeNull();
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('新的一段');
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
  });

  it.each(['重試後存好', '離開又失敗'])('時間：帶回來的舊內容%s，後來輸入的還在', async (then) => {
    const { first, second } = twoSaves();
    open();
    editTime(); await leave(); await home();
    editEnd('12', '30'); await leave();
    await first.fail(); await back(); await second.fail();
    expect(times()).toEqual(['09:00，開始時間', '11:15，結束時間']);
    if (then === '重試後存好') {
      mutations.updateEntry.mockImplementation(() => ok(4));
      await press('重試');
    } else {
      mutations.updateEntry.mockImplementation(() => fail(500));
      await leave(); await home();
    }
    expect(times()).toEqual(['09:00，開始時間', '12:30，結束時間']);
  });

  it.each(['重試後存好', '離開又失敗'])('備註：帶回來的舊內容%s，後來寫的還在', async (then) => {
    const { first, second } = twoSaves(mutations.updateEntryPoi);
    open();
    editNote('舊的一段'); await leave(); await home();
    editNote('新的一段'); await leave();
    await first.fail(); await back(); await second.fail();
    expect(noteInput()!.value).toBe('舊的一段');
    if (then === '重試後存好') {
      mutations.updateEntryPoi.mockImplementation(() => ok(4));
      await press('重試');
    } else {
      mutations.updateEntryPoi.mockImplementation(() => fail(500));
      await leave(); await home();
    }
    expect(noteInput()!.value).toBe('新的一段');
  });

  it('帶回來後沒再改就離開，又沒存到：時間與備註都還在', async () => {
    mutations.updateEntry.mockImplementation(() => fail(500));
    mutations.updateEntryPoi.mockImplementation(() => fail(500));
    open();
    editTime(); await leave(); await home();
    editNote('寫好的'); await leave(); await home();
    await leave(); await home();
    expect(times()).toEqual(['09:00，開始時間', '11:15，結束時間']);
    expect(noteInput()!.value).toBe('寫好的');
  });

  it.each([['時間', '10:30'], ['備註', '先看正殿']])('%s：帶回後來輸入的、還沒處理時舊失敗才到，放棄後兩次的都不再出現', async (what, original) => {
    const isTime = what === '時間';
    const { first, second } = twoSaves(isTime ? mutations.updateEntry : mutations.updateEntryPoi);
    open();
    if (isTime) editTime(); else editNote('舊的一段');
    await leave(); await home();
    if (isTime) editEnd('12', '30'); else editNote('新的一段');
    await leave();
    await second.fail(); await back(); await first.fail();
    await press('放棄修改');
    expect(editor() ?? noteInput()).toBeNull();
    expect(screen.getByTestId('timeline-rail-card-1').textContent).toContain(original);
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
  });

  it('時間：帶回來的舊內容改了另一欄才存好，同一欄後來輸入的還在', async () => {
    const { first, second } = twoSaves();
    open();
    editTime(); await leave(); await home();
    editEnd('12', '30'); await leave();
    await first.fail(); await back(); await second.fail();
    pick('開始', '08', '00');
    mutations.updateEntry.mockImplementation(() => ok(4));
    await press('完成');
    expect(times()).toEqual(['08:00，開始時間', '12:30，結束時間']);
  });
});

describe('按完成後、儲存回來前', () => {
  const pause = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('備註：繼續打的字還沒存好就不關閉，存失敗時看得到原因、離開也留著', async () => {
    vi.useFakeTimers();
    const first = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => first.reply).mockImplementation(() => fail(500));
    open();
    editNote('第一段');
    await press('完成');
    fireEvent.change(noteInput()!, { target: { value: '第一段加上後面' } });
    await first.save(4);
    expect(noteInput()!.value).toBe('第一段加上後面');
    await pause(1000);
    expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 11, { note: '第一段加上後面', expectedVersion: 4 });
    expect(screen.getByRole('alert').textContent).toBe('備註沒有存到，輸入的內容還在。可以再試一次。');
    await leave(); await home();
    expect(noteInput()!.value).toBe('第一段加上後面');
  });

  it('備註：後面的字也存好後，按完成就關閉', async () => {
    vi.useFakeTimers();
    const first = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => first.reply).mockImplementation(() => ok(5));
    open();
    editNote('第一段');
    await press('完成');
    fireEvent.change(noteInput()!, { target: { value: '第一段加上後面' } });
    await first.save(4);
    await pause(1000);
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(2);
    await press('完成');
    expect(noteInput()).toBeNull();
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('第一段加上後面');
  });

  it('時間：儲存中不能打開編輯，存失敗時帶回輸入的內容', async () => {
    const first = later();
    mutations.updateEntry.mockImplementationOnce(() => first.reply);
    open();
    editTime();
    await press('完成');
    fireEvent.click(chip());
    expect(editor()).toBeNull();
    await first.fail();
    expect(times()).toEqual(['09:00，開始時間', '11:15，結束時間']);
  });
});

describe('寫備註時主要景點被換掉', () => {
  const LOST = '景點已更換，這段備註沒有存到。';
  const swapped = (note = '新景點的備註', poiId = 12) => {
    server = [{ ...stop(), stopPois: [{ poiId, sortOrder: 1, name: '玉陵', type: 'attraction', note, version: 1 }], note, displayTitle: '玉陵' }, other];
  };
  const lost = () => screen.queryByRole('textbox', { name: '沒有存到的備註' }) as HTMLTextAreaElement | null;

  it('離開後才換掉：回去時說明原因、顯示原文，不寫到新的景點', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    open();
    editNote('改走小路');
    await leave();
    swapped();
    await back();
    expect(screen.getByRole('alert').textContent).toBe(LOST);
    expect(lost()!.value).toBe('改走小路');
    expect(lost()!.readOnly).toBe(true);
    expect(noteInput()).toBeNull();
    expect(screen.getByTestId('timeline-rail-toggle-1').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('新景點的備註');
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(1);

    await leave(); await home();
    expect(lost()!.value).toBe('改走小路');
    await press('放棄修改');
    expect(lost()).toBeNull();
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
  });

  it('可以複製原文；不能複製時說明，原文還在', async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    open();
    editNote('改走小路');
    await leave();
    swapped();
    await back();
    await press('複製備註');
    expect(writeText).toHaveBeenCalledWith('改走小路');
    await notice('已複製備註');
    writeText.mockRejectedValueOnce(new Error('denied'));
    await press('複製備註');
    await notice('無法複製，請選取文字自行複製');
    expect(lost()!.value).toBe('改走小路');
  });

  it('新景點的備註也沒存到：兩段都在', async () => {
    mutations.updateEntryPoi.mockImplementation(() => fail(500));
    open();
    editNote('舊景點的');
    await leave();
    swapped();
    await home();
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    fireEvent.change(noteInput()!, { target: { value: '新景點的' } });
    await leave();
    await home();
    expect(lost()!.value).toBe('舊景點的');
    expect(noteInput()!.value).toBe('新景點的');
    expect(screen.getByTestId('timeline-rail-toggle-1').getAttribute('aria-expanded')).toBe('true');
  });

  it.each([['等待自動儲存', false], ['正在送出', true]])('%s時景點被換掉、放棄修改後又換回原本的景點：不送出已放棄的內容', async (_when, sending) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const reply = later();
    if (sending) mutations.updateEntryPoi.mockImplementationOnce(() => reply.reply);
    const original = server;
    open();
    editNote('寫到一半');
    if (sending) await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    const sent = mutations.updateEntryPoi.mock.calls.length;
    expect(sent).toBe(sending ? 1 : 0);
    swapped();
    await act(async () => show(server));
    if (sending) await reply.fail();
    await press('放棄修改');
    server = original;
    await act(async () => show(server));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(sent);
    expect(lost()).toBeNull();
    expect(noteInput()).toBeNull();
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('先看正殿');
  });

  it('正在寫的時候畫面載入新的景點：輸入改放在旁邊，不送到新的景點', async () => {
    mutations.updateEntryPoi.mockImplementation(() => fail(404));
    open();
    editNote('寫到一半');
    swapped();
    await act(async () => show(server));
    expect(lost()!.value).toBe('寫到一半');
    expect(noteInput()).toBeNull();
    expect(mutations.updateEntryPoi.mock.calls.filter((c) => c[3] === 12)).toEqual([]);

    await leave();
    await notice('「首里城」的備註沒有存到，輸入的內容還在。景點已更換。');
    await press('回去處理');
    expect(lost()!.value).toBe('寫到一半');
    await press('放棄修改');
    expect(screen.queryByText(/沒有存到/)).toBeNull();
  });

  it('舊景點的備註晚點才存好：新景點剛寫的直接自動儲存，不多問', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const reply = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => reply.reply);
    open();
    editNote('甲');
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    swapped();
    await act(async () => show(server));
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    fireEvent.change(noteInput()!, { target: { value: '新寫' } });
    await reply.save(4);
    expect(screen.queryByText(/協作者也修改了/)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 12, { note: '新寫', expectedVersion: 1 });
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(2);
    expect(noteInput()!.value).toBe('新寫');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('只是打開編輯、沒有改過：換景點後直接關閉', async () => {
    open();
    fireEvent.click(screen.getByTestId('timeline-rail-row-1'));
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    swapped();
    await act(async () => show(server));
    expect(noteInput()).toBeNull();
    expect(lost()).toBeNull();
  });

  it('存檔時才知道景點換了：不說停留點被刪除，回去拿得到原文', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(404));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 1, version: 4, master: { poiId: 12, note: null, version: 1 } }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    open();
    editNote('改走小路');
    await leave();
    await notice('「首里城」的備註沒有存到，輸入的內容還在。景點已更換。');
    swapped();
    await back();
    expect(lost()!.value).toBe('改走小路');
  });
});

describe('備註存檔說找不到停留點，再去確認原因', () => {
  it.each([
    ['斷線', () => vi.fn(async () => { throw new TypeError('Failed to fetch'); }), '目前無法連線，請檢查網路後再試。'],
    ['伺服器錯誤', () => answer(500, { error: { code: 'SYS_INTERNAL' } }), '可以再試一次。'],
    ['停留點和景點都還在', () => answer(200, { id: 1, version: 3, master: { poiId: 11, note: '先看正殿', version: 3 } }), '可以再試一次。'],
  ])('%s：不當成已刪除，內容留著可以再試', async (_what, lookup, reason) => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(404));
    vi.stubGlobal('fetch', lookup());
    open();
    editNote('改走小路');
    await leave();
    await notice(`「首里城」的備註沒有存到，輸入的內容還在。${reason}`);
    await back();
    expect(noteInput()!.value).toBe('改走小路');
    await press('重試');
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(2);
    expect(noteInput()).toBeNull();
  });

  it('還在編輯時確認不到原因，離開後內容也留著', async () => {
    mutations.updateEntryPoi.mockImplementation(() => fail(404));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    open();
    editNote('改走小路');
    await press('完成');
    expect((await screen.findByRole('alert')).textContent).toBe('備註沒有存到，輸入的內容還在。目前無法連線，請檢查網路後再試。');
    await leave();
    await notice('「首里城」的備註沒有存到，輸入的內容還在。目前無法連線，請檢查網路後再試。');
    await home();
    expect(noteInput()!.value).toBe('改走小路');
  });
});

describe('在卡片上直接存檔時旅伴改過', () => {
  it.each(['存失敗', '存好'])('時間：儲存中畫面載入旅伴更新的內容，較舊的結果（%s）不蓋掉它', async (result) => {
    const second = later();
    mutations.updateEntry.mockImplementationOnce(() => fail(409, 'STALE_ENTRY')).mockImplementationOnce(() => second.reply);
    open();
    editTime();
    theirs({ startTime: '08:00' });
    await press('完成');
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(2));
    await act(async () => show([stop({ version: 11, startTime: '08:00', endTime: '12:00' }), other]));
    if (result === '存好') await second.save(10); else await second.fail();
    expect(chip().textContent).toBe('08:00–12:00');
    if (result === '存失敗') expect(screen.getByRole('alert').textContent).toContain('協作者也修改了結束時間。');
    expect(mutations.updateEntry).toHaveBeenCalledTimes(2);
  });

  it('備註：儲存中畫面載入旅伴更新的內容，較舊的結果不蓋掉它', async () => {
    const second = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(409, 'STALE_ENTRY')).mockImplementationOnce(() => second.reply);
    open();
    editNote('我的');
    theirs({});
    await press('完成');
    await waitFor(() => expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(2));
    await act(async () => show([stop({ version: 11 }, '旅伴的', 11), other]));
    await second.fail();
    expect(noteInput()!.value).toBe('我的');
    expect(screen.getByRole('alert').textContent).toContain('協作者也修改了備註。');
  });

  it('改了別的欄位：以最新版本存我的，不用問', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    open();
    editTime();
    theirs({ startTime: '08:00' });
    await press('完成');
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(2));
    expect(mutations.updateEntry.mock.lastCall![3]).toEqual({ end_time: '11:15', expectedVersion: 9 });
    expect(editor()).toBeNull();
    expect(chip().textContent).toBe('08:00–11:15');
  });

  it('改了同一欄：保留輸入、先問；繼續編輯不會送，放棄就是對方的', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    open();
    editTime();
    theirs({ endTime: '12:00' });
    await press('完成');
    expect(screen.getByRole('alert').textContent).toContain('協作者也修改了結束時間。');
    expect(screen.getByRole('button', { name: '11:15，結束時間' })).toBeTruthy();
    await press('完成');
    expect(screen.getByText('保留你的版本？')).toBeTruthy();
    await press('繼續編輯');
    expect(mutations.updateEntry).toHaveBeenCalledTimes(1);
    await press('放棄修改');
    expect(chip().textContent).toBe('09:00–12:00');
  });

  it('編輯途中畫面已經載入旅伴的時間：存檔前先問', async () => {
    open();
    editTime();
    act(() => show([stop({ endTime: '12:00', version: 4 }), other]));
    expect(screen.getByRole('alert').textContent).toContain('協作者也修改了結束時間。');
    fireEvent.mouseDown(document.body);
    await press('完成');
    expect(mutations.updateEntry).not.toHaveBeenCalled();
    await press('保留我的版本');
    expect(mutations.updateEntry.mock.lastCall![3]).toEqual({ end_time: '11:15', expectedVersion: 4 });
  });

  it.each([['時間', editTime, '結束時間'], ['備註', () => editNote('我的'), '備註']] as const)('編輯途中畫面已經載入旅伴的%s就離開：不蓋掉，回去後先問', async (what, edit, label) => {
    open();
    edit();
    server = [stop({ endTime: '12:00', version: 4 }, '對方的', 4), other];
    act(() => show(server));
    await leave();
    await notice(`「首里城」的${what}沒有存到，輸入的內容還在。協作者也修改了${label}。`);
    expect(mutations.updateEntry).not.toHaveBeenCalled();
    expect(mutations.updateEntryPoi).not.toHaveBeenCalled();
    await back();
    expect(screen.getByRole('alert').textContent).toContain(`協作者也修改了${label}。`);
  });

  it('旅伴改了開始時間，合起來早於開始：不送出，請我修正', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    open();
    editTime();
    theirs({ startTime: '11:30', endTime: '10:30' });
    await press('完成');
    expect(mutations.updateEntry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('結束時間要晚於開始時間。');
  });

  it('讀不到最新內容：說明原因，輸入還在', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    open();
    editTime();
    await press('完成');
    expect((await screen.findByRole('alert')).textContent).toBe('時間沒有存到，輸入的內容還在。協作者更新了此停留點。');
  });

  it('剛存好就再改：用回傳的新版本', async () => {
    mutations.updateEntry.mockImplementation(() => ok(4));
    mutations.updateEntryPoi.mockImplementation(() => ok(8));
    open();
    editTime();
    await press('完成');
    fireEvent.click(chip());
    pick('結束', '11', '30');
    await press('完成');
    expect(mutations.updateEntry.mock.lastCall![3]).toEqual({ end_time: '11:30', expectedVersion: 4 });

    editNote('一');
    await press('完成');
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    fireEvent.change(noteInput()!, { target: { value: '二' } });
    await press('完成');
    expect(mutations.updateEntryPoi.mock.lastCall![4]).toEqual({ note: '二', expectedVersion: 8 });
  });

  it('備註：旅伴改了同一則就先問，改的是訂位就直接存', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    open();
    editNote('我的');
    theirs({});
    await press('完成');
    expect(mutations.updateEntryPoi.mock.lastCall![4]).toEqual({ note: '我的', expectedVersion: 9 });
    expect(noteInput()).toBeNull();

    mutations.updateEntryPoi.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    fireEvent.change(noteInput()!, { target: { value: '再改' } });
    theirs({ note: '對方的' }, 12);
    await press('完成');
    expect(screen.getByRole('alert').textContent).toContain('協作者也修改了備註。');
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(3);
    await press('完成');
    await press('保留我的版本');
    expect(mutations.updateEntryPoi.mock.lastCall![4]).toEqual({ note: '再改', expectedVersion: 12 });
  });
});
