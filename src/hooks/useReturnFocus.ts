import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { restoreFocus } from './useSheetBehavior';

/** 每一筆瀏覽紀錄是按哪顆按鈕打開的；只留沒有內容的複本，靠 id 或 data-testid 找回重畫後的同一顆。 */
const openers = new Map<string, HTMLElement>();

/** 掛在一直存在的外層：換頁的當下記住目前焦點，那時舊頁面還在。 */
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

/** 整頁或右欄離開後，焦點回到打開它的按鈕。 */
export function useReturnFocus() {
  const { key } = useLocation();
  const keyRef = useRef(key);
  keyRef.current = key;
  useEffect(() => () => {
    const opener = openers.get(keyRef.current);
    if (opener) restoreFocus(opener);
  }, []);
}
