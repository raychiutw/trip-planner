import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { restoreFocus } from './useSheetBehavior';

const openers = new Map<string, HTMLElement>();

export function useTrackOpeners() {
  const { key } = useLocation();
  const lastKeyRef = useRef(key);
  if (lastKeyRef.current === key) return;
  lastKeyRef.current = key;
  const active = document.activeElement;
  if (!openers.has(key) && active instanceof HTMLElement && (active.id || active.dataset.testid)) {
    openers.set(key, active.cloneNode(false) as HTMLElement);
  }
}

export function useReturnFocus() {
  const { key } = useLocation();
  const keyRef = useRef(key);
  keyRef.current = key;
  useEffect(() => () => {
    const opener = openers.get(keyRef.current);
    if (opener) restoreFocus(opener);
  }, []);
}
