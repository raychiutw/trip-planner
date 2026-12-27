/** 行程筆記：五類總覽、該類清單，以及在視窗裡新增、編輯、刪除（#1919）。 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axe from 'axe-core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import TripNotesPage from '../../src/pages/TripNotesPage';
import { TripContext } from '../../src/contexts/TripContext';
import { ApiError } from '../../src/lib/errors';
import { getOfflineQueue } from '../../src/lib/offline';
import { getToasts, resetToasts } from '../../src/lib/toastBus';

const apiFetchMock = vi.fn();
vi.mock('../../src/lib/apiClient', () => ({ apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init) }));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ ready: true }) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'u1', email: 'u@test' } }) }));
const myTripsMock = vi.fn();
vi.mock('../../src/hooks/useMyTrips', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/hooks/useMyTrips')>()),
  useMyTrips: () => myTripsMock(),
}));
vi.mock('../../src/components/shell/AppShell', () => ({
  default: ({ main, sheet }: { main: React.ReactNode; sheet?: React.ReactNode }) => <div data-testid="app-shell" data-has-sheet={!!sheet}>{main}</div>,
}));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

const HUMAN = { origin: 'human', managedBy: 'human', botName: null, botWrittenAt: null, version: 3 };
const BOT = { origin: 'ai', managedBy: 'ai', botName: 'MuseBot', botWrittenAt: '2026-12-10 04:00:00', version: 5 };
const FLIGHT = { id: 1, sortOrder: 0, airline: '全日空', flightNo: 'NH1863', cabinClass: '經濟艙', departAirport: '東京羽田', arriveAirport: '那霸', departAt: '2026-07-01T08:20', arriveAt: '2026-07-01T11:00', note: '', ...HUMAN };
const NOTES = {
  flights: [FLIGHT, { ...FLIGHT, id: 2, flightNo: 'NH1864', sortOrder: 1 }],
  lodgings: [],
  reservations: [{ id: 5, sortOrder: 0, kind: 'transport', title: '租車取車', reservedAt: '2026-07-01T10:30', partySize: 4, reservationNo: 'R-7788', phone: '', note: '那霸機場店', ...HUMAN }],
  pretripNotes: [
    { id: 7, sortOrder: 0, section: '證件', title: '帶駕照日文譯本', content: '正本和影本各一份', aiGenerated: 1, ...BOT },
    { id: 8, sortOrder: 1, section: '', title: '下載離線地圖', content: '', aiGenerated: 0, ...HUMAN, origin: 'ai' },
  ],
  emergencyContacts: [{ id: 9, sortOrder: 0, kind: 'police', name: '沖繩縣警察', relationship: '', phone: '1 1 0', email: '', aiGenerated: 0, ...HUMAN }],
};
const EMPTY = { flights: [], lodgings: [], reservations: [], pretripNotes: [], emergencyContacts: [] };

type Call = { method: string; path: string; body: Record<string, unknown> | undefined };
let writes: Call[];
let notes: typeof NOTES;
let onWrite: (call: Call) => unknown;

beforeEach(() => {
  writes = [];
  notes = structuredClone(NOTES);
  onWrite = ({ body }) => ({ id: 99, version: 1, ...body });
  resetToasts();
  myTripsMock.mockReturnValue({ trips: [{ tripId: 'trip-1', name: 't', role: 'member' }], status: 'ready' });
  apiFetchMock.mockReset();
  apiFetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') return structuredClone(notes);
    const call = { method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined };
    writes.push(call);
    return onWrite(call);
  });
});

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

function renderNotes(section = '', trip: { title?: string; name?: string } | null = null) {
  return render(
    <MemoryRouter initialEntries={[`/trip/trip-1/notes${section && `/${section}`}`]}>
      <TripContext.Provider value={{ trip, days: [{ date: '2027-03-05' }] } as never}>
        <Routes>
          <Route path="/trip/:tripId/notes/:section?" element={<TripNotesPage />} />
          <Route path="*" element={null} />
        </Routes>
      </TripContext.Provider>
      <Where />
    </MemoryRouter>,
  );
}

const reloadAfter = async (type: string) => {
  const reads = () => apiFetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === 'GET').length;
  const before = reads();
  await getOfflineQueue().setAccount('u1');
  const write = onWrite;
  onWrite = () => ({ id: 77, version: 1 });
  await act(async () => {
    await getOfflineQueue().enqueue({ type, method: 'PATCH', path: '/api/trips/trip-1/notes/flights/77', args: { tripId: 'trip-1', section: 'flights', rowId: 77 }, body: { note: 'x', expectedVersion: 0 }, base: { note: '' } });
    await getOfflineQueue().flush();
  });
  await waitFor(() => expect(reads()).toBeGreaterThan(before));
  await act(async () => {});
  await act(() => getOfflineQueue().logout());
  writes = [];
  onWrite = write;
};

const openRow = async (id: number) => fireEvent.click(await screen.findByTestId(`note-open-${id}`));
const type = (field: string, value: string) => fireEvent.change(screen.getByTestId(`note-field-${field}`), { target: { value } });
const submit = () => fireEvent.click(screen.getByTestId('note-submit'));
const sheetGone = () => waitFor(() => expect(screen.queryByTestId('note-sheet')).toBeNull());

describe('總覽', () => {
  it('五個方塊依序顯示數量與第一筆，沒有資料時寫「還沒有資料」', async () => {
    renderNotes();
    await screen.findByTestId('trip-notes-tile-flights');
    expect(screen.getAllByTestId(/^trip-notes-tile-/).map((el) => el.textContent)).toEqual([
      '2航班NH1863', '0住宿還沒有資料', '1預訂租車取車', '2行前須知帶駕照日文譯本', '1緊急聯絡沖繩縣警察',
    ]);
    expect(screen.queryByTestId('note-list')).toBeNull();
  });

  it('點方塊進到該類清單，返回回到總覽', async () => {
    renderNotes();
    fireEvent.click(await screen.findByTestId('trip-notes-tile-reservations'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('預訂');
    expect(screen.getByTestId('note-row-5')).toHaveTextContent('租車取車7/1 10:30 · 4 人 · 那霸機場店');
    expect(screen.getByTestId('where')).toHaveTextContent('/trip/trip-1/notes/reservations');
    fireEvent.click(screen.getByRole('button', { name: '返回行程筆記' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/\/notes$/));
  });

  it('不認得的類別回到總覽', async () => {
    renderNotes('whatever');
    expect(await screen.findByTestId('trip-notes-tile-flights')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/\/notes$/);
  });

  it('開在主區，不佔右欄', async () => {
    renderNotes();
    expect(screen.getByTestId('app-shell').dataset.hasSheet).toBe('false');
  });

  it('載入中與載入失敗，重試後恢復', async () => {
    apiFetchMock.mockRejectedValueOnce(new Error('NET_TIMEOUT'));
    renderNotes();
    expect(screen.getAllByTestId('trip-notes-skeleton')).toHaveLength(5);
    expect(await screen.findByTestId('alert-panel')).toHaveTextContent('無法載入行程筆記');
    fireEvent.click(screen.getByText('重試'));
    expect(await screen.findByTestId('trip-notes-tile-flights')).toBeInTheDocument();
  });

  it.each([
    [{ title: '2027圓夢之旅', name: '沖繩' }, '幫我整理『2027圓夢之旅』的行程筆記'],
    [{ title: '  ', name: '台南' }, '幫我整理『台南』的行程筆記'],
    [null, '幫我整理這個行程的筆記'],
  ])('請你的 Bot 處理：%o', async (trip, command) => {
    renderNotes('', trip);
    expect(await screen.findByTestId('ask-bot-command')).toHaveTextContent(command);
    expect(screen.getByRole('link', { name: '還沒接 Bot？' })).toHaveAttribute('href', '/bot');
  });
});

describe('清單', () => {
  it('Bot 維護的項目有標籤與來源，人工的沒有', async () => {
    renderNotes('pretrip');
    expect(await screen.findByTestId('note-row-7')).toHaveTextContent('Bot 維護由 MuseBot 產生於 2026/12/10');
    expect(screen.getByTestId('note-row-8')).toHaveTextContent(/^下載離線地圖$/);
  });

  it('緊急聯絡可以直接撥打，撥打鈕不包在編輯鈕裡', async () => {
    const { container } = renderNotes('emergency');
    const call = await screen.findByRole('link', { name: '撥打 沖繩縣警察' });
    expect(call).toHaveAttribute('href', 'tel:110');
    expect(call.closest('button')).toBeNull();
    const res = await axe.run(container, { runOnly: ['nested-interactive'] });
    expect(res.violations).toEqual([]);
  });

  it('空的類別寫出來並可以新增', async () => {
    renderNotes('lodgings');
    expect(await screen.findByTestId('trip-notes-empty')).toHaveTextContent('還沒有資料');
    fireEvent.click(screen.getByTestId('note-add-empty'));
    expect(screen.getByRole('dialog', { name: '新增住宿' })).toBeInTheDocument();
  });

  it('檢視成員只看得到內容：每個欄位都列出來，沒有新增、編輯、排序與 Bot', async () => {
    myTripsMock.mockReturnValue({ trips: [{ tripId: 'trip-1', name: 't', role: 'viewer' }], status: 'ready' });
    renderNotes('reservations');
    const row = await screen.findByTestId('note-row-5');
    expect(row).toHaveTextContent('預約編號：R-7788');
    expect(within(row).queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('note-add')).toBeNull();
    expect(screen.queryByTestId('note-add-row')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '返回行程筆記' }));
    await screen.findByTestId('trip-notes-tile-flights');
    expect(screen.queryByTestId('trip-notes-ask-bot')).toBeNull();
  });
});

describe('新增', () => {
  it('按 ✓ 才送出，一次帶完所有填的欄位，艙等也在', async () => {
    notes = EMPTY as never;
    renderNotes('flights');
    await screen.findByTestId('trip-notes-empty');
    fireEvent.click(screen.getByTestId('note-add'));
    expect(screen.getByTestId('note-submit')).toHaveAccessibleName('加入');
    expect(screen.getByTestId('note-submit')).toBeDisabled();
    type('airline', '全日空');
    type('cabinClass', '商務艙');
    fireEvent.blur(screen.getByTestId('note-field-cabinClass'));
    expect(writes).toEqual([]);
    submit();
    await sheetGone();
    expect(writes).toEqual([{ method: 'POST', path: '/trips/trip-1/notes/flights', body: { airline: '全日空', cabin_class: '商務艙' } }]);
  });

  it('月曆先翻到行程開始的月份；選了日期與時間合成一個值', async () => {
    renderNotes('reservations');
    await screen.findByTestId('note-row-5');
    fireEvent.click(screen.getByTestId('note-add-row'));
    type('title', '午餐');
    const date = screen.getByTestId('note-field-reservedAt-date');
    fireEvent.click(within(date).getByRole('button', { name: '選擇，預訂日期' }));
    expect(date).toHaveTextContent('2027 年 3 月');
    fireEvent.click(within(date).getByText('12'));
    submit();
    await sheetGone();
    expect(writes[0]!.body).toEqual({ kind: 'restaurant', party_size: 0, title: '午餐', reserved_at: '2027-03-12' });
  });
});

describe('編輯', () => {
  it('只送改過的欄位並帶版本，清單換成新的內容', async () => {
    onWrite = ({ body }) => ({ ...FLIGHT, cabinClass: body!.cabin_class, version: 4 });
    renderNotes('flights');
    await openRow(1);
    expect(screen.getByRole('dialog', { name: '編輯航班' })).toBeInTheDocument();
    expect(screen.getByTestId('note-field-cabinClass')).toHaveValue('經濟艙');
    type('cabinClass', '商務艙');
    submit();
    await sheetGone();
    expect(writes).toEqual([{ method: 'PATCH', path: '/trips/trip-1/notes/flights/1', body: { cabin_class: '商務艙', expectedVersion: 3 } }]);
    expect(screen.getByTestId('note-row-1')).toHaveTextContent('NH18637/1 08:20 出發 · 商務艙');
  });

  it('沒改就關閉不送出；改過按 ✕ 先問，點旁邊回到編輯，選捨棄才關', async () => {
    renderNotes('flights');
    await openRow(1);
    fireEvent.click(screen.getByTestId('note-sheet-cancel'));
    await sheetGone();

    await openRow(1);
    type('note', '靠窗');
    fireEvent.click(screen.getByTestId('note-sheet-cancel'));
    fireEvent.click(await screen.findByTestId('note-sheet-discard-scrim'));
    expect(screen.getByTestId('note-field-note')).toHaveValue('靠窗');
    fireEvent.click(screen.getByTestId('note-sheet-cancel'));
    fireEvent.click(await screen.findByTestId('note-sheet-discard'));
    await sheetGone();
    expect(writes).toEqual([]);
  });

  it('存不了時視窗與內容都留著', async () => {
    onWrite = () => { throw new Error('伺服器忙碌'); };
    renderNotes('flights');
    await openRow(1);
    type('note', '靠窗');
    submit();
    expect(await screen.findByTestId('note-sheet-error')).toHaveTextContent('沒有存到，輸入的內容還在。伺服器忙碌');
    expect(screen.getByTestId('note-field-note')).toHaveValue('靠窗');
    expect(screen.getByTestId('note-submit')).toBeEnabled();
  });

  it('旅伴先改過：保留輸入並說明，再按一次用新版本存', async () => {
    onWrite = ({ body }) => {
      if (body!.expectedVersion === 3) {
        notes.flights[0]!.version = 4;
        throw new ApiError('STALE_ENTRY', 409);
      }
      return { ...FLIGHT, note: '靠窗', version: 5 };
    };
    renderNotes('flights');
    await openRow(1);
    type('note', '靠窗');
    submit();
    expect(await screen.findByTestId('note-sheet-error')).toHaveTextContent('旅伴剛改過這一則');
    submit();
    await sheetGone();
    expect(writes.map((w) => w.body)).toEqual([{ note: '靠窗', expectedVersion: 3 }, { note: '靠窗', expectedVersion: 4 }]);
  });

  it('旅伴先改過，但讀不到最新內容：不說再按一次就會存', async () => {
    onWrite = () => {
      notes.flights = [];
      throw new ApiError('STALE_ENTRY', 409);
    };
    renderNotes('flights');
    await openRow(1);
    type('note', '靠窗');
    submit();
    expect(await screen.findByTestId('note-sheet-error')).toHaveTextContent('旅伴剛改過或刪掉這一則，現在讀不到最新內容。你輸入的內容還在，請稍後再試。');
  });

  it('編輯中畫面更新成旅伴的新內容：改到同一欄時仍先說明，不直接蓋掉', async () => {
    onWrite = ({ body }) => {
      if (body!.expectedVersion === 3) throw new ApiError('STALE_ENTRY', 409);
      return { ...FLIGHT, note: '靠窗', version: 5 };
    };
    renderNotes('flights');
    await openRow(1);
    type('note', '靠窗');
    notes.flights[0] = { ...FLIGHT, note: '旅伴的備註', version: 4 };
    await reloadAfter('note.update');
    submit();
    expect(await screen.findByTestId('note-sheet-error')).toHaveTextContent('旅伴剛改過這一則');
    submit();
    await sheetGone();
    expect(writes.map((w) => w.body)).toEqual([{ note: '靠窗', expectedVersion: 3 }, { note: '靠窗', expectedVersion: 4 }]);
  });

  it('編輯中畫面更新，但旅伴改的是別欄：直接用新版本存', async () => {
    renderNotes('flights');
    await openRow(1);
    type('note', '靠窗');
    notes.flights[0] = { ...FLIGHT, cabinClass: '商務艙', version: 4 };
    await reloadAfter('note.update');
    submit();
    await sheetGone();
    expect(writes.map((w) => w.body)).toEqual([{ note: '靠窗', expectedVersion: 4 }]);
  });

  it('離線改的筆記有衝突：清單換成雲端的內容，並可以檢視衝突', async () => {
    await getOfflineQueue().setAccount('u1');
    renderNotes('flights');
    await screen.findByTestId('note-open-1');
    expect(screen.queryByTestId('expense-conflicts-entry')).toBeNull();
    const change = { type: 'note.update', method: 'PATCH' as const, path: '/api/trips/trip-1/notes/flights/1', args: { tripId: 'trip-1', section: 'flights', rowId: 1 }, body: { flight_no: 'NH1', expectedVersion: 3 }, base: { flight_no: 'NH1863' } };
    notes.flights[0] = { ...FLIGHT, flightNo: 'NH9', version: 4 };
    onWrite = () => { throw new ApiError('STALE_ENTRY', 409); };
    await act(async () => {
      await getOfflineQueue().enqueue(change);
      await getOfflineQueue().flush();
    });
    expect(await screen.findByTestId('expense-conflicts-entry')).toHaveTextContent('1 筆同步衝突');
    expect(await screen.findByText('NH9')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '檢視' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/trip/trip-1/expense/conflicts');
    await act(() => getOfflineQueue().logout());
  });

  it('Bot 維護的項目打開時不改變；存了才轉成人工維護，舊的分類不會被清掉', async () => {
    onWrite = () => ({ ...NOTES.pretripNotes[0], title: '帶駕照', managedBy: 'human', version: 6 });
    renderNotes('pretrip');
    await openRow(7);
    expect(screen.queryByText('分類')).toBeNull();
    expect(screen.queryByTestId('note-return-to-bot')).toBeNull();
    expect(writes).toEqual([]);
    type('title', '帶駕照');
    submit();
    await sheetGone();
    expect(writes).toEqual([{ method: 'PATCH', path: '/trips/trip-1/notes/pretrip/7', body: { title: '帶駕照', expectedVersion: 5 } }]);
    expect(getToasts().map((t) => t.message)).toContain('已改為人工維護，Bot 不會覆蓋此項目');
  });

  it('人工維護的 Bot 項目可以交還；有未存內容時先停用', async () => {
    onWrite = () => ({ ...NOTES.pretripNotes[1], managedBy: 'ai', version: 4 });
    renderNotes('pretrip');
    await openRow(8);
    type('content', '那霸');
    expect(screen.getByTestId('note-return-to-bot')).toBeDisabled();
    type('content', '');
    fireEvent.click(screen.getByTestId('note-return-to-bot'));
    await sheetGone();
    expect(writes).toEqual([{ method: 'PATCH', path: '/trips/trip-1/notes/pretrip/8/maintenance', body: { managedBy: 'ai', expectedVersion: 3 } }]);
    expect(screen.getByTestId('note-row-8')).toHaveTextContent('Bot 維護');
  });
});

describe('刪除', () => {
  it('確認後才刪；取消留在編輯', async () => {
    renderNotes('flights');
    await openRow(1);
    fireEvent.click(screen.getByTestId('note-delete'));
    const confirm = screen.getByTestId('confirm-modal');
    expect(confirm).toHaveTextContent('刪除「NH1863」？');
    expect(confirm).toHaveTextContent('這則航班會永久刪除，無法復原。');
    fireEvent.click(within(confirm).getByRole('button', { name: '取消' }));
    expect(screen.getByTestId('note-sheet')).toBeInTheDocument();
    expect(writes).toEqual([]);

    fireEvent.click(screen.getByTestId('note-delete'));
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await sheetGone();
    expect(writes).toEqual([{ method: 'DELETE', path: '/trips/trip-1/notes/flights/1?expectedVersion=3', body: undefined }]);
    expect(screen.queryByTestId('note-row-1')).toBeNull();
    expect(screen.getByTestId('note-row-2')).toBeInTheDocument();
    expect(getToasts().map((t) => t.message)).toContain('已刪除');
  });

  it('旅伴先改過：還沒刪，說明後再按一次才刪', async () => {
    onWrite = ({ path }) => {
      if (path.endsWith('=3')) {
        notes.flights[0] = { ...FLIGHT, note: '旅伴的備註', version: 4 };
        throw new ApiError('STALE_ENTRY', 409);
      }
      return { ok: true };
    };
    renderNotes('flights');
    await openRow(1);
    const remove = () => {
      fireEvent.click(screen.getByTestId('note-delete'));
      fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    };
    remove();
    expect(await screen.findByTestId('note-sheet-error')).toHaveTextContent('旅伴剛改過這一則，還沒有刪除。仍要刪除請再按一次。');
    remove();
    await sheetGone();
    expect(writes.map((w) => w.path)).toEqual(['/trips/trip-1/notes/flights/1?expectedVersion=3', '/trips/trip-1/notes/flights/1?expectedVersion=4']);
  });

  it('新增時沒有刪除', async () => {
    renderNotes('flights');
    await screen.findByTestId('note-row-1');
    fireEvent.click(screen.getByTestId('note-add'));
    expect(screen.queryByTestId('note-delete')).toBeNull();
  });
});
