import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import EditEntryPage from '../../src/pages/EditEntryPage';
import { ApiError } from '../../src/lib/errors';
import { EVENT } from '../../src/lib/events';
import { pickMenu } from './__helpers__/tripSelect';

type Row = Record<string, unknown>;
type Call = { path: string; method: string; body: Row };
const PLACES = '/trip/t1/stop/42/places';
const infoPath = (poiId: number) => `/trip/t1/stop/42/place-info?poi=${poiId}`;
let calls: Call[] = [];
let master: Row;
let alternates: Row[];
let role: string;
let structure: string;
let dayMaster: Row | undefined;
let dayReads = 0;
let readFirst: (path: string) => Promise<void> | undefined = () => undefined;
let respond: (call: Call) => Response | Promise<Response> | undefined = () => undefined;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function read(path: string): unknown {
  if (path === '/my-trips') return [{ tripId: 't1', name: '沖繩', role }];
  if (path === '/trips/t1/entries/42') return { id: 42, dayId: 7, startTime: '12:00', endTime: '13:30', master, alternates, entryPoisVersion: structure };
  if (path === '/trips/t1/days') return [{ id: 7, dayNum: 3 }];
  if (path === '/trips/t1/days/3') { dayReads += 1; return { id: 7, dayNum: 3, timeline: [{ id: 42, master: dayMaster ?? master, alternates, entryPoisVersion: structure }] }; }
  return {};
}
function patchPlace(poiId: number, body: Row): Response {
  const place = [master, ...alternates].find((it) => it.poiId === poiId);
  if (!place) return json({ error: { code: 'DATA_NOT_FOUND', message: 'x' } }, 404);
  if (body.expectedVersion !== undefined && body.expectedVersion !== place.version) return json({ error: { code: 'STALE_ENTRY', message: 'x' } }, 409);
  if ('note' in body) place.note = body.note || null;
  if ('reservation' in body) place.reservation = body.reservation || null;
  if (body.poi_type) { place.type = body.poi_type; place.poiId = poiId + 900; }
  place.version = Number(place.version) + 1;
  return json({ entryId: 42, poiId: place.poiId, type: place.type, version: place.version });
}
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: async (path: string) => { await readFirst(path); return structuredClone(read(path)); },
  apiFetchRaw: async (path: string, init?: RequestInit) => {
    const call = { path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : {} };
    calls.push(call);
    const poiId = /\/pois\/(\d+)$/.exec(path)?.[1];
    return (await respond(call)) ?? (poiId ? patchPlace(Number(poiId), call.body) : json({}));
  },
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'u1' }, loading: false }) }));

function open(path = PLACES) {
  const router = createMemoryRouter([
    { path: '/trip/:tripId/stop/:entryId/:action', element: <EditEntryPage /> },
    { path: '*', element: <p>行程頁</p> },
  ], { initialEntries: ['/trips?selected=t1', path], initialIndex: 1 });
  render(<RouterProvider router={router} />);
  return () => router.state.location.pathname + router.state.location.search;
}
const save = () => screen.getByTestId('place-info-submit');
const cancel = () => fireEvent.click(screen.getByTestId('place-info-step-back'));
const form = () => screen.findByRole('dialog', { name: '編輯地點資訊' });
const field = (name: string) => screen.getByRole('textbox', { name });
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const patches = () => calls.filter((c) => c.method === 'PATCH');
const masterRow = () => screen.findByTestId('edit-entry-poi-summary');

beforeEach(() => {
  calls = [];
  role = 'member';
  structure = '5';
  dayMaster = undefined;
  dayReads = 0;
  respond = () => undefined;
  readFirst = () => undefined;
  master = { poiId: 100, name: '花織そば', type: 'restaurant', address: '讀谷村', note: '必點軟骨麵', reservation: null, version: 3 };
  alternates = [
    { poiId: 201, name: '首里そば', sortOrder: 2, type: 'restaurant', rating: 4.5, price: '$', hours: '11:00-18:00', note: '賣完就關', reservation: '無需預約', version: 6 },
    { poiId: 202, name: '國際通', sortOrder: 3, type: 'shopping', reservation: '需電話預約', reservationUrl: 'https://example.com/r', version: 1 },
  ];
  act(() => { window.dispatchEvent(new CustomEvent(EVENT.tripUpdated)); });
});

describe('編輯地點資訊', () => {
  it('從正選推入同一個視窗，帶入現在的內容；改了才能按 ✓，存好回到管理地點並更新', async () => {
    const updated = vi.fn();
    window.addEventListener(EVENT.entryUpdated, updated);
    const at = open();
    fireEvent.click(await screen.findByTestId('edit-entry-place-info'));
    const dialog = await form();
    expect(at()).toBe(infoPath(100));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(dialog).toHaveTextContent('讀谷村');
    expect(field('備註')).toHaveValue('必點軟骨麵');
    expect(save()).toBeDisabled();
    type('備註', ' 改點三層肉 ');
    type('訂位資訊', '已訂 11:30，4 位');
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches()).toEqual([{ path: '/trips/t1/entries/42/pois/100', method: 'PATCH', body: { note: '改點三層肉', reservation: '已訂 11:30，4 位', expectedVersion: 3 } }]);
    expect(await masterRow()).toHaveTextContent('改點三層肉');
    expect(await masterRow()).toHaveTextContent('訂位：已訂 11:30，4 位');
    expect(updated.mock.calls.map(([e]) => (e as CustomEvent).detail)).toEqual([{ tripId: 't1', entryId: 42, dayNum: 3 }]);
    window.removeEventListener(EVENT.entryUpdated, updated);
  });

  it('備選從「…」進入；改分類後識別碼變了，仍回到管理地點並顯示新分類', async () => {
    const at = open();
    fireEvent.click(await screen.findByTestId('edit-entry-alt-more-201'));
    fireEvent.click(screen.getByRole('menuitem', { name: '編輯地點資訊', hidden: true }));
    pickMenu(await form(), /分類/, '景點');
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches().map((c) => [c.path, c.body])).toEqual([['/trips/t1/entries/42/pois/201', { poi_type: 'attraction', expectedVersion: 6 }]]);
    expect(await screen.findByTestId('edit-entry-alt-row-1101')).toHaveTextContent('景點 · ★ 4.5');
  });

  it('清空就是移除', async () => {
    const at = open(infoPath(201));
    await form();
    type('備註', '');
    type('訂位資訊', '  ');
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches()[0]!.body).toEqual({ note: '', reservation: '', expectedVersion: 6 });
    expect(await screen.findByTestId('edit-entry-alt-row-201')).not.toHaveTextContent('訂位');
  });

  it('存不了：留在原處、內容都在，可以再按 ✓', async () => {
    const at = open(infoPath(100));
    await form();
    type('備註', '還在');
    respond = (c) => (c.method === 'PATCH' ? json({ error: { code: 'SYS_INTERNAL', message: 'x' } }, 500) : undefined);
    fireEvent.click(save());
    expect(await screen.findByTestId('place-info-error')).toHaveTextContent('儲存失敗，輸入內容已保留，請重試');
    expect(field('備註')).toHaveValue('還在');
    respond = () => undefined;
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches()).toHaveLength(2);
  });

  it('改過按 ✕ 先問；捨棄後回管理地點、不送出。沒改過直接回去', async () => {
    const at = open();
    fireEvent.click(await screen.findByTestId('edit-entry-place-info'));
    await form();
    cancel();
    await waitFor(() => expect(at()).toBe(PLACES));
    fireEvent.click(await screen.findByTestId('edit-entry-place-info'));
    await form();
    type('備註', '不要了');
    cancel();
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches()).toEqual([]);
    expect(await masterRow()).toHaveTextContent('必點軟骨麵');
  });

  it('儲存中不能離開也不能再按', async () => {
    let finish!: () => void;
    respond = (c) => (c.method === 'PATCH' ? new Promise((resolve) => { finish = () => resolve(json({ poiId: 100 })); }) : undefined);
    const at = open(infoPath(100));
    await form();
    type('備註', '新的');
    fireEvent.click(save());
    await waitFor(() => expect(save()).toHaveAttribute('aria-busy', 'true'));
    expect(screen.getByTestId('place-info-step-back')).toBeDisabled();
    fireEvent.click(save());
    expect(patches()).toHaveLength(1);
    await act(async () => finish());
    await waitFor(() => expect(at()).toBe(PLACES));
  });

  it('網址裡的地點已經不在：說明原因，不能儲存', async () => {
    open(infoPath(999));
    expect(within(await form()).getByRole('alert')).toHaveTextContent('找不到這個地點');
    expect(save()).toBeDisabled();
  });
});

describe('旅伴也改了同一個地點', () => {
  const partner = (change: Row) => { Object.assign(master, change, { version: Number(master.version) + 1 }); };
  const error = () => screen.findByTestId('place-info-error');
  const confirmText = '協作者也修改了備註。繼續會以你的版本覆蓋對方的版本。';

  it('改到同一項：先問，選「繼續編輯」不送出，選「保留我的版本」才存', async () => {
    const at = open(infoPath(100));
    await form();
    type('備註', '我的備註');
    partner({ note: '旅伴的備註' });
    fireEvent.click(save());
    expect(await error()).toHaveTextContent('協作者也修改了備註。你的修改已保留；再次儲存前請確認是否覆蓋對方的版本。');
    expect(field('備註')).toHaveValue('我的備註');
    expect(master.note).toBe('旅伴的備註');
    fireEvent.click(save());
    expect(await screen.findByText(confirmText)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '繼續編輯' }));
    expect(master.note).toBe('旅伴的備註');
    expect(patches()).toHaveLength(1);
    fireEvent.click(save());
    fireEvent.click(await screen.findByRole('button', { name: '保留我的版本' }));
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(master.note).toBe('我的備註');
  });

  it('改的是不同項：不問，兩邊都留下', async () => {
    const at = open(infoPath(100));
    await form();
    type('訂位資訊', '已訂 11:30');
    partner({ note: '旅伴的備註' });
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(master).toMatchObject({ note: '旅伴的備註', reservation: '已訂 11:30' });
    expect(await masterRow()).toHaveTextContent('旅伴的備註');
    expect(await masterRow()).toHaveTextContent('訂位：已訂 11:30');
  });

  it('兩項裡只有一項撞到：另一項保留旅伴的，問過才存', async () => {
    const at = open(infoPath(100));
    await form();
    type('備註', '我的備註');
    partner({ note: '旅伴的備註', reservation: '旅伴訂了' });
    fireEvent.click(save());
    await error();
    expect(field('訂位資訊')).toHaveValue('旅伴訂了');
    fireEvent.click(save());
    fireEvent.click(await screen.findByRole('button', { name: '保留我的版本' }));
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(master).toMatchObject({ note: '我的備註', reservation: '旅伴訂了' });
  });

  it('問的時候旅伴又改一次：再問一次，不直接蓋掉', async () => {
    open(infoPath(100));
    await form();
    type('備註', '我的備註');
    partner({ note: '旅伴一' });
    fireEvent.click(save());
    await error();
    fireEvent.click(save());
    partner({ note: '旅伴二' });
    fireEvent.click(await screen.findByRole('button', { name: '保留我的版本' }));
    await waitFor(() => expect(patches()).toHaveLength(2));
    expect(await error()).toHaveTextContent('協作者也修改了備註');
    expect(master.note).toBe('旅伴二');
    expect(field('備註')).toHaveValue('我的備註');
  });

  it('改成和旅伴一樣：不用問，直接完成', async () => {
    const at = open(infoPath(100));
    await form();
    type('備註', '一樣的');
    partner({ note: '一樣的' });
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches()).toHaveLength(1);
  });

  it('打到一半才讀到較新的內容：不當成看過，存檔前先問', async () => {
    let finish!: () => void;
    const late = new Promise<void>((resolve) => { finish = resolve; });
    readFirst = (path) => (path === '/trips/t1/days/3' ? late : undefined);
    open(infoPath(100));
    await form();
    type('備註', '我的備註');
    partner({ note: '旅伴的備註' });
    await act(async () => finish());
    expect(await error()).toHaveTextContent('協作者也修改了備註');
    fireEvent.click(save());
    expect(await screen.findByText(confirmText)).toBeVisible();
    expect(patches()).toEqual([]);
  });

  it('地點被移除或換掉：說明原因，內容還在，不能再存', async () => {
    open(infoPath(100));
    await form();
    type('備註', '我的備註');
    master = { ...master, poiId: 555, name: '別的店', version: 1 };
    fireEvent.click(save());
    expect(await error()).toHaveTextContent('找不到這個地點，可能已經移除或換成別的地點；你的修改仍保留。');
    expect(field('備註')).toHaveValue('我的備註');
    expect(save()).toBeDisabled();
    type('備註', '我的備註，再加一句');
    expect(await error()).toHaveTextContent('找不到這個地點');
    cancel();
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    expect(await masterRow()).toHaveTextContent('別的店');
  });

  it('地點移除又加回、版本重新開始：仍可存檔', async () => {
    const at = open(infoPath(100));
    await form();
    type('訂位資訊', '已訂 11:30');
    master.version = 0;
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches().map((c) => c.body.expectedVersion)).toEqual([3, 0]);
    expect(master.reservation).toBe('已訂 11:30');
  });

  it('當天資料是沒有版本的舊快取：不取代已讀到的內容', async () => {
    dayMaster = { ...master, note: '很久以前的備註', version: undefined };
    const at = open(infoPath(100));
    await form();
    await waitFor(() => expect(dayReads).toBe(1));
    await act(async () => {});
    expect(field('備註')).toHaveValue('必點軟骨麵');
    type('備註', '必點軟骨麵，加一句');
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches()[0]!.body).toEqual({ note: '必點軟骨麵，加一句', expectedVersion: 3 });
  });

  it('一開始就只有沒版本的舊內容：送出前先讀最新的，旅伴改過同一項就問', async () => {
    const latest = master;
    master = { ...master, version: undefined };
    open(infoPath(100));
    await form();
    type('備註', '我的備註');
    master = { ...latest, note: '旅伴的備註', version: 4 };
    fireEvent.click(save());
    expect(await error()).toHaveTextContent('協作者也修改了備註');
    expect(patches()).toEqual([]);
    fireEvent.click(save());
    fireEvent.click(await screen.findByRole('button', { name: '保留我的版本' }));
    await waitFor(() => expect(patches().map((c) => c.body)).toEqual([{ note: '我的備註', expectedVersion: 4 }]));
  });

  it('讀不到最新內容：說明沒存到，內容還在，可以再試', async () => {
    const at = open(infoPath(100));
    await form();
    type('訂位資訊', '已訂 11:30');
    partner({ note: '旅伴的備註' });
    readFirst = () => Promise.reject(new Error('offline'));
    fireEvent.click(save());
    expect(await error()).toHaveTextContent('儲存失敗，輸入內容已保留，請重試');
    expect(field('訂位資訊')).toHaveValue('已訂 11:30');
    readFirst = () => undefined;
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(master).toMatchObject({ note: '旅伴的備註', reservation: '已訂 11:30' });
  });

  it('停留點被刪除：說明原因，不請人重試', async () => {
    open(infoPath(100));
    await form();
    type('備註', '我的備註');
    respond = (c) => (c.method === 'PATCH' ? json({ error: { code: 'DATA_NOT_FOUND', message: 'x' } }, 404) : undefined);
    readFirst = () => Promise.reject(new ApiError('DATA_NOT_FOUND', 404));
    fireEvent.click(save());
    expect(await error()).toHaveTextContent('此停留點已被刪除，無法再儲存；你的修改仍保留。');
    expect(save()).toBeDisabled();
  });

  it('存好馬上再改：帶新的版本，不會問', async () => {
    const at = open();
    for (const text of ['第一次', '第二次']) {
      fireEvent.click(await screen.findByTestId('edit-entry-place-info'));
      await form();
      type('備註', text);
      fireEvent.click(save());
      await waitFor(() => expect(at()).toBe(PLACES));
    }
    expect(patches().map((c) => c.body.expectedVersion)).toEqual([3, 4]);
    expect(master.note).toBe('第二次');
  });
});

describe('改分類換了識別碼 (#1955)', () => {
  const PLACE_GONE = '找不到這個地點，可能已經移除或換成別的地點；你的修改仍保留。';
  const error = () => screen.findByTestId('place-info-error');
  const retype = (place: Row, change: Row) => { Object.assign(place, change, { version: Number(place.version) + 1 }); };
  const paths = () => patches().map((c) => [c.path.split('/').at(-1), c.body]);

  it('旅伴只改分類：我改的備註存到同一個地點，分類留旅伴的', async () => {
    const at = open(infoPath(100));
    await form();
    type('備註', '我的備註');
    retype(master, { poiId: 1000, type: 'shopping' });
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(paths()).toEqual([['100', { note: '我的備註', expectedVersion: 3 }], ['1000', { note: '我的備註', expectedVersion: 4 }]]);
    expect(master).toMatchObject({ poiId: 1000, type: 'shopping', note: '我的備註' });
  });

  it('備選被改分類也一樣', async () => {
    const at = open(infoPath(202));
    await form();
    type('備註', '我的備註');
    retype(alternates[1]!, { poiId: 1102, type: 'attraction' });
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(alternates[1]).toMatchObject({ poiId: 1102, type: 'attraction', note: '我的備註' });
    expect(alternates[0]!.note).toBe('賣完就關');
  });

  it('旅伴改分類又改了同一項：先問，確認後存到同一個地點', async () => {
    const at = open(infoPath(100));
    await form();
    type('備註', '我的備註');
    retype(master, { poiId: 1000, type: 'shopping', note: '旅伴的備註' });
    fireEvent.click(save());
    expect(await error()).toHaveTextContent('協作者也修改了備註');
    expect(master.note).toBe('旅伴的備註');
    fireEvent.click(save());
    fireEvent.click(await screen.findByRole('button', { name: '保留我的版本' }));
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(master).toMatchObject({ poiId: 1000, note: '我的備註' });
  });

  it('兩人都改分類、改成不同的：先問', async () => {
    open(infoPath(100));
    pickMenu(await form(), /分類/, '景點');
    retype(master, { poiId: 1000, type: 'shopping' });
    fireEvent.click(save());
    expect(await error()).toHaveTextContent('協作者也修改了分類');
    expect(master.type).toBe('shopping');
  });

  it('我改分類後回應遺失：再按一次就完成，不重複寫入', async () => {
    const at = open(infoPath(100));
    pickMenu(await form(), /分類/, '景點');
    type('備註', '我的備註');
    respond = (c) => {
      if (c.method !== 'PATCH') return undefined;
      patchPlace(100, c.body);
      return Promise.reject(new TypeError('Failed to fetch'));
    };
    fireEvent.click(save());
    expect(await error()).toHaveTextContent('儲存失敗，輸入內容已保留，請重試');
    respond = () => undefined;
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(master).toMatchObject({ poiId: 1000, type: 'attraction', note: '我的備註', version: 4 });
    expect(await masterRow()).toHaveTextContent('我的備註');
  });

  it.each([
    ['換成同名的另一家', () => { master = { poiId: 555, name: '花織そば', type: 'shopping', version: 9 }; structure = '6'; }],
    ['改分類後又換了正選', () => { [master, alternates] = [alternates[0]!, [{ ...master, poiId: 1000, type: 'shopping', version: 4 }, alternates[1]!]]; structure = '6'; }],
    ['同一個位置是別的名稱', () => { master = { ...master, poiId: 555, name: '別的店', version: 9 }; }],
    ['版本沒有增加', () => { master = { ...master, poiId: 555, type: 'shopping' }; }],
  ])('不能確定是同一個地點（%s）：維持提示，不存', async (_name, change) => {
    open(infoPath(100));
    await form();
    type('備註', '我的備註');
    change();
    fireEvent.click(save());
    expect(await error()).toHaveTextContent(PLACE_GONE);
    expect(field('備註')).toHaveValue('我的備註');
    expect(patches()).toHaveLength(1);
  });

  it('地點不見、原本的備選補上來：不當成同一個地點', async () => {
    alternates[1] = { ...alternates[1]!, name: '首里そば', version: 9 };
    open(infoPath(201));
    await form();
    type('備註', '我的備註');
    alternates = [alternates[1]!];
    fireEvent.click(save());
    expect(await error()).toHaveTextContent(PLACE_GONE);
    expect(patches()).toHaveLength(1);
  });
});

describe('管理地點的列', () => {
  it('分類、訂位、備註是同樣的文字列，不在列上直接編輯；訂位連結只接受 http 網址', async () => {
    alternates[0]!.reservationUrl = 'javascript:alert(1)';
    open();
    const first = await screen.findByTestId('edit-entry-alt-row-201');
    expect(first).toHaveTextContent('餐廳 · ★ 4.5 · $ · 11:00-18:00');
    expect(first).toHaveTextContent('賣完就關');
    expect(first).toHaveTextContent('訂位：無需預約');
    expect(within(first).queryByRole('link')).toBeNull();
    const link = within(screen.getByTestId('edit-entry-alt-row-202')).getByRole('link', { name: '開啟訂位連結' });
    expect(link).toHaveAttribute('href', 'https://example.com/r');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByTestId('edit-entry-place-info')).toHaveTextContent('餐廳');
    expect(document.querySelector('.tp-form-sheet textarea[data-testid*="note"]')).toBeNull();
  });
});

describe('檢視成員', () => {
  it.each(['edit', 'places', 'place-info?poi=100', 'change-poi'])('直接打開 %s：只說明不能編輯', async (action) => {
    role = 'viewer';
    act(() => { window.dispatchEvent(new CustomEvent(EVENT.tripUpdated)); });
    open(`/trip/t1/stop/42/${action}`);
    expect(await screen.findByText('你是檢視成員，只能看')).toBeVisible();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByTestId('edit-entry-place-info')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '關閉' }));
    expect(await screen.findByText('行程頁')).toBeVisible();
  });
});
