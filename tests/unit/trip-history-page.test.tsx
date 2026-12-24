/** #1918：異動紀錄頁。內容與 App 相同（flutter `trip_audit_screen.dart`），只能檢視。 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const apiFetchRawMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
vi.mock('../../src/lib/apiClient', () => ({ apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRawMock(path, init) }));
const auth = { user: { id: 'u1', email: 'ray@x.com', emailVerified: true, displayName: 'Ray', avatarUrl: null, createdAt: '' }, reload: () => {} };
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => auth }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => auth }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

import TripHistoryPage from '../../src/pages/TripHistoryPage';

const NOW = new Date(2026, 6, 10, 15, 0);
/** 本地時間轉成 api 的 UTC 字串（沒有時區後綴）。 */
const at = (day: number, hour: number, minute: number) => new Date(2026, 6, day, hour, minute).toISOString().slice(0, 19).replace('T', ' ');
let nextId = 1;
const row = (extra: Record<string, unknown>) => ({
  id: nextId++, tripId: 't1', tableName: 'trip_entries', recordId: 7, action: 'update', changedBy: '小美', changedByUserId: 'u2',
  diffJson: null, snapshot: null, createdAt: at(10, 14, 20), companionFailureReason: null, ...extra,
});
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function open(tripId = 't1') {
  render(<MemoryRouter initialEntries={[`/trip/${tripId}/history`]}><Routes><Route path="/trip/:tripId/history" element={<TripHistoryPage />} /></Routes></MemoryRouter>);
}
const rowOf = async (id: number) => screen.findByTestId(`trip-history-row-${id}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  nextId = 1;
  apiFetchRawMock.mockReset();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('異動紀錄', () => {
  it('每筆寫出動作、對象、時間、操作者與差異，依日期分組，最多讀 50 筆', async () => {
    apiFetchRawMock.mockResolvedValue(reply([
      row({ diffJson: JSON.stringify({ end_time: { old: '12:30', new: '13:00' }, startTime: { old: null, new: '11:00' } }) }),
      row({ action: 'delete', changedBy: null, createdAt: at(9, 21, 40), snapshot: JSON.stringify({ title: '舊海軍壕', day_num: 2, note: 'x', price: '900' }) }),
      row({ action: 'insert', tableName: 'trip_permissions', createdAt: at(7, 9, 5), diffJson: JSON.stringify({ role: 'member', custom_field: 'v' }) }),
    ]));
    open();
    const today = within(await screen.findByRole('group', { name: '今天' }));
    const first = await rowOf(1);
    expect(today.getByTestId('trip-history-row-1')).toBe(first);
    expect(first).toHaveTextContent('更新 · 停留點');
    expect(first).toHaveTextContent('小美');
    expect(first).toHaveTextContent('14:20');
    expect(first).toHaveTextContent('結束時間: 12:30 → 13:00');
    expect(first).toHaveTextContent('開始時間: null → 11:00');

    const second = within(screen.getByRole('group', { name: '昨天' })).getByTestId('trip-history-row-2');
    expect(second).toHaveTextContent('刪除 · 停留點');
    expect(second).toHaveTextContent('系統');
    expect(second).toHaveTextContent('快照：');
    expect(second).toHaveTextContent('標題: 舊海軍壕');
    expect(second).toHaveTextContent('第幾天: 2');
    expect(second).not.toHaveTextContent('900');

    const third = within(screen.getByRole('group', { name: '7 月 7 日（二）' })).getByTestId('trip-history-row-3');
    expect(third).toHaveTextContent('新增 · 權限');
    expect(third).toHaveTextContent('角色: member');
    expect(third).toHaveTextContent('custom field: v');
    expect(screen.getByText('顯示最近最多 50 筆異動')).toBeInTheDocument();
    expect(apiFetchRawMock.mock.calls.map(([path]) => path)).toEqual(['/trips/t1/audit?limit=50']);
  });

  it('差異最多四項、太長截斷；壞掉的差異不影響整頁，改寫快照或失敗原因', async () => {
    apiFetchRawMock.mockResolvedValue(reply([
      row({ diffJson: JSON.stringify({ title: 'a'.repeat(60), name: 'b', note: 'c', date: 'd', price: '第五項' }) }),
      row({ diffJson: '{壞掉', snapshot: JSON.stringify({ name: '首里城' }) }),
      row({ action: 'error', tableName: 'email', companionFailureReason: '寄送逾時' }),
    ]));
    open();
    const first = await rowOf(1);
    expect(first).toHaveTextContent(`標題: ${'a'.repeat(48)}…`);
    expect(first).not.toHaveTextContent('第五項');
    expect(await rowOf(2)).toHaveTextContent('名稱: 首里城');
    expect(await rowOf(3)).toHaveTextContent('錯誤 · email');
    expect(await rowOf(3)).toHaveTextContent('原因：寄送逾時');
  });

  it('只能檢視：沒有還原', async () => {
    apiFetchRawMock.mockResolvedValue(reply([row({})]));
    open();
    const page = within(await screen.findByTestId('trip-history-page'));
    await rowOf(1);
    expect(page.queryByText(/還原|復原/)).toBeNull();
    expect(page.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['返回上一層', '關閉']);
  });

  it('載入中有讀屏說明，讀到之後才換成清單', async () => {
    let finish!: (res: Response) => void;
    apiFetchRawMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    open();
    expect(screen.getByRole('status', { name: '正在載入異動紀錄' })).toBeInTheDocument();
    finish(reply([]));
    expect(await screen.findByText('尚無異動紀錄')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: '正在載入異動紀錄' })).toBeNull();
  });

  it('檢視成員直接開網址：顯示沒有權限，不給重試', async () => {
    apiFetchRawMock.mockResolvedValue(reply({ error: { code: 'PERM_DENIED', message: '沒有權限' } }, 403));
    open();
    const state = await screen.findByTestId('trip-history-forbidden');
    expect(state).toHaveTextContent('沒有權限查看異動紀錄');
    expect(within(state).queryByRole('button')).toBeNull();
  });

  it('載入失敗可以重試', async () => {
    apiFetchRawMock.mockResolvedValueOnce(reply({ error: { code: 'SYS_INTERNAL', message: 'boom' } }, 500)).mockResolvedValueOnce(reply([row({})]));
    open();
    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent('載入異動紀錄失敗，請稍後再試');
    expect(error).not.toHaveTextContent('boom');
    fireEvent.click(within(error).getByRole('button', { name: '重試' }));
    expect(await rowOf(1)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
