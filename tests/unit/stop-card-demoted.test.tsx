import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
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

const STOP: TimelineEntryData = {
  id: 1, version: 3, startTime: '09:00', endTime: '10:30', displayTitle: '首里城', note: '先看正殿',
  stopPois: [{ poiId: 11, sortOrder: 1, name: '首里城', type: 'attraction', note: '先看正殿', version: 3 }],
};
const NOTE_REFUSED = '備註沒有存到，輸入的內容還在。你沒有編輯這趟行程的權限。';
const TIME_REFUSED = '時間沒有存到，輸入的內容還在。你沒有編輯這趟行程的權限。';

let setRole: (canEdit: boolean) => void;
let setEvents: (events: TimelineEntryData[]) => void;
let router: ReturnType<typeof createMemoryRouter>;
let writeText: ReturnType<typeof vi.fn>;

function Timeline() {
  const [canEdit, setCanEdit] = useState(true);
  const [events, set] = useState([STOP]);
  setRole = setCanEdit;
  setEvents = set;
  return (
    <TripIdContext.Provider value="t1">
      <EntryEditAccessContext.Provider value={canEdit}><TimelineRail events={events} dayId={1} /></EntryEditAccessContext.Provider>
    </TripIdContext.Provider>
  );
}
const open = () => {
  router = createMemoryRouter([{ path: '/', element: <Timeline /> }, { path: '/map', element: <p>地圖頁</p> }]);
  render(<><ToastContainer /><RouterProvider router={router} /></>);
};
const demote = () => act(async () => setRole(false));
const leave = () => act(async () => { await router.navigate('/map'); });
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const noteInput = () => screen.queryByRole('textbox', { name: '備註' }) as HTMLTextAreaElement | null;
const openNote = () => {
  fireEvent.click(screen.getByTestId('timeline-rail-row-1'));
  fireEvent.click(screen.getByTestId('timeline-rail-note-value-1'));
};
const writeNote = () => {
  openNote();
  fireEvent.change(noteInput()!, { target: { value: '我寫的' } });
};
const openTime = () => fireEvent.click(screen.getByTestId('timeline-rail-time-chip-1'));
const editTime = () => {
  openTime();
  fireEvent.click(screen.getByRole('button', { name: /，結束時間$/ }));
  fireEvent.click(document.querySelector<HTMLElement>('[data-h="11"]')!);
  fireEvent.click(document.querySelector<HTMLElement>('[data-m="15"]')!);
};
const timeEditor = () => screen.queryByRole('group', { name: '起訖時間' });
const dialog = () => screen.queryByRole('alertdialog');

beforeEach(() => {
  unsavedEdits.clear();
  resetToasts();
  Object.values(mutations).forEach((m) => { m.mockReset(); m.mockImplementation(async () => ({ ok: true, data: {}, recompute: Promise.resolve(true) })); });
  writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('備註寫到一半被改成只能檢視', () => {
  it('原文留在畫面上、說明原因，不能再改，可以複製或放棄；不送出', async () => {
    vi.useFakeTimers();
    open();
    writeNote();
    await demote();
    expect(noteInput()!.value).toBe('我寫的');
    expect(noteInput()!.readOnly).toBe(true);
    expect(screen.getByText(NOTE_REFUSED)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /重試|完成/ })).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    fireEvent.keyDown(noteInput()!, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('timeline-rail-row-1'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(noteInput()!.value).toBe('我寫的');
    expect(screen.getByText(NOTE_REFUSED)).toBeTruthy();
    expect(mutations.updateEntryPoi).not.toHaveBeenCalled();
    await press('複製');
    expect(writeText).toHaveBeenCalledWith('我寫的');
    await press('放棄修改');
    expect(noteInput()).toBeNull();
    expect(screen.queryByText(/沒有存到/)).toBeNull();
  });

  it('存檔被拒的說明，在權限更新後還在', async () => {
    mutations.updateEntryPoi.mockResolvedValue({ ok: false, status: 403, message: '' });
    open();
    writeNote();
    await press('完成');
    expect(screen.getByText(NOTE_REFUSED)).toBeTruthy();
    await demote();
    expect(screen.getByText(NOTE_REFUSED)).toBeTruthy();
    expect(noteInput()!.value).toBe('我寫的');
  });

  it('離開前先問：取消就留下；複製並離開後不再問，也不另外通知', async () => {
    open();
    writeNote();
    await demote();
    await leave();
    expect(dialog()!.textContent).toContain('你沒有編輯這趟行程的權限，無法儲存');
    await press('取消');
    expect(noteInput()!.value).toBe('我寫的');
    await leave();
    await press('複製並離開');
    expect(writeText).toHaveBeenCalledWith('我寫的');
    expect(screen.getByText('地圖頁')).toBeTruthy();
    expect(dialog()).toBeNull();
    expect(screen.queryByText(/沒有存到/)).toBeNull();
    expect(mutations.updateEntryPoi).not.toHaveBeenCalled();
    await act(async () => { await router.navigate('/'); });
    expect(noteInput()).toBeNull();
    await leave();
    expect(dialog()).toBeNull();
    expect(screen.getByText('地圖頁')).toBeTruthy();
  });

  it('捨棄就離開；複製不了時留在原處，內容還在', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    open();
    writeNote();
    await demote();
    await leave();
    await press('複製並離開');
    expect(screen.queryByText('地圖頁')).toBeNull();
    expect(noteInput()!.value).toBe('我寫的');
    expect(screen.getByText('無法複製，請選取文字自行複製')).toBeTruthy();
    await press('捨棄變更');
    expect(screen.getByText('地圖頁')).toBeTruthy();
  });

  it('沒辦法先問就消失（停留點被移走）：說明原因並可以複製', async () => {
    open();
    writeNote();
    await demote();
    await act(async () => setEvents([]));
    expect(screen.getByText('「首里城」的備註沒有存到。你沒有編輯這趟行程的權限。')).toBeTruthy();
    await press('複製');
    expect(writeText).toHaveBeenCalledWith('我寫的');
  });

  it('登出或換帳號後，前一個人的備註不能再複製', async () => {
    open();
    writeNote();
    await demote();
    await act(async () => setEvents([]));
    expect(screen.getByRole('button', { name: '複製' })).toBeTruthy();
    act(() => unsavedEdits.clear());
    expect(screen.queryByRole('button', { name: '複製' })).toBeNull();
    expect(screen.queryByText(/備註沒有存到/)).toBeNull();
  });

  it('權限恢復後可以接著存', async () => {
    open();
    writeNote();
    await demote();
    await act(async () => setRole(true));
    expect(noteInput()!.readOnly).toBe(false);
    await press('完成');
    expect(mutations.updateEntryPoi).toHaveBeenCalledTimes(1);
    expect(noteInput()).toBeNull();
  });
});

describe('時間改到一半被改成只能檢視', () => {
  it('看得到改過的時間、不能再改，可以放棄；不送出', async () => {
    open();
    editTime();
    await demote();
    expect(screen.getByRole('button', { name: '11:15，結束時間' })).toBeDisabled();
    expect(document.querySelector('[data-h]')).toBeNull();
    expect(screen.getByText(TIME_REFUSED)).toBeTruthy();
    fireEvent.mouseDown(document.body);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(timeEditor()!, { key: 'Escape' });
    await act(async () => {});
    expect(timeEditor()).toBeTruthy();
    expect(screen.queryByRole('button', { name: /重試|完成/ })).toBeNull();
    expect(mutations.updateEntry).not.toHaveBeenCalled();
    await press('放棄修改');
    expect(timeEditor()).toBeNull();
    expect(screen.getByText('09:00–10:30')).toBeTruthy();
  });

  it('離開前先問，沒有文字可以複製；捨棄後不再問，也不另外通知', async () => {
    open();
    editTime();
    await demote();
    await leave();
    expect(dialog()!.textContent).toContain('你沒有編輯這趟行程的權限，無法儲存');
    expect(screen.queryByRole('button', { name: '複製並離開' })).toBeNull();
    await press('捨棄變更');
    expect(screen.getByText('地圖頁')).toBeTruthy();
    expect(dialog()).toBeNull();
    expect(screen.queryByText(/沒有存到/)).toBeNull();
    expect(mutations.updateEntry).not.toHaveBeenCalled();
  });

  it('按完成後才被改成只能檢視、存檔被拒：輸入留在畫面上', async () => {
    let finish!: (r: unknown) => void;
    mutations.updateEntry.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    open();
    editTime();
    await press('完成');
    await demote();
    await act(async () => finish({ ok: false, status: 403, message: '' }));
    expect(screen.getByRole('button', { name: '11:15，結束時間' })).toBeDisabled();
    expect(screen.getByText(TIME_REFUSED)).toBeTruthy();
  });
});

it('備註與時間都沒存：各自說明，離開只問一次', async () => {
  open();
  writeNote();
  await demote();
  await act(async () => setRole(true));
  mutations.updateEntryPoi.mockResolvedValue({ ok: false, status: 403, message: '' });
  editTime();
  await demote();
  expect(screen.getByText(NOTE_REFUSED)).toBeTruthy();
  expect(screen.getByText(TIME_REFUSED)).toBeTruthy();
  await leave();
  expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: '捨棄變更' })); });
  expect(screen.getByText('地圖頁')).toBeTruthy();
  expect(dialog()).toBeNull();
});

it.each([['備註', openNote], ['時間', openTime]])('只是打開%s、沒有改過：改成只能檢視時直接關閉，離開不問也不通知', async (_, start) => {
  open();
  start();
  await demote();
  expect(noteInput()).toBeNull();
  expect(timeEditor()).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  await leave();
  expect(dialog()).toBeNull();
  expect(screen.getByText('地圖頁')).toBeTruthy();
  expect(screen.queryByText(/沒有存到/)).toBeNull();
});
