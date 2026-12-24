/**
 * 同一份畫面換位置（右欄 ↔ 整頁）時只搬 DOM、不重新掛載（#1926）。
 *
 * React 的 portal 換了 container 就會整個重新掛載，所以 container 固定用同一個 div，
 * 由目前的 <MovableSlot> 把它接進版面。<MovableSlot> 要排在 createPortal 前面：
 * 先接上版面，裡面的 autoFocus 才有作用。
 */
import { useCallback, useState } from 'react';

export function useMovableHost(): HTMLDivElement {
  const [host] = useState(() => {
    const el = document.createElement('div');
    el.className = 'tp-movable-host';
    return el;
  });
  return host;
}

export function MovableSlot({ host, testId }: { host: HTMLDivElement; testId?: string }) {
  const attach = useCallback((el: HTMLDivElement | null) => { el?.appendChild(host); }, [host]);
  return <div ref={attach} className="tp-movable-host" data-testid={testId} />;
}
