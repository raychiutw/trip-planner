/** 管理地點 → 編輯地點資訊（#1930）：正選與備選的分類、訂位、備註，改完按 ✓ 才存。 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import EditEntryPage from '../../src/pages/EditEntryPage';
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
let respond: (call: Call) => Response | Promise<Response> | undefined = () => undefined;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function read(path: string): unknown {
  if (path === '/my-trips') return [{ tripId: 't1', name: '沖繩', role }];
  if (path === '/trips/t1/entries/42') return { id: 42, dayId: 7, startTime: '12:00', endTime: '13:30', master, alternates, entryPoisVersion: '5' };
  if (path === '/trips/t1/days') return [{ id: 7, dayNum: 3 }];
  if (path === '/trips/t1/days/3') return { id: 7, dayNum: 3, timeline: [{ id: 42, master, alternates, entryPoisVersion: '5' }] };
  return {};
}
function patchPlace(poiId: number, body: Row): Response {
  const place = [master, ...alternates].find((it) => it.poiId === poiId)!;
  if ('note' in body) place.note = body.note || null;
  if ('reservation' in body) place.reservation = body.reservation || null;
  if (body.poi_type) { place.type = body.poi_type; place.poiId = poiId + 900; }
  return json({ entryId: 42, poiId: place.poiId, type: place.type });
}
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: async (path: string) => structuredClone(read(path)),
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
  respond = () => undefined;
  master = { poiId: 100, name: '花織そば', type: 'restaurant', address: '讀谷村', note: '必點軟骨麵', reservation: null };
  alternates = [
    { poiId: 201, name: '首里そば', sortOrder: 2, type: 'restaurant', rating: 4.5, price: '$', hours: '11:00-18:00', note: '賣完就關', reservation: '無需預約' },
    { poiId: 202, name: '國際通', sortOrder: 3, type: 'shopping', reservation: '需電話預約', reservationUrl: 'https://example.com/r' },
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
    expect(patches()).toEqual([{ path: '/trips/t1/entries/42/pois/100', method: 'PATCH', body: { note: '改點三層肉', reservation: '已訂 11:30，4 位' } }]);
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
    expect(patches().map((c) => [c.path, c.body])).toEqual([['/trips/t1/entries/42/pois/201', { poi_type: 'attraction' }]]);
    expect(await screen.findByTestId('edit-entry-alt-row-1101')).toHaveTextContent('景點 · ★ 4.5');
  });

  it('清空就是移除', async () => {
    const at = open(infoPath(201));
    await form();
    type('備註', '');
    type('訂位資訊', '  ');
    fireEvent.click(save());
    await waitFor(() => expect(at()).toBe(PLACES));
    expect(patches()[0]!.body).toEqual({ note: '', reservation: '' });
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
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(await screen.findByText('行程頁')).toBeVisible();
  });
});
