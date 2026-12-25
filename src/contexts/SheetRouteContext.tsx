import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { parsePath, useLocation, useNavigate, useNavigationType, type Location } from 'react-router-dom';
import { MovableSlot, useMovableHost } from '../components/shell/MovableHost';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useTrackOpeners } from '../hooks/useReturnFocus';
import { MQ_WIDE } from '../lib/breakpoints';
import { canBeSheetBackground, defaultSheetBackground, isSheetPath, isStopSheetPath } from '../lib/sheetRoutes';

interface SheetRouteValue {
  background: Location;
  sheet: Location | null;
  pane: boolean;
  host: HTMLDivElement | null;
  opener: Element | null;
  close: () => void;
  isClosing: () => boolean;
}

type StepsAbovePage = number | null;

export const SHEET_ATTACHED = 'sheetattached';

const SheetRouteContext = createContext<SheetRouteValue | null>(null);
const CoveredContext = createContext(false);

export function useSheetRoute(): SheetRouteValue | null {
  return useContext(SheetRouteContext);
}

export function useBackgroundLocation(): Location {
  const location = useLocation();
  return useContext(SheetRouteContext)?.background ?? location;
}

export function useCoveredBySheet(): boolean {
  return useContext(CoveredContext);
}

export function useCloseSheet(): () => void {
  const route = useContext(SheetRouteContext);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const fallback = useCallback(() => navigate(defaultSheetBackground(pathname), { replace: true }), [navigate, pathname]);
  return route?.close ?? fallback;
}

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
  useTrackOpeners();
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
  if (sheetOpen && opened?.key !== location.key) {
    const below = opened ? opened.steps : navigationType === 'PUSH' && lastPage ? 0 : null;
    const steps = navigationType === 'POP'
      ? visited.get(location.key) ?? null
      : below === null || navigationType === 'REPLACE' ? below : below + 1;
    setOpened({ key: location.key, steps, opener: opened ? opened.opener : document.activeElement });
    setVisited(new Map(visited).set(location.key, steps));
  }

  const fallback = useMemo(() => toLocation(defaultSheetBackground(location.pathname)), [location.pathname]);
  const below = lastPage ?? fallback;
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

export function SheetBackground({ children }: { children: ReactNode }) {
  const route = useSheetRoute();
  return <CoveredContext.Provider value={!!route?.sheet && !route.pane}>{children}</CoveredContext.Provider>;
}

export function SheetPane() {
  const host = useSheetRoute()?.host;
  useEffect(() => { host?.dispatchEvent(new Event(SHEET_ATTACHED)); }, [host]);
  return host ? <MovableSlot host={host} /> : null;
}
