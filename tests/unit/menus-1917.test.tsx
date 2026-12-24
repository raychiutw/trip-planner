/** #1917：行程與停留點選單的項目、順序、分組、圖示與權限（和 App 相同，見 DESIGN.md「選單」）。 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useRef } from 'react';
import TripActionsMenu from '../../src/components/trip/TripActionsMenu';
import TripCardMenu from '../../src/components/trip/TripCardMenu';
import { RailRow } from '../../src/components/trip/RailRow';
import { RailRowMenu } from '../../src/components/trip/RailRowMenu';
import { useTripMenuActions } from '../../src/hooks/useTripMenuActions';
import { TripIdContext } from '../../src/contexts/TripIdContext';
import { TripDaysContext } from '../../src/contexts/TripDaysContext';
import { EntryEditAccessContext } from '../../src/contexts/EntryEditAccessContext';
import type { TimelineEntryData } from '../../src/components/trip/TimelineEvent';
import type { MyTrip } from '../../src/hooks/useMyTrips';

const downloadTrip = vi.hoisted(() => vi.fn());
vi.mock('../../src/components/print/downloadTrip', () => ({ downloadTrip }));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

/** 選單內容：每組一個陣列；`~` 是變淡的項目。 */
function groups(menu: HTMLElement) {
  const out: string[][] = [[]];
  for (const el of menu.querySelectorAll<HTMLElement>('[role="separator"], [role="menuitem"]')) {
    if (el.getAttribute('role') === 'separator') out.push([]);
    else out[out.length - 1]!.push(`${(el as HTMLButtonElement).disabled ? '~' : ''}${el.textContent}`);
  }
  return out;
}
/** 圖示以組為單位：整組有，或整組沒有。 */
function mixedIconGroups(menu: HTMLElement) {
  const out: Set<boolean>[] = [new Set()];
  for (const el of menu.querySelectorAll('[role="separator"], [role="menuitem"]')) {
    if (el.getAttribute('role') === 'separator') out.push(new Set());
    else out[out.length - 1]!.add(!!el.querySelector('.svg-icon'));
  }
  return out.filter((s) => s.size > 1).length;
}

const trip = (role: MyTrip['role'], extra: Partial<MyTrip> = {}): MyTrip => ({ tripId: 't1', name: '沖繩', role, ...extra });
function Loc() { const l = useLocation(); return <output data-testid="loc">{l.pathname}{l.search}</output>; }

function Detail({ t }: { t: MyTrip }) {
  const actions = useTripMenuActions({ userId: 'u1', onShare: vi.fn(), onArchive: vi.fn(), onDelete: vi.fn() })(t);
  return <TripActionsMenu tripId="t1" {...actions} />;
}
function openDetail(t: MyTrip) {
  render(<MemoryRouter><Detail t={t} /><Loc /></MemoryRouter>);
  fireEvent.click(screen.getByTestId('trips-embedded-menu-trigger'));
  return screen.getByTestId('trip-embedded-menu-t1');
}
function Card({ t }: { t: MyTrip }) {
  const ref = useRef<HTMLDivElement>(null);
  const actions = useTripMenuActions({ userId: 'u1', onShare: vi.fn(), onArchive: vi.fn(), onDelete: vi.fn() })(t);
  return <div ref={ref} data-testid="card">沖繩<TripCardMenu tripId="t1" contextTargetRef={ref} {...actions} /></div>;
}
function openCard(t: MyTrip) {
  render(<MemoryRouter><Card t={t} /><Loc /></MemoryRouter>);
  fireEvent.click(screen.getByTestId('trip-card-menu-trigger-t1'));
  return screen.getByTestId('trip-card-menu-t1');
}

const OWNER = [
  ['分享', '共編', '健檢'],
  ['編輯行程', '調整順序', '行程筆記'],
  ['列印', '下載 PDF', '匯出 JSON', '異動紀錄'],
  ['歸檔'],
];

describe('行程選單', () => {
  it('詳情：上排快捷，下面依編輯、輸出、歸檔分組，沒有刪除', () => {
    const menu = openDetail(trip('owner'));
    expect(groups(menu)).toEqual(OWNER);
    expect(mixedIconGroups(menu)).toBe(0);
  });

  it('行程卡：和詳情相同，最後多一組刪除行程', () => {
    const menu = openCard(trip('owner'));
    expect(groups(menu)).toEqual([...OWNER, ['刪除行程']]);
    expect(mixedIconGroups(menu)).toBe(0);
  });

  it('共編成員：沒有歸檔與刪除', () => {
    expect(groups(openCard(trip('member')))).toEqual(OWNER.slice(0, 3));
  });

  it('檢視成員：只剩能看的項目', () => {
    expect(groups(openCard(trip('viewer')))).toEqual([['共編', '健檢'], ['行程筆記'], ['列印', '下載 PDF', '匯出 JSON']]);
  });

  it('行程卡右鍵：沒有異動紀錄', () => {
    render(<MemoryRouter><Card t={trip('owner')} /></MemoryRouter>);
    fireEvent.contextMenu(screen.getByTestId('card'));
    expect(groups(screen.getByTestId('trip-card-menu-t1'))).toEqual([['分享', '共編', '健檢'], ['編輯行程', '行程筆記'], ['刪除行程']]);
  });

  it('已歸檔的行程：歸檔換成取消歸檔', () => {
    expect(groups(openDetail(trip('owner', { archivedAt: '2026-01-01' })))[3]).toEqual(['取消歸檔']);
  });

  it('行程卡可以下載 PDF、匯出 JSON', () => {
    const menu = openCard(trip('owner'));
    fireEvent.click(screen.getByRole('menuitem', { name: '匯出 JSON', hidden: true }));
    expect(downloadTrip).toHaveBeenCalledWith({ tripId: 't1', name: '沖繩', format: 'json' });
    expect(menu.querySelector('[role="menuitem"]')).toBeNull();
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-t1'));
    fireEvent.click(screen.getByRole('menuitem', { name: '下載 PDF', hidden: true }));
    expect(downloadTrip).toHaveBeenLastCalledWith({ tripId: 't1', name: '沖繩', format: 'pdf' });
  });

  it.each([
    ['共編', '/trip/t1/collab'], ['健檢', '/trip/t1/health'], ['編輯行程', '/trip/t1/edit'],
    ['行程筆記', '/trip/t1/notes'], ['列印', '/trip/t1/print'], ['異動紀錄', '/trip/t1/history'],
  ])('詳情的「%s」打開 %s', (name, path) => {
    openDetail(trip('owner'));
    fireEvent.click(screen.getByRole('menuitem', { name, hidden: true }));
    expect(screen.getByTestId('loc')).toHaveTextContent(path);
  });

  it('調整順序：打開行程並進入排序模式', () => {
    openCard(trip('owner'));
    fireEvent.click(screen.getByRole('menuitem', { name: '調整順序', hidden: true }));
    expect(screen.getByTestId('loc')).toHaveTextContent('/trips?selected=t1&sort=1');
  });
});

const ENTRY = { id: 7, startTime: '09:00', endTime: '10:00', title: '首里城', stopPois: [{ poiId: 1, sortOrder: 1, name: '首里城' }], locations: [{ name: '首里城' }] } as TimelineEntryData;
const DAYS = [{ dayNum: 1, dayId: 1 }, { dayNum: 2, dayId: 2 }] as unknown as React.ComponentProps<typeof TripDaysContext.Provider>['value'];
function renderRow({ canEdit = true, days = DAYS, entry = ENTRY, ...extra }: { canEdit?: boolean; days?: typeof DAYS; entry?: TimelineEntryData } & Partial<React.ComponentProps<typeof RailRow>> = {}) {
  render(
    <MemoryRouter><TripIdContext.Provider value="t1"><TripDaysContext.Provider value={days}>
      <EntryEditAccessContext.Provider value={canEdit}>
        <RailRow entry={entry} index={1} dayId={1} expanded={false} onToggle={() => {}} isPast={false} isNow={false} isLast={false} sortMode={false} onEnterSortMode={() => {}} stopNumber={2} {...extra} />
      </EntryEditAccessContext.Provider>
    </TripDaysContext.Provider></TripIdContext.Provider></MemoryRouter>,
  );
}
function openStop(opts?: Parameters<typeof renderRow>[0]) {
  renderRow(opts);
  fireEvent.click(screen.getByTestId('timeline-rail-menu-7'));
  return screen.getByTestId('rail-menu-7');
}
const STOP = [
  ['在地圖開啟'],
  ['編輯停留點', '編輯備註', '換景點'],
  ['調整順序', '上移一格', '下移一格', '移到其他天', '複製到其他天'],
  ['刪除停留點'],
];

describe('停留點選單', () => {
  it('依地圖、編輯、排序與移動、刪除分組；排序那組整組沒有圖示', () => {
    const menu = openStop();
    expect(groups(menu)).toEqual(STOP);
    expect(mixedIconGroups(menu)).toBe(0);
    expect(screen.getByTestId('timeline-rail-menu-sort-7').querySelector('.svg-icon')).toBeNull();
  });

  it('暫時不能用的項目變淡：第一格不能上移、最後一格不能下移、只有一天不能移動、沒有位置不能開地圖', () => {
    const menu = openStop({ index: 0, isLast: true, days: DAYS.slice(0, 1), entry: { ...ENTRY, locations: [] } as TimelineEntryData });
    expect(groups(menu)).toEqual([['~在地圖開啟'], STOP[1], ['調整順序', '~上移一格', '~下移一格', '~移到其他天', '~複製到其他天'], STOP[3]]);
  });

  it('檢視成員：只有在地圖開啟', () => {
    expect(groups(openStop({ canEdit: false }))).toEqual([['在地圖開啟']]);
  });

  it('右鍵：精簡成三組，每一項都在「…」裡', () => {
    renderRow();
    fireEvent.contextMenu(screen.getByTestId('timeline-rail-row-7'));
    const menu = screen.getByTestId('rail-menu-7');
    expect(groups(menu)).toEqual([['在地圖開啟'], ['編輯停留點', '移到其他天'], ['刪除停留點']]);
    expect(mixedIconGroups(menu)).toBe(0);
    for (const label of groups(menu).flat()) expect(STOP.flat()).toContain(label);
  });

  it('排序模式：沒有「…」，列上只剩把手', () => {
    renderRow({ sortMode: true });
    expect(screen.queryByTestId('timeline-rail-menu-7')).toBeNull();
  });
});

describe('長按', () => {
  function Host({ onOpen }: { onOpen: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    return (
      <div ref={ref} data-testid="target" onClick={onOpen}>
        <span>沖繩</span><button type="button" aria-haspopup="menu">…</button>
        <RailRowMenu menuId="m" label="沖繩" hideTrigger contextTargetRef={ref} items={[{ kind: 'item', label: '編輯', onSelect: () => {} }]} />
      </div>
    );
  }
  const touch = { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 20, clientY: 20 };
  const pointer = (el: Element, type: string, init: object = {}) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, ...touch, ...init });
    for (const [k, v] of Object.entries({ ...touch, ...init })) Object.defineProperty(e, k, { value: v });
    act(() => { el.dispatchEvent(e); });
  };
  function setup() {
    vi.useFakeTimers();
    const onOpen = vi.fn();
    render(<Host onOpen={onOpen} />);
    return { onOpen, target: screen.getByTestId('target') };
  }
  const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

  it('按住就開選單，放開時不會打開這一項；下一次點擊照常', () => {
    const { onOpen, target } = setup();
    pointer(target, 'pointerdown');
    wait(400);
    expect(screen.queryByTestId('m')).toBeNull();
    wait(200);
    expect(screen.getByTestId('m')).toBeInTheDocument();
    pointer(target, 'pointerup');
    fireEvent.click(target);
    expect(onOpen).not.toHaveBeenCalled();
    pointer(target, 'pointerdown');
    pointer(target, 'pointerup');
    fireEvent.click(target);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('捲動、提早放開、用滑鼠按住、按在按鈕上都不算長按', () => {
    const { target } = setup();
    pointer(target, 'pointerdown'); pointer(target, 'pointermove', { clientY: 40 }); wait(1000);
    pointer(target, 'pointerdown'); pointer(target, 'pointerup'); wait(1000);
    pointer(target, 'pointerdown', { pointerType: 'mouse' }); wait(1000);
    pointer(target.querySelector('button')!, 'pointerdown'); wait(1000);
    expect(screen.queryByTestId('m')).toBeNull();
  });

  it('行程卡長按：三組常用項目，每一項都在「…」裡', () => {
    vi.useFakeTimers();
    render(<MemoryRouter><Card t={trip('owner')} /></MemoryRouter>);
    pointer(screen.getByTestId('card'), 'pointerdown');
    wait(600);
    const short = groups(screen.getByTestId('trip-card-menu-t1'));
    expect(short).toEqual([['分享', '共編', '健檢'], ['編輯行程', '行程筆記'], ['刪除行程']]);
    for (const label of short.flat()) expect([...OWNER.flat(), '刪除行程']).toContain(label);
  });
});
