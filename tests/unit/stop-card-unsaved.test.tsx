import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
let canEdit: boolean | null = true;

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

  it.each([
    ['時間', () => editTime(), () => mutations.updateEntry],
    ['備註', () => editNote('新帳號的備註'), () => mutations.updateEntryPoi],
  ])('頁面開著時換了帳號：新帳號改的%s沒存到，草稿與通知都在', async (what, change, save) => {
    unsavedEdits.setOwner('u1');
    open();
    act(() => unsavedEdits.setOwner('u2'));
    save().mockImplementationOnce(() => fail(500));
    change();
    await leave();
    await notice(`「首里城」的${what}沒有存到，輸入的內容還在。可以再試一次。`);
    expect(unsavedEdits.ofTrip('t1')).toHaveLength(1);
  });

  it('換帳號之前開始輸入、換帳號之後才離開：不留給新帳號', async () => {
    unsavedEdits.setOwner('u1');
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    open();
    editNote('前一個帳號的備註');
    act(() => unsavedEdits.setOwner('u2'));
    await leave();
    expect(screen.queryByText(/沒有存到/)).toBeNull();
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
  });

  describe.each([
    ['換成別的帳號', () => unsavedEdits.setOwner('u2')],
    ['登出', () => unsavedEdits.clear()],
    ['登出後同一個帳號再登入', () => { unsavedEdits.setOwner(null); unsavedEdits.setOwner('u1'); }],
  ])('時間軸開著時%s', (_, change) => {
    beforeEach(() => { vi.useFakeTimers(); unsavedEdits.setOwner('u1'); });
    const wait = () => act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    const nothingSent = () => {
      expect(mutations.updateEntry).not.toHaveBeenCalled();
      expect(mutations.updateEntryPoi).not.toHaveBeenCalled();
    };

    it.each([['時間', editTime], ['備註', () => editNote('前一個帳號的備註')]])('改到一半的%s不送出，也不留在畫面上', async (_what, edit) => {
      open();
      edit();
      act(change);
      expect(editor()).toBeNull();
      expect(noteInput()).toBeNull();
      await wait();
      await leave();
      await wait();
      nothingSent();
    });

    it.each([['時間', editTime], ['備註', () => editNote('前一個帳號的備註')]])('改了%s之後同時離開：不送出', async (_what, edit) => {
      open();
      edit();
      await act(async () => { change(); go('/map'); });
      await wait();
      nothingSent();
    });

    it('讀最新內容的途中發生：不再送第二次', async () => {
      theirs({ note: '先看正殿' });
      const read = later();
      const latest = fetch;
      vi.stubGlobal('fetch', vi.fn(async (...args: Parameters<typeof fetch>) => { await read.reply; return latest(...args); }));
      mutations.updateEntry.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
      open();
      editTime();
      await press('完成');
      expect(mutations.updateEntry).toHaveBeenCalledTimes(1);
      act(change);
      await read.save(9);
      await wait();
      expect(mutations.updateEntry).toHaveBeenCalledTimes(1);
      expect(editor()).toBeNull();
    });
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

  it('離開後才被改成只能檢視：回去看得到改過的時間，不能存，可以放棄', async () => {
    mutations.updateEntry.mockImplementationOnce(() => fail(500));
    open();
    editTime();
    await leave();
    canEdit = false;
    await back();
    expect(editor()!.textContent).toContain('11:15');
    expect(screen.getByRole('alert').textContent).toBe('時間沒有存到，輸入的內容還在。你沒有編輯這趟行程的權限。');
    expect(screen.queryByRole('button', { name: /^(完成|重試)$/ })).toBeNull();
    await press('放棄修改');
    expect(editor()).toBeNull();
    expect(unsavedEdits.any()).toBe(false);
    expect(mutations.updateEntry).toHaveBeenCalledTimes(1);
  });

  it('權限還在載入：先不取走草稿，載入後才帶回來', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    open();
    editNote('改走小路');
    await leave();
    canEdit = null;
    await home();
    expect(noteInput()).toBeNull();
    expect(unsavedEdits.count()).toBe(1);
    canEdit = true;
    await act(async () => show([...server]));
    expect(noteInput()!.value).toBe('改走小路');
    expect(noteInput()!.readOnly).toBe(false);
  });

  it('離開後才被改成只能檢視：回去看得到沒存到的備註，可以複製，不能再改', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    open();
    editNote('改走小路');
    await leave();
    canEdit = false;
    await back();
    expect(noteInput()!.value).toBe('改走小路');
    expect(noteInput()!.readOnly).toBe(true);
    await press('複製');
    expect(writeText).toHaveBeenCalledWith('改走小路');
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(1);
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
  const LOST = '這個停留點已換成「玉陵」。你寫給「首里城」的備註還在，沒有存到。';
  const stopAt = (poiId: number, name: string, note: string, version = 1): TimelineEntryData => ({
    ...stop(), stopPois: [{ poiId, sortOrder: 1, name, type: 'attraction', note, version }], note, displayTitle: name,
  });
  const swapped = (note = '新景點的備註', poiId = 12, name = '玉陵') => { server = [stopAt(poiId, name, note), other]; };
  const section = () => screen.queryByTestId('timeline-rail-note-replaced-1');
  const lost = () => section()?.querySelector('textarea') ?? null;
  const type = (value: string) => fireEvent.change(lost()!, { target: { value } });
  const message = () => screen.getByTestId('timeline-rail-note-replaced-error-1').textContent;
  const dialog = () => screen.queryByRole('alertdialog');
  const confirm = (name: string) => act(async () => { fireEvent.click(within(dialog()!).getByRole('button', { name })); });
  const saveHere = (name = '玉陵') => press(`存到${name}`);
  const discard = async () => { await act(async () => { fireEvent.click(within(section()!).getByRole('button', { name: '放棄修改' })); }); await confirm('放棄修改'); };
  const refreshed = () => act(async () => show(server));
  const toNew = () => mutations.updateEntryPoi.mock.calls.filter((c) => c[3] === 12);
  const writeThenSwap = async (note?: string) => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    open();
    editNote('改走小路');
    await leave();
    swapped(note);
    await home();
  };

  it('離開後才換掉：回去只有一個編輯區，內容是原文、說明在框的下方', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    open();
    editNote('改走小路');
    await leave();
    swapped();
    await back();
    expect(message()).toBe(LOST);
    expect(lost()!.value).toBe('改走小路');
    expect(lost()!.readOnly).toBe(false);
    expect(lost()!.compareDocumentPosition(screen.getByTestId('timeline-rail-note-replaced-error-1')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.queryByTestId('timeline-rail-note-value-1')).toBeNull();
    expect(screen.queryByRole('button', { name: '複製備註' })).toBeNull();
    expect(screen.getByTestId('timeline-rail-toggle-1').getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    expect(toNew()).toEqual([]);
  });

  it('換掉後又被改成只能檢視：內容可以複製，不能改也不能存', async () => {
    canEdit = true;
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(500));
    open();
    editNote('改走小路');
    await leave();
    swapped();
    canEdit = false;
    await home();
    expect(lost()!.value).toBe('改走小路');
    expect(lost()!.readOnly).toBe(true);
    expect(message()).toBe(`${LOST}你沒有編輯這趟行程的權限。`);
    expect(within(section()!).queryByRole('button', { name: /^存到/ })).toBeNull();
    expect(within(section()!).getByRole('button', { name: '複製' })).toBeTruthy();
  });

  it('放棄修改先確認；放棄後顯示新景點自己的備註', async () => {
    await writeThenSwap();
    await press('放棄修改');
    expect(dialog()!.textContent).toContain('首里城');
    await confirm('繼續編輯');
    expect(lost()!.value).toBe('改走小路');
    await discard();
    expect(section()).toBeNull();
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('新景點的備註');
    expect(document.activeElement).toBe(screen.getByTestId('timeline-rail-note-value-1'));
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
    expect(toNew()).toEqual([]);
  });

  it('可以繼續修改；按下之前不會自動存到新景點，離開再回來也是改過的內容', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await writeThenSwap('');
    type('改走小路，傍晚回來');
    fireEvent.blur(lost()!);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(1);
    await leave(); await home();
    expect(lost()!.value).toBe('改走小路，傍晚回來');
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(1);
  });

  it('新景點沒有備註：直接存，帶版本', async () => {
    await writeThenSwap('');
    type('改走小路，傍晚回來');
    await saveHere();
    expect(dialog()).toBeNull();
    expect(toNew()).toEqual([['t1', 1, null, 12, { note: '改走小路，傍晚回來', expectedVersion: 1 }]]);
    expect(section()).toBeNull();
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('改走小路，傍晚回來');
    expect(unsavedEdits.ofTrip('t1')).toEqual([]);
  });

  it('新景點原本有備註：先顯示原內容並詢問，同意才取代', async () => {
    await writeThenSwap();
    await saveHere();
    expect(dialog()!.textContent).toContain('新景點的備註');
    expect(toNew()).toEqual([]);
    await confirm('繼續編輯');
    expect(lost()!.value).toBe('改走小路');
    await saveHere();
    await confirm('取代');
    expect(toNew()).toEqual([['t1', 1, null, 12, { note: '改走小路', expectedVersion: 1 }]]);
    expect(section()).toBeNull();
  });

  it.each([['', '沒有備註'], ['新景點的備註', '有備註']])('旅伴剛改過新景點的備註（原本%s%s）：先顯示對方的內容再問一次', async (note) => {
    await writeThenSwap(note);
    vi.stubGlobal('fetch', answer(200, { id: 1, version: 5, master: { poiId: 12, note: '旅伴剛寫的', version: 6 } }));
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    await saveHere();
    if (note) await confirm('取代');
    expect(toNew()).toHaveLength(1);
    expect(dialog()!.textContent).toContain('旅伴剛寫的');
    await confirm('取代');
    expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 12, { note: '改走小路', expectedVersion: 6 });
    expect(section()).toBeNull();
  });

  it('旅伴剛清空新景點的備註：說明後再問一次', async () => {
    await writeThenSwap();
    vi.stubGlobal('fetch', answer(200, { id: 1, version: 5, master: { poiId: 12, note: null, version: 6 } }));
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(409, 'STALE_ENTRY'));
    await saveHere();
    await confirm('取代');
    expect(dialog()!.textContent).toContain('旅伴剛清空');
    await confirm('存檔');
    expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 12, { note: '改走小路', expectedVersion: 6 });
  });

  it('存到新景點失敗：說明原因、內容還在，可以再按一次', async () => {
    await writeThenSwap('');
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(0));
    await saveHere();
    expect(message()).toBe(`${LOST}目前無法連線，請檢查網路後再試。`);
    expect(lost()!.value).toBe('改走小路');
    await saveHere();
    expect(section()).toBeNull();
  });

  it.each([['存失敗', true], ['存好', false]])('存到新景點途中離開，%s才通知', async (_what, fails) => {
    await writeThenSwap('');
    const reply = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => reply.reply);
    await saveHere();
    await leave();
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    await (fails ? reply.fail() : reply.save(2));
    expect(!!screen.queryByText('「首里城」的備註沒有存到，輸入的內容還在。景點已更換。')).toBe(fails);
    expect(unsavedEdits.any()).toBe(fails);
  });

  it('存檔途中又繼續打字：後來打的字還在', async () => {
    await writeThenSwap('');
    const reply = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => reply.reply);
    await saveHere();
    type('改走小路，再補一句');
    await reply.save(2);
    expect(lost()!.value).toBe('改走小路，再補一句');
    await saveHere();
    expect(dialog()!.textContent).toContain('改走小路');
    await confirm('取代');
    expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 12, { note: '改走小路，再補一句', expectedVersion: 2 });
  });

  it('內容清空就不能存到新景點', async () => {
    await writeThenSwap();
    type('  ');
    expect((screen.getByRole('button', { name: '存到玉陵' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('查不到舊景點的名稱、新舊同名：改用概括說法', async () => {
    unsavedEdits.keep({ tripId: 't1', entryId: 1, field: 'note', poiId: 11, base: { note: '' }, mine: { note: '甲' }, turns: { note: unsavedEdits.nextTurn() }, failure: { kind: 'retry' } }, () => () => undefined);
    swapped('');
    open();
    expect(message()).toBe('這個停留點已換成「玉陵」。你寫給原本景點的備註還在，沒有存到。');
    act(() => unsavedEdits.clear());
    unsavedEdits.keep({ tripId: 't1', entryId: 1, field: 'note', poiId: 11, name: '玉陵', base: { note: '' }, mine: { note: '甲' }, turns: { note: unsavedEdits.nextTurn() }, failure: { kind: 'retry' } }, () => () => undefined);
    await refreshed();
    expect(message()).toBe('這個停留點已換成「玉陵」。你寫給原本景點的備註還在，沒有存到。');
  });

  it('景點換回原本的：把改過的原文帶回，可以再存', async () => {
    await writeThenSwap();
    type('改走小路，傍晚回來');
    server = [stop(), other];
    await refreshed();
    expect(section()).toBeNull();
    expect(noteInput()!.value).toBe('改走小路，傍晚回來');
    await press('重試');
    expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 11, { note: '改走小路，傍晚回來', expectedVersion: 3 });
  });

  it('新景點的備註也沒存到：先處理新景點的，處理完再顯示舊的，兩份都在', async () => {
    mutations.updateEntryPoi.mockImplementation(() => fail(500));
    open();
    editNote('舊景點的');
    unsavedEdits.keep({ tripId: 't1', entryId: 1, field: 'note', poiId: 12, name: '玉陵', base: { note: '新景點的備註' }, mine: { note: '新景點的' }, turns: { note: unsavedEdits.nextTurn() }, failure: { kind: 'retry' } }, () => () => undefined);
    await leave();
    swapped();
    await home();
    expect(noteInput()!.value).toBe('新景點的');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    mutations.updateEntryPoi.mockImplementation(() => ok(2));
    await press('重試');
    expect(noteInput()).toBeNull();
    expect(lost()!.value).toBe('舊景點的');
    await saveHere();
    expect(dialog()!.textContent).toContain('新景點的');
  });

  it('已在新景點的備註打字時舊的才失敗：先留在正在寫的，存好後再顯示舊的', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const reply = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => reply.reply);
    open();
    editNote('舊景點的');
    await leave();
    swapped('');
    await home();
    fireEvent.click(screen.getByTestId('timeline-rail-row-1'));
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    fireEvent.change(noteInput()!, { target: { value: '新景點的' } });
    await reply.fail();
    expect(noteInput()!.value).toBe('新景點的');
    expect(section()).toBeNull();
    await press('完成');
    expect(toNew()).toEqual([['t1', 1, null, 12, { note: '新景點的', expectedVersion: 1 }]]);
    expect(lost()!.value).toBe('舊景點的');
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
    await refreshed();
    if (sending) await reply.fail();
    await discard();
    server = original;
    await refreshed();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(sent);
    expect(section()).toBeNull();
    expect(noteInput()).toBeNull();
    expect(screen.getByTestId('timeline-rail-note-value-1').textContent).toContain('先看正殿');
  });

  it('正在寫的時候畫面載入新的景點：在原處說明、不另外通知；離開到別頁才通知', async () => {
    mutations.updateEntryPoi.mockImplementation(() => fail(404));
    open();
    editNote('寫到一半');
    swapped();
    await refreshed();
    expect(lost()!.value).toBe('寫到一半');
    expect(noteInput()).toBeNull();
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    fireEvent.click(screen.getByTestId('timeline-rail-toggle-1'));
    expect(section()!.closest('[hidden]')).toBeNull();
    expect(screen.queryByRole('button', { name: '回去處理' })).toBeNull();
    expect(toNew()).toEqual([]);

    await leave();
    await notice('「首里城」的備註沒有存到，輸入的內容還在。景點已更換。');
    expect(screen.getAllByRole('button', { name: '回去處理' })).toHaveLength(1);
    await press('回去處理');
    expect(lost()!.value).toBe('寫到一半');
    await discard();
    expect(screen.queryByText(/沒有存到/)).toBeNull();
    await leave();
    expect(screen.queryByText(/沒有存到/)).toBeNull();
  });

  it('舊景點的備註晚點才存好：新景點剛寫的直接自動儲存，不多問', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const reply = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => reply.reply);
    open();
    editNote('甲');
    await leave();
    swapped();
    await home();
    fireEvent.click(screen.getByTestId('timeline-rail-row-1'));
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

  it('正在存的時候畫面載入新的景點，舊的隨後存好：說明收掉，新景點的備註照常自動儲存', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const reply = later();
    mutations.updateEntryPoi.mockImplementationOnce(() => reply.reply);
    open();
    editNote('甲');
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    swapped();
    await refreshed();
    expect(lost()!.value).toBe('甲');
    await reply.save(4);
    expect(section()).toBeNull();
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    fireEvent.change(noteInput()!, { target: { value: '新寫' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(mutations.updateEntryPoi).toHaveBeenLastCalledWith('t1', 1, null, 12, { note: '新寫', expectedVersion: 1 });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('只是打開編輯、沒有改過：換景點後直接關閉', async () => {
    open();
    fireEvent.click(screen.getByTestId('timeline-rail-row-1'));
    fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
    swapped();
    await refreshed();
    expect(noteInput()).toBeNull();
    expect(section()).toBeNull();
  });

  it('存檔時才知道景點換了：不說停留點被刪除，回去拿得到原文', async () => {
    mutations.updateEntryPoi.mockImplementationOnce(() => fail(404));
    vi.stubGlobal('fetch', answer(200, { id: 1, version: 4, master: { poiId: 12, note: null, version: 1 } }));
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
