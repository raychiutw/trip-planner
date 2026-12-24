import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { parsePath, useLocation, useNavigate, useNavigationType, type Location } from 'react-router-dom';
import { MovableSlot, useMovableHost } from '../components/shell/MovableHost';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MQ_WIDE } from '../lib/breakpoints';
import { canBeSheetBackground, canBeStopSheetBackground, defaultSheetBackground, isSheetPath, isStopSheetPath } from '../lib/sheetRoutes';

interface SheetRouteValue {
  /** 主畫面的位置；視窗開著時是它下面那一頁。 */
  background: Location;
  /** 視窗的位置，沒開時是 null。 */
  sheet: Location | null;
  /** 視窗的內容放在右欄（720 以上的停留點操作），不蓋住主畫面。 */
  pane: boolean;
  /** 會在視窗與右欄之間搬動的內容放這裡；固定用同一個元素，搬動時才不會重新掛載。 */
  host: HTMLDivElement | null;
  /** 打開視窗的按鈕；右欄開啟時主區會重畫，畫好後就讀不到它了。 */
  opener: Element | null;
  close: () => void;
  isClosing: () => boolean;
}

/** 一筆瀏覽紀錄離下面那一頁有幾步；null＝下面那一頁不在紀錄裡（直接打開網址）。 */
type StepsAbovePage = number | null;

export const SHEET_ATTACHED = 'sheetattached';

const SheetRouteContext = createContext<SheetRouteValue | null>(null);
const CoveredContext = createContext(false);

export function useSheetRoute(): SheetRouteValue | null {
  return useContext(SheetRouteContext);
}

/** 主畫面的位置。視窗開著時不是網址列的位置。 */
export function useBackgroundLocation(): Location {
  const location = useLocation();
  return useContext(SheetRouteContext)?.background ?? location;
}

/** 目前這一頁是否被有網址的視窗蓋住：蓋住時不要自己換頁。 */
export function useCoveredBySheet(): boolean {
  return useContext(CoveredContext);
}

/** 關閉有網址的視窗，回到下面那一頁。 */
export function useCloseSheet(): () => void {
  const route = useContext(SheetRouteContext);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const fallback = useCallback(() => navigate(defaultSheetBackground(pathname), { replace: true }), [navigate, pathname]);
  return route?.close ?? fallback;
}

/** 從有網址的下一步返回：推進來的退一頁，直接打開的換成上一層的網址。 */
export function useSheetStepBack(): (parent: string) => void {
  const navigate = useNavigate();
  const { state } = useLocation();
  const pushed = ((state as { depth?: number } | null)?.depth ?? 1) > 1;
  return useCallback((parent) => {
    if (pushed) navigate(-1);
    else navigate(parent, { replace: true });
  }, [navigate, pushed]);
}

function toLocation(path: string): Location {
  const { pathname = '/', search = '', hash = '' } = parsePath(path);
  return { pathname, search, hash, state: null, key: 'sheet-background' };
}

export function SheetRouteProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const isWide = useMediaQuery(MQ_WIDE);
  const host = useMovableHost();
  const sheetOpen = isSheetPath(location.pathname);
  const stopSheet = isStopSheetPath(location.pathname);
  const pane = stopSheet && isWide;
  const [lastPage, setLastPage] = useState<Location | null>(null);
  const [opened, setOpened] = useState<{ key: string; steps: StepsAbovePage; opener: Element | null } | null>(null);
  const [visited, setVisited] = useState<ReadonlyMap<string, StepsAbovePage>>(new Map());
  const closingKeyRef = useRef<string | null>(null);

  if (!sheetOpen && canBeSheetBackground(location.pathname) && lastPage !== location) setLastPage(location);
  if (!sheetOpen && opened) setOpened(null);
  const page = lastPage && (!stopSheet || canBeStopSheetBackground(lastPage.pathname)) ? lastPage : null;
  if (sheetOpen && opened?.key !== location.key) {
    const below = opened ? opened.steps : navigationType === 'PUSH' && page ? 0 : null;
    const steps = navigationType === 'POP'
      ? visited.get(location.key) ?? null
      : below === null || navigationType === 'REPLACE' ? below : below + 1;
    setOpened({ key: location.key, steps, opener: opened ? opened.opener : document.activeElement });
    setVisited(new Map(visited).set(location.key, steps));
  }

  const fallback = useMemo(() => toLocation(defaultSheetBackground(location.pathname)), [location.pathname]);
  const below = page ?? fallback;
  const steps = opened?.steps ?? null;
  const opener = opened?.opener ?? null;
  const close = useCallback(() => {
    closingKeyRef.current = location.key;
    if (steps !== null) navigate(-steps);
    else navigate(`${below.pathname}${below.search}${below.hash}`, { replace: true });
  }, [below, location.key, navigate, steps]);
  const isClosing = useCallback(() => closingKeyRef.current === location.key, [location.key]);

  const value = useMemo<SheetRouteValue>(
    () => ({ background: sheetOpen && !pane ? below : location, sheet: sheetOpen ? location : null, pane, host: stopSheet ? host : null, opener, close, isClosing }),
    [below, sheetOpen, stopSheet, pane, host, opener, location, close, isClosing],
  );
  return <SheetRouteContext.Provider value={value}>{children}</SheetRouteContext.Provider>;
}

/** 包住主畫面，讓裡面的頁面知道自己被視窗蓋住。 */
export function SheetBackground({ children }: { children: ReactNode }) {
  const route = useSheetRoute();
  return <CoveredContext.Provider value={!!route?.sheet && !route.pane}>{children}</CoveredContext.Provider>;
}

/** 右欄：把停留點操作的內容接進來。 */
export function SheetPane() {
  const host = useSheetRoute()?.host;
  useEffect(() => { host?.dispatchEvent(new Event(SHEET_ATTACHED)); }, [host]);
  return host ? <MovableSlot host={host} /> : null;
}
