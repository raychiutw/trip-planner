/**
 * #1262 — 拆檔後的 RailRow / EntryTimeChip / StopPoiChoiceCard 各自可 render、
 * 互動只呼叫 entry 變更 module 的動詞（fake module），不碰 fetch / event / 車程 helper。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mutations = vi.hoisted(() => ({
  setMaster: vi.fn(async () => ({ ok: true, data: undefined, recompute: Promise.resolve(true) })),
  updateEntry: vi.fn(async () => ({ ok: true, data: {}, recompute: Promise.resolve(true) })),
  updateEntryPoi: vi.fn(async () => ({ ok: true, data: {}, recompute: Promise.resolve(true) })),
  deleteEntry: vi.fn(async () => ({ ok: true, data: undefined, recompute: Promise.resolve(true) })),
  reorderEntries: vi.fn(async () => ({ ok: true, data: undefined, recompute: Promise.resolve(true) })),
}));
vi.mock('../../src/lib/entryMutations', () => mutations);
vi.mock('../../src/components/shared/Toast', () => ({ showToast: vi.fn() }));
vi.mock('../../src/hooks/useTripSegments', () => ({
  useTripSegments: () => ({ segments: [], segmentMap: new Map(), loading: false }),
}));

import { EntryTimeChip } from '../../src/components/trip/EntryTimeChip';
import { StopPoiChoiceCard } from '../../src/components/trip/StopPoiChoiceCard';
import { RailRow } from '../../src/components/trip/RailRow';
import { TripIdContext } from '../../src/contexts/TripIdContext';
import { EntryEditAccessContext } from '../../src/contexts/EntryEditAccessContext';
import { getToasts, resetToasts } from '../../src/lib/toastBus';
import type { TimelineEntryData } from '../../src/components/trip/TimelineEvent';

beforeEach(() => { Object.values(mutations).forEach((m) => m.mockClear()); });

function pickIn(label: string, hh: string, mm: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`，${label}$`) }));
  fireEvent.click(document.querySelector<HTMLElement>(`[data-h="${hh}"]`)!);
  fireEvent.click(document.querySelector<HTMLElement>(`[data-m="${mm}"]`)!);
}

describe('EntryTimeChip（獨立 render）', () => {
  it('改開始時間 → 完成 → 只呼叫 updateEntry(tripId, entryId, dayNum, { start_time }) 並允許離線排入', async () => {
    render(<EntryTimeChip tripId="t1" entryId={42} dayNum={1} start="13:00" end="14:00" />, { wrapper: MemoryRouter });
    fireEvent.click(screen.getByTestId('timeline-rail-time-chip-42'));
    pickIn('開始時間', '09', '30');
    fireEvent.click(screen.getByText('完成'));
    await waitFor(() => expect(mutations.updateEntry).toHaveBeenCalledTimes(1));
    expect(mutations.updateEntry).toHaveBeenCalledWith('t1', 42, 1, { start_time: '09:30' }, expect.objectContaining({ queueWhenOffline: true }));
  });
  it('沒改 → Escape 關閉，不呼叫 module', () => {
    render(<EntryTimeChip tripId="t1" entryId={42} dayNum={1} start="13:00" end="14:00" />, { wrapper: MemoryRouter });
    fireEvent.click(screen.getByTestId('timeline-rail-time-chip-42'));
    fireEvent.keyDown(screen.getByRole('group', { name: '起訖時間' }), { key: 'Escape' });
    expect(mutations.updateEntry).not.toHaveBeenCalled();
  });
});

describe('StopPoiChoiceCard（獨立 render）', () => {
  it('備選卡「設為正選」→ setMaster(tripId, entryId, dayNum, poiId)', async () => {
    render(<EntryEditAccessContext.Provider value><StopPoiChoiceCard tripId="t1" entryId={42} dayNum={2} poi={{ poiId: 9002, sortOrder: 2, name: '泊港漁市場', type: 'shopping' }} /></EntryEditAccessContext.Provider>);
    fireEvent.click(screen.getByTestId('timeline-rail-set-master-42-9002'));
    await waitFor(() => expect(mutations.setMaster).toHaveBeenCalledWith('t1', 42, 2, 9002));
  });
});

describe('車程重算失敗要說明', () => {
  it('卡片上設為正選', async () => {
    mutations.setMaster.mockResolvedValueOnce({ ok: true, data: undefined, recompute: Promise.resolve(false) });
    resetToasts();
    render(<EntryEditAccessContext.Provider value><StopPoiChoiceCard tripId="t1" entryId={42} dayNum={2} poi={{ poiId: 9002, sortOrder: 2, name: '泊港漁市場', type: 'shopping' }} /></EntryEditAccessContext.Provider>);
    fireEvent.click(screen.getByTestId('timeline-rail-set-master-42-9002'));
    await waitFor(() => expect(getToasts().map((toast) => toast.message)).toContain('停留點已儲存，但車程更新失敗，重新整理後再試'));
  });

  it('時間軸上刪除停留點，確認標題寫出名稱', async () => {
    mutations.deleteEntry.mockResolvedValueOnce({ ok: true, data: undefined, recompute: Promise.resolve(false) });
    resetToasts();
    render(
      <MemoryRouter><TripIdContext.Provider value="t1"><EntryEditAccessContext.Provider value>
        <RailRow entry={{ id: 7, title: '首里城', displayTitle: '首里城', stopPois: [{ poiId: 1, sortOrder: 1, name: '首里城' }] }} index={0} expanded={false} onToggle={() => {}} isPast={false} isNow={false} isLast sortMode={false} onEnterSortMode={() => {}} stopNumber={1} />
      </EntryEditAccessContext.Provider></TripIdContext.Provider></MemoryRouter>,
    );
    fireEvent.click(screen.getByTestId('timeline-rail-menu-7'));
    fireEvent.click(screen.getByTestId('timeline-rail-delete-7'));
    expect(screen.getByRole('alertdialog', { name: '刪除「首里城」？' })).toBeTruthy();
    fireEvent.click(screen.getByTestId('confirm-modal-confirm'));
    await waitFor(() => expect(getToasts().map((toast) => toast.message)).toContain('停留點已刪除，但車程更新失敗，重新整理後再試'));
  });
});

describe('RailRow（獨立 render）', () => {
  const entry: TimelineEntryData = {
    id: 42, startTime: '13:00', endTime: '14:00', title: '糸滿魚市場',
    stopPois: [{ poiId: 9001, sortOrder: 1, name: '糸滿魚市場' }, { poiId: 9002, sortOrder: 2, name: '泊港漁市場', type: 'shopping' }],
  };
  it('render 一列 + 時間 chip；展開後含備選卡並可設為正選（動詞來自 module）', async () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <MemoryRouter><TripIdContext.Provider value="t1"><EntryEditAccessContext.Provider value>
        <RailRow entry={entry} index={0} expanded={false} onToggle={onToggle} isPast={false} isNow={false} isLast sortMode={false} onEnterSortMode={() => {}} stopNumber={1} />
      </EntryEditAccessContext.Provider></TripIdContext.Provider></MemoryRouter>,
    );
    expect(screen.getByTestId('timeline-rail-row-42')).toBeTruthy();
    expect(screen.getByTestId('timeline-rail-time-chip-42')).toBeTruthy();
    fireEvent.click(screen.getByTestId('timeline-rail-row-42'));
    expect(onToggle).toHaveBeenCalled();
    rerender(
      <MemoryRouter><TripIdContext.Provider value="t1"><EntryEditAccessContext.Provider value>
        <RailRow entry={entry} index={0} expanded onToggle={onToggle} isPast={false} isNow={false} isLast sortMode={false} onEnterSortMode={() => {}} stopNumber={1} />
      </EntryEditAccessContext.Provider></TripIdContext.Provider></MemoryRouter>,
    );
    fireEvent.click(screen.getByTestId('timeline-rail-set-master-42-9002'));
    await waitFor(() => expect(mutations.setMaster).toHaveBeenCalled());
  });
});

describe('RailRow ⋯ menu 條件分支', () => {
  const base: TimelineEntryData = { id: 7, startTime: '09:00', endTime: '10:00', title: '首里城', stopPois: [{ poiId: 1, sortOrder: 1, name: '首里城' }] };
  function renderRow(entry: TimelineEntryData, extra: Partial<React.ComponentProps<typeof RailRow>> = {}) {
    return render(
      <MemoryRouter><TripIdContext.Provider value="t1">
        <EntryEditAccessContext.Provider value>
          <RailRow entry={entry} index={0} expanded={false} onToggle={() => {}} isPast={false} isNow={false} isLast sortMode={false} onEnterSortMode={() => {}} stopNumber={1} {...extra} />
        </EntryEditAccessContext.Provider>
      </TripIdContext.Provider></MemoryRouter>,
    );
  }
  it('無地點 →「在地圖開啟」變淡；第一列且非末列 → 能下移、不能上移', () => {
    renderRow(base, { onMoveStep: () => {}, isLast: false });
    fireEvent.click(screen.getByTestId('timeline-rail-menu-7'));
    expect(screen.getByTestId('timeline-rail-menu-map-7')).toBeDisabled();
    expect(screen.getByTestId('timeline-rail-move-up-7')).toBeDisabled();
    expect(screen.getByTestId('timeline-rail-move-down-7')).toBeEnabled();
    expect(screen.getByTestId('timeline-rail-menu-sort-7')).toBeTruthy();
    expect(screen.getByTestId('timeline-rail-delete-7')).toBeTruthy();
  });
  it('有地點 → 能「在地圖開啟」；末列且非第一列（index>0）→ 能上移、不能下移', () => {
    renderRow({ ...base, locations: ['沖繩縣那霸市'] } as TimelineEntryData, { index: 2, isLast: true, onMoveStep: () => {} });
    fireEvent.click(screen.getByTestId('timeline-rail-menu-7'));
    expect(screen.getByTestId('timeline-rail-menu-map-7')).toBeEnabled();
    expect(screen.getByTestId('timeline-rail-move-up-7')).toBeEnabled();
    expect(screen.getByTestId('timeline-rail-move-down-7')).toBeDisabled();
  });
});
