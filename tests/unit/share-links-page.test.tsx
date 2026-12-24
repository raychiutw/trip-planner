import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { SheetStackProvider } from '../../src/contexts/SheetStackContext';
import { resetToasts } from '../../src/components/shared/Toast';

const qrFailure = vi.hoisted(() => ({ times: 0 }));
vi.mock('../../src/lib/shareQr', () => ({
  shareQrDataUrl: async () => {
    if (qrFailure.times-- > 0) throw new Error('chunk');
    return 'data:image/png;base64,qr';
  },
}));

const api = vi.hoisted(() => ({
  listShares: vi.fn(), createShare: vi.fn(), revokeShare: vi.fn(), rotateShare: vi.fn(), updateShare: vi.fn(), deleteShare: vi.fn(),
}));
vi.mock('../../src/lib/shareApi', () => api);
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ user: { id: 'u1', email: 'demo@example.com' } }) }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

import ShareLinksPage from '../../src/pages/ShareLinksPage';
import { ApiError } from '../../src/lib/errors';

const row = (id: number, over: Record<string, unknown> = {}) => ({
  id, label: `連結${id}`, visibleSections: [], expiresAt: null, anonymous: 0, viewCount: 0,
  createdBy: 'u1', createdAt: '2026-06-01 00:00:00', revokedAt: null, ...over,
});
const NOW = new Date(2026, 5, 24, 10, 0, 0);

function mount({ inStack = false, state }: { inStack?: boolean; state?: { depth: number } } = {}) {
  const closeStack = vi.fn();
  const router = createMemoryRouter([
    { path: '/trips', element: <div data-testid="trips" /> },
    { element: <SheetStackProvider value={{ inStack, closeStack }}><Outlet /></SheetStackProvider>, children: [{ path: '/trip/:tripId/share', element: <ShareLinksPage /> }] },
  ], { initialEntries: ['/trips', { pathname: '/trip/t1/share', state }], initialIndex: 1 });
  render(<RouterProvider router={router} />);
  return { router, closeStack };
}
const openMenu = async (name: string) => fireEvent.click(await screen.findByRole('button', { name: `更多動作：${name}` }));
const pick = (testId: string) => fireEvent.click(screen.getByTestId(testId));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
  Object.values(api).forEach((fn) => fn.mockReset());
  api.listShares.mockResolvedValue([]);
  resetToasts();
  HTMLElement.prototype.showPopover ??= () => {};
  HTMLElement.prototype.hidePopover ??= () => {};
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('分享連結清單', () => {
  it('手機左上是 ‹、右欄第一層是 ✕、從共編進來是 ‹；右上是 ＋', async () => {
    mount();
    expect(await screen.findByRole('heading', { name: '分享連結' })).toBeTruthy();
    expect(screen.getByTestId('stack-panel-back')).toBeTruthy();
    expect(screen.queryByTestId('stack-panel-close')).toBeNull();
    expect(await screen.findByRole('button', { name: '建立分享連結' })).toBeTruthy();
    cleanup();
    mount({ inStack: true });
    expect(await screen.findByTestId('stack-panel-close')).toBeTruthy();
    expect(screen.queryByTestId('stack-panel-back')).toBeNull();
    cleanup();
    mount({ inStack: true, state: { depth: 2 } });
    expect(await screen.findByTestId('stack-panel-back')).toBeTruthy();
    expect(screen.queryByTestId('stack-panel-close')).toBeNull();
  });

  it('分成使用中、已過期、已撤銷，寫出公開哪些內容與期限', async () => {
    api.listShares.mockResolvedValue([
      row(1, { label: '給爸媽看', visibleSections: '["lodgings"]', expiresAt: new Date(2026, 7, 1, 23, 59, 59).getTime(), viewCount: 3 }),
      row(2, { label: '旅行社', visibleSections: [3, null], anonymous: 1 }),
      row(3, { label: '', visibleSections: ['flights', 'emergency'], expiresAt: new Date(2026, 5, 1).getTime() }),
      row(4, { label: '舊連結', revokedAt: '2026-06-20 04:00:00' }),
    ]);
    mount();
    const active = await screen.findByRole('group', { name: '使用中' });
    expect(within(active).getByTestId('share-row-1')).toHaveTextContent('給爸媽看可看時間軸、住宿 · 8/1 到期已被檢視 3 次');
    expect(within(active).getByTestId('share-row-2')).toHaveTextContent('旅行社只看時間軸 · 不會到期 · 匿名');
    expect(within(screen.getByRole('group', { name: '已過期' })).getByTestId('share-row-3')).toHaveTextContent('無標籤連結可看時間軸、航班、緊急聯絡 · 6/1 到期');
    expect(within(screen.getByRole('group', { name: '已撤銷' })).getByTestId('share-row-4')).toHaveTextContent('舊連結6/20 撤銷');
  });

  it('使用中可以編輯、重新產生、撤銷、刪除；已撤銷只能刪除', async () => {
    api.listShares.mockResolvedValue([row(1), row(4, { revokedAt: '2026-06-20 04:00:00' })]);
    mount();
    await openMenu('連結1');
    expect(within(screen.getByTestId('share-menu-1')).getAllByRole('menuitem', { hidden: true }).map((b) => b.textContent)).toEqual(['編輯', '重新產生', '撤銷', '刪除']);
    await openMenu('連結4');
    expect(within(screen.getByTestId('share-menu-4')).getAllByRole('menuitem', { hidden: true }).map((b) => b.textContent)).toEqual(['刪除']);
  });

  it('沒有連結時說明；沒有權限時不能建立；載入失敗可以重試', async () => {
    mount();
    expect(await screen.findByText('目前沒有使用中的分享連結。')).toBeTruthy();
    cleanup();
    api.listShares.mockRejectedValue(new ApiError('PERM_DENIED', 403));
    mount();
    expect(await screen.findByText('只有可編輯此行程的人能管理分享連結。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '建立分享連結' })).toBeNull();
    cleanup();
    api.listShares.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([row(1)]);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /重試|重新/ }));
    expect(await screen.findByTestId('share-row-1')).toBeTruthy();
  });
});

describe('建立與編輯', () => {
  const openForm = async () => fireEvent.click(await screen.findByRole('button', { name: '建立分享連結' }));

  it('預設只公開時間軸；建立後只有 ✓，連結只顯示這一次', async () => {
    api.createShare.mockResolvedValue({ id: 9, token: 'tok', url: '/s/tok' });
    mount();
    await openForm();
    expect(screen.getByRole('heading', { name: '建立分享連結' })).toBeTruthy();
    expect(screen.getByText('一定會公開')).toBeTruthy();
    expect(screen.getAllByRole('checkbox').every((box) => !(box as HTMLInputElement).checked)).toBe(true);
    expect(screen.queryByTestId('stack-panel-back')).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: '名稱' }), { target: { value: ' 給爸媽 ' } });
    fireEvent.click(screen.getByRole('checkbox', { name: '住宿' }));
    fireEvent.click(screen.getByRole('radio', { name: '24 小時' }));
    fireEvent.click(screen.getByRole('switch', { name: '匿名分享' }));
    fireEvent.click(screen.getByRole('button', { name: '建立' }));
    expect(await screen.findByDisplayValue(`${window.location.origin}/s/tok`)).toBeTruthy();
    const [tripId, opts] = api.createShare.mock.calls[0]!;
    expect(tripId).toBe('t1');
    expect(opts).toMatchObject({ label: '給爸媽', visibleSections: ['lodgings'], anonymous: true });
    expect(Math.abs(opts.expiresAt - (Date.now() + 86_400_000))).toBeLessThan(10_000);
    expect(screen.getByText('連結只顯示這一次，請先複製。')).toBeTruthy();
    expect(within(screen.getByTestId('form-title-bar')).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['完成']);
    api.listShares.mockResolvedValue([row(9)]);
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(await screen.findByTestId('share-row-9')).toBeTruthy();
    expect(screen.queryByDisplayValue(/\/s\/tok/)).toBeNull();
  });

  it('自訂期限在欄位下方展開中文月曆；沒選日期不能建立；最晚只能選一年內', async () => {
    api.createShare.mockResolvedValue({ id: 9, token: 'tok', url: '/s/tok' });
    mount();
    await openForm();
    fireEvent.click(screen.getByRole('radio', { name: '自訂' }));
    expect(screen.getByText('請選擇到期日')).toBeTruthy();
    expect(screen.getByRole('button', { name: '建立' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /，到期日$/ }));
    fireEvent.click(within(screen.getByTestId('share-expiry-date')).getByRole('button', { name: /6\s*月\s*30\s*日/ }));
    fireEvent.click(screen.getByRole('button', { name: '建立' }));
    await waitFor(() => expect(api.createShare).toHaveBeenCalled());
    expect(api.createShare.mock.calls[0]![1].expiresAt).toBe(new Date(2026, 5, 30, 23, 59, 59).getTime());
  });

  it('編輯帶入目前設定，沒改日期就送回原本的時間', async () => {
    const expiresAt = new Date(2026, 6, 5, 9, 30, 0).getTime();
    api.listShares.mockResolvedValue([row(7, { visibleSections: ['flights', 'emergency'], expiresAt, anonymous: 1 })]);
    api.updateShare.mockResolvedValue(undefined);
    mount();
    await openMenu('連結7');
    pick('share-edit-7');
    expect(screen.getByRole('heading', { name: '編輯分享連結' })).toBeTruthy();
    expect(screen.getAllByRole('checkbox').filter((b) => (b as HTMLInputElement).checked).map((b) => b.getAttribute('aria-label'))).toEqual(['航班', '緊急聯絡']);
    expect(screen.getByRole('radio', { name: '自訂' })).toBeChecked();
    expect(screen.getByRole('button', { name: '7 月 5 日（日），到期日' })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: '名稱' }), { target: { value: '改名' } });
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() => expect(api.updateShare).toHaveBeenCalledWith('t1', 7, { label: '改名', visibleSections: ['flights', 'emergency'], expiresAt, anonymous: true }));
    expect(await screen.findByRole('heading', { name: '分享連結' })).toBeTruthy();
  });

  it('儲存失敗時保留輸入', async () => {
    api.createShare.mockRejectedValue(new Error('offline'));
    mount();
    await openForm();
    fireEvent.change(screen.getByRole('textbox', { name: '名稱' }), { target: { value: '給爸媽' } });
    fireEvent.click(screen.getByRole('button', { name: '建立' }));
    expect(await screen.findByText('儲存失敗，輸入內容已保留，請重試。')).toBeTruthy();
    expect(screen.getByDisplayValue('給爸媽')).toBeTruthy();
  });

  it('改過內容按 ✕ 先問；沒改直接回清單；瀏覽器上一頁也只退回清單', async () => {
    const { router } = mount();
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(await screen.findByRole('heading', { name: '分享連結' })).toBeTruthy();
    await openForm();
    fireEvent.click(screen.getByRole('checkbox', { name: '航班' }));
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.getByRole('heading', { name: '建立分享連結' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '捨棄變更' }));
    expect(await screen.findByRole('heading', { name: '分享連結' })).toBeTruthy();
    await openForm();
    fireEvent.click(screen.getByRole('checkbox', { name: '航班' }));
    await act(async () => { await router.navigate(-1); });
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    expect(await screen.findByRole('heading', { name: '分享連結' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/trip/t1/share');
  });

  it('改過內容後點別的頁面，捨棄後才離開', async () => {
    const { router } = mount();
    await openForm();
    fireEvent.click(screen.getByRole('checkbox', { name: '航班' }));
    await act(async () => { await router.navigate('/trips'); });
    expect(router.state.location.pathname).toBe('/trip/t1/share');
    fireEvent.click(await screen.findByRole('button', { name: '捨棄變更' }));
    expect(await screen.findByTestId('trips')).toBeTruthy();
  });
});

describe('重新產生、撤銷、刪除都先確認', () => {
  it.each([
    ['share-rotate-1', '重新產生「連結1」？', '重新產生後，舊連結會立即失效，已拿到舊連結的人將無法再開啟。', 'rotateShare', '已重新產生分享連結', '重新產生失敗，舊連結仍有效'],
    ['share-revoke-1', '撤銷「連結1」？', '這個分享連結將立即失效，且無法復原。', 'revokeShare', '已撤銷分享連結', '撤銷失敗，原連結已保留'],
    ['share-delete-1', '刪除「連結1」？', '這個分享連結與瀏覽統計會永久刪除，且無法復原。', 'deleteShare', '已刪除分享連結', '刪除失敗，原連結已保留'],
  ] as const)('%s', async (testId, title, message, method, done, failed) => {
    api.listShares.mockResolvedValue([row(1)]);
    api[method].mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ token: 'new', url: '/s/new' });
    mount();
    await openMenu('連結1');
    pick(testId);
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(api[method]).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    expect(await screen.findByRole('alert')).toHaveTextContent(`「連結1」${failed}`);
    expect(screen.getByTestId('share-row-1')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: '重試' }));
    expect(await screen.findByText(done)).toBeTruthy();
    expect(screen.queryByTestId('share-action-error')).toBeNull();
    expect(api[method]).toHaveBeenLastCalledWith('t1', 1);
    if (method === 'rotateShare') expect(await screen.findByDisplayValue(`${window.location.origin}/s/new`)).toBeTruthy();
  });
});

it('QR code 產生失敗：說明連結仍可用，可以再試一次', async () => {
  qrFailure.times = 1;
  api.listShares.mockResolvedValue([row(1)]);
  api.rotateShare.mockResolvedValue({ url: '/s/new' });
  mount();
  await openMenu('連結1');
  pick('share-rotate-1');
  fireEvent.click(await screen.findByTestId('confirm-modal-confirm'));
  expect(await screen.findByTestId('share-qr-error')).toHaveTextContent('QR code 產生失敗，連結仍可使用。');
  expect(screen.queryByTestId('share-qr-toggle')).toBeNull();
  fireEvent.click(within(screen.getByTestId('share-qr-error')).getByRole('button', { name: '重試' }));
  await waitFor(() => expect(screen.getByTestId('share-qr-toggle')).toBeEnabled());
  expect(screen.queryByTestId('share-qr-error')).toBeNull();
});

it('QR code 在瀏覽器裡產生，不送到外部服務', () => {
  const qr = readFileSync(join(__dirname, '../../src/lib/shareQr.ts'), 'utf8');
  expect(qr).toMatch(/import\('qrcode'\)/);
  expect(qr).not.toMatch(/qrserver|googleapis.*chart|api\.qrcode/i);
});
