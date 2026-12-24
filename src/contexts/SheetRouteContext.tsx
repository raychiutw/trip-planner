import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { parsePath, useLocation, useNavigate, useNavigationType, type Location } from 'react-router-dom';
import { canBeSheetBackground, defaultSheetBackground, isSheetPath } from '../lib/sheetRoutes';

interface SheetRouteValue {
  /** 主畫面的位置；視窗開著時是它下面那一頁。 */
  background: Location;
  /** 視窗的位置，沒開時是 null。 */
  sheet: Location | null;
  close: () => void;
  isClosing: () => boolean;
}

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

function toLocation(path: string): Location {
  const { pathname = '/', search = '', hash = '' } = parsePath(path);
  return { pathname, search, hash, state: null, key: 'sheet-background' };
}

export function SheetRouteProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const sheetOpen = isSheetPath(location.pathname);
  const [lastPage, setLastPage] = useState<Location | null>(null);
  const [opened, setOpened] = useState<{ key: string; onTop: boolean } | null>(null);
  const closingKeyRef = useRef<string | null>(null);

  if (!sheetOpen && canBeSheetBackground(location.pathname) && lastPage !== location) setLastPage(location);
  if (!sheetOpen && opened) setOpened(null);
  if (sheetOpen && opened?.key !== location.key) {
    setOpened({ key: location.key, onTop: navigationType === 'PUSH' && lastPage !== null });
  }

  const fallback = useMemo(() => toLocation(defaultSheetBackground(location.pathname)), [location.pathname]);
  const background = sheetOpen ? lastPage ?? fallback : location;
  const onTop = !!opened?.onTop;
  const close = useCallback(() => {
    closingKeyRef.current = location.key;
    if (onTop) navigate(-1);
    else navigate(`${background.pathname}${background.search}${background.hash}`, { replace: true });
  }, [background, location.key, navigate, onTop]);
  const isClosing = useCallback(() => closingKeyRef.current === location.key, [location.key]);

  const value = useMemo<SheetRouteValue>(
    () => ({ background, sheet: sheetOpen ? location : null, close, isClosing }),
    [background, sheetOpen, location, close, isClosing],
  );
  return <SheetRouteContext.Provider value={value}>{children}</SheetRouteContext.Provider>;
}

/** 包住主畫面，讓裡面的頁面知道自己被視窗蓋住。 */
export function SheetBackground({ children }: { children: ReactNode }) {
  const covered = !!useSheetRoute()?.sheet;
  return <CoveredContext.Provider value={covered}>{children}</CoveredContext.Provider>;
}
