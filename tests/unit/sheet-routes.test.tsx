import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { createMemoryRouter, Link, Navigate, Route, RouterProvider, Routes, useLocation, useNavigate } from 'react-router-dom';
import FormSheet from '../../src/components/form/FormSheet';
import { SheetBackground, SheetRouteProvider, useBackgroundLocation, SheetPane, useCloseSheet, useSheetRoute, useSheetStepBack } from '../../src/contexts/SheetRouteContext';
import { canBeSheetBackground, defaultSheetBackground, isSheetPath, legacyAddStopTarget } from '../../src/lib/sheetRoutes';
import { useRequireAuth } from '../../src/hooks/useRequireAuth';

const currentUser = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: currentUser.user, reload: () => {} }) }));

const mounts = vi.fn();
function ListPage() {
  useRequireAuth();
  const { pathname, search } = useLocation();
  useEffect(() => { mounts(); }, []);
  return <p>{`背景 ${pathname}${search}`}<Link to="/trips/new">新增</Link></p>;
}
function SheetPage({ dirty }: { dirty: boolean }) {
  useRequireAuth();
  const close = useCloseSheet();
  const navigate = useNavigate();
  return (
    <FormSheet routed title="新增行程" testId="sheet" dirty={dirty} onClose={close} submit={{ label: '建立', onSubmit: () => navigate('/trips?selected=new', { replace: true }) }}>
      <input aria-label="名稱" />
      <button type="button" onClick={close}>直接關閉</button>
    </FormSheet>
  );
}
function Main() {
  const background = useBackgroundLocation();
  return (
    <SheetBackground>
      <Routes location={background}>
        <Route path="/login" element={<p>登入頁</p>} />
        <Route path="*" element={<ListPage />} />
      </Routes>
    </SheetBackground>
  );
}
function Overlay({ dirty }: { dirty: boolean }) {
  const sheet = useSheetRoute()?.sheet;
  return sheet ? <Routes location={sheet}><Route path="*" element={<SheetPage dirty={dirty} />} /></Routes> : null;
}
function open(entries: string[], dirty = false) {
  const router = createMemoryRouter([{ path: '*', element: <SheetRouteProvider><Main /><Overlay dirty={dirty} /></SheetRouteProvider> }], { initialEntries: entries });
  render(<RouterProvider router={router} />);
  const at = () => router.state.location.pathname + router.state.location.search;
  return { router, at };
}

beforeEach(() => {
  mounts.mockReset();
  currentUser.user = { id: 'u1' };
  window.scrollTo = vi.fn();
});

describe('有網址的視窗疊在前一個畫面上', () => {
  it('打開時網址是視窗的，下面那一頁不重新載入；關閉回到原網址', async () => {
    const { router, at } = open(['/trips?selected=a']);
    await act(async () => { fireEvent.click(screen.getByText('新增')); });
    expect(at()).toBe('/trips/new');
    expect(screen.getByText(/背景 \/trips\?selected=a/)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '取消' })); });
    expect(at()).toBe('/trips?selected=a');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mounts).toHaveBeenCalledTimes(1);
    await act(async () => { await router.navigate(1); });
    expect(at()).toBe('/trips/new');
  });

  it('直接打開網址：下面放預設畫面，關閉後不會離開網站', async () => {
    const { at } = open(['/trip/t1/edit']);
    expect(screen.getByText(/背景 \/trips\?selected=t1/)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '取消' })); });
    expect(at()).toBe('/trips?selected=t1');
  });

  it('改過內容：捨棄後回到原網址；由程式關閉不再詢問', async () => {
    const { at } = open(['/map'], true);
    await act(async () => { fireEvent.click(screen.getByText('新增')); });
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(at()).toBe('/trips/new');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '捨棄變更' })); });
    expect(at()).toBe('/map');
    await act(async () => { fireEvent.click(screen.getByText('新增')); });
    await act(async () => { fireEvent.click(screen.getByText('直接關閉')); });
    expect(at()).toBe('/map');
  });

  it('送出後換到結果頁，上一頁不會再打開表單', async () => {
    const { router, at } = open(['/map'], true);
    await act(async () => { fireEvent.click(screen.getByText('新增')); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '建立' })); });
    expect(at()).toBe('/trips?selected=new');
    await act(async () => { await router.navigate(-1); });
    expect(at()).toBe('/map');
  });

  it('沒登入：由視窗決定登入後回到哪裡', async () => {
    currentUser.user = null;
    const { at } = open(['/trip/t1/edit']);
    await act(async () => {});
    expect(at()).toBe(`/login?redirect_after=${encodeURIComponent('/trip/t1/edit')}`);
  });
});

it('被視窗蓋住的頁面不自己轉去登入（視窗的程式可能比它晚載入）', async () => {
  currentUser.user = null;
  const router = createMemoryRouter([{ path: '*', element: <SheetRouteProvider><Main /></SheetRouteProvider> }], { initialEntries: ['/trips/new'] });
  render(<RouterProvider router={router} />);
  await act(async () => {});
  expect(router.state.location.pathname).toBe('/trips/new');
});

describe('哪些網址是視窗', () => {
  it.each([
    ['/trips/new', true], ['/trip/a/edit', true], ['/trip/a/add-stop', true], ['/trip/a/expense/conflicts', true], ['/trip/a/expense', false], ['/trips', false],
    ['/trip/a/stop/1/edit', true], ['/trip/a/stop/1/places', true], ['/trip/a/stop/1/place-info', true], ['/trip/a/stop/1/move', true], ['/trip/a/stop/1/copy', true], ['/trip/a/stop/1/change-poi', true],
    ['/trip/a/stop/0/change-poi', false], ['/trip/a/stop/1/map', false], ['/trip/a/stop/1', false],
    ['/developer/apps/tp_a/edit', true], ['/developer/apps/new', false], ['/developer/apps', false],
  ])('%s → %s', (path, expected) => expect(isSheetPath(path)).toBe(expected));

  it.each([
    ['/trips', true], ['/trip/a/notes', true], ['/map', true], ['/login', false], ['/account', false], ['/trip/a/print', false], ['/trips/new', false],
    ['/trip/a/add-stop', false], ['/trip/a/add-entry', false], ['/trip/a/add-custom-stop', false], ['/trip/a/stop/0/change-poi', false], ['/trip/a/stop/10/change-poi', false],
    ['/developer/apps', true], ['/developer/apps/new', false],
  ])('%s 可以留在下面：%s', (path, expected) => expect(canBeSheetBackground(path)).toBe(expected));

  it('預設畫面', () => {
    expect(defaultSheetBackground('/trips/new')).toBe('/trips');
    expect(defaultSheetBackground('/trip/a%20b/edit')).toBe('/trips?selected=a%20b');
    expect(defaultSheetBackground('/trip/a%20b/add-stop')).toBe('/trips?selected=a%20b');
    expect(defaultSheetBackground('/trip/a%20b/expense/conflicts')).toBe('/trip/a%20b/expense');
    expect(defaultSheetBackground('/developer/apps/tp_a/edit')).toBe('/developer/apps');
    expect(defaultSheetBackground('/trip/a/stop/1/move')).toBe('/trips?selected=a');
  });
});

describe('停留點的操作：手機疊在前一頁上，720 以上在右欄', () => {
  let setWide: (wide: boolean) => void;
  beforeEach(() => {
    let wide = false;
    const listeners = new Set<(e: { matches: boolean }) => void>();
    vi.stubGlobal('matchMedia', () => ({
      get matches() { return wide; },
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.delete(fn),
    }));
    setWide = (next) => { wide = next; act(() => listeners.forEach((fn) => fn({ matches: next }))); };
  });
  afterEach(() => vi.unstubAllGlobals());

  function StopPage() {
    const close = useCloseSheet();
    const back = useSheetStepBack();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const places = pathname.endsWith('/places');
    return (
      <FormSheet
        routed
        title="編輯停留點"
        testId="stop"
        onClose={close}
        autosave={{ pending: false, flush: async () => true }}
        step={places ? { title: '管理地點', onBack: () => back('/trip/t1/stop/1/edit'), content: null, routed: true } : null}
      >
        <textarea aria-label="說明" />
        <button type="button" onClick={() => navigate('/trip/t1/stop/1/places', { state: { depth: 2 } })}>管理地點</button>
        <button type="button" onClick={() => navigate('/trip/t1/stop/1/copy', { replace: true })}>換網址</button>
      </FormSheet>
    );
  }
  function Page() {
    const { pathname, search } = useLocation();
    return <main>{`主畫面 ${pathname}${search}`}<Link to="/trip/t1/stop/1/edit">編輯</Link></main>;
  }
  function StopMain() {
    return (
      <SheetBackground>
        <Routes location={useBackgroundLocation()}>
          <Route path="/trip/:tripId/stop/:entryId/:action" element={<><Page /><aside><SheetPane /></aside></>} />
          <Route path="*" element={<Page />} />
        </Routes>
      </SheetBackground>
    );
  }
  function StopOverlay() {
    return useSheetRoute()?.sheet ? <StopPage /> : null;
  }
  function openStop(entries: string[]) {
    const router = createMemoryRouter([{ path: '*', element: <SheetRouteProvider><StopMain /><StopOverlay /></SheetRouteProvider> }], { initialEntries: entries });
    render(<RouterProvider router={router} />);
    return { router, at: () => router.state.location.pathname + router.state.location.search };
  }
  const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
  const openEdit = () => act(async () => { fireEvent.click(screen.getByText('編輯')); });

  it('手機：視窗疊在行程上，跨過 720 移到右欄，輸入中的內容還在', async () => {
    openStop(['/trips?selected=t1']);
    await openEdit();
    expect(screen.getByText(/主畫面 \/trips\?selected=t1/)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    fireEvent.change(screen.getByLabelText('說明'), { target: { value: '寫到一半' } });
    setWide(true);
    expect(screen.getByText(/主畫面 \/trip\/t1\/stop\/1\/edit/)).toBeInTheDocument();
    expect(document.querySelector('aside')).toContainElement(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-modal');
    expect(screen.getByLabelText('說明')).toHaveValue('寫到一半');
    setWide(false);
    expect(document.querySelector('aside')).toBeNull();
    expect(screen.getByLabelText('說明')).toHaveValue('寫到一半');
  });

  it.each([false, true])('推進下一步與換網址之後，完成仍一次回到原本那頁（寬版：%s）', async (wide) => {
    setWide(wide);
    const { router, at } = openStop(['/map', '/trips?selected=t1']);
    await openEdit();
    await press('管理地點');
    expect(at()).toBe('/trip/t1/stop/1/places');
    await act(async () => { await router.navigate(-1); });
    expect(at()).toBe('/trip/t1/stop/1/edit');
    await press('換網址');
    await press('完成');
    expect(at()).toBe('/trips?selected=t1');
    await act(async () => { await router.navigate(-1); });
    expect(at()).toBe('/map');
  });

  it('從下一步返回：推進來的退一頁，直接打開的回到上一層網址', async () => {
    const { at } = openStop(['/trip/t1/stop/1/places']);
    await press('返回');
    expect(at()).toBe('/trip/t1/stop/1/edit');
    await press('完成');
    expect(at()).toBe('/trips?selected=t1');
  });

  it('從新增流程過來：關閉後回到行程，不回到新增頁', async () => {
    const { router, at } = openStop(['/trip/t1/stop/0/change-poi?mode=new']);
    await act(async () => { await router.navigate('/trip/t1/stop/1/edit', { replace: true }); });
    expect(screen.getByText(/主畫面 \/trips\?selected=t1/)).toBeInTheDocument();
    await press('完成');
    expect(at()).toBe('/trips?selected=t1');
  });
});

describe('舊的新增停留點網址', () => {
  it.each([
    ['/trip/a%20b/add-entry', '?day=3', '/trip/a%20b/add-stop?day=3'],
    ['/trip/a/add-entry', '', '/trip/a/add-stop'],
    ['/trip/a/add-custom-stop', '?day=2', '/trip/a/add-stop?day=2&tab=custom'],
    ['/trip/a/stop/0/change-poi', '?mode=new&day=4&tab=favorites', '/trip/a/add-stop?day=4&tab=favorites'],
    ['/trip/a/stop/7/change-poi', '?day=4', null],
    ['/trip/a/add-stop', '?day=4', null],
  ])('%s%s → %s', (path, search, expected) => expect(legacyAddStopTarget(path, search)).toBe(expected));

  it('轉到新視窗後，關閉不會又回到舊網址', async () => {
    function Page() {
      const { pathname, search } = useLocation();
      const target = legacyAddStopTarget(pathname, search);
      return target ? <Navigate to={target} replace /> : <p>{`背景 ${pathname}${search}`}</p>;
    }
    function App() {
      return <><SheetBackground><Routes location={useBackgroundLocation()}><Route path="*" element={<Page />} /></Routes></SheetBackground><Overlay dirty={false} /></>;
    }
    const router = createMemoryRouter([{ path: '*', element: <SheetRouteProvider><App /></SheetRouteProvider> }], { initialEntries: ['/trip/a/add-entry?day=3'] });
    render(<RouterProvider router={router} />);
    await act(async () => {});
    expect(router.state.location.pathname + router.state.location.search).toBe('/trip/a/add-stop?day=3');
    expect(screen.getByText('背景 /trips?selected=a')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '取消' })); });
    expect(router.state.location.pathname + router.state.location.search).toBe('/trips?selected=a');
  });
});
