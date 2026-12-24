import { useEffect, type RefObject } from 'react';

const CLOSE_DISTANCE = 90;

function startsInScrolledContent(target: Element, panel: HTMLElement): boolean {
  for (let el: Element | null = target; el && panel.contains(el); el = el.parentElement) {
    if (el.scrollTop > 0) return true;
  }
  return false;
}

/** 手指往下拖動面板；放開時超過 90px 就呼叫 onClose，不到就彈回。內容捲到頂才開始拖。 */
export function useSwipeDownToClose(panelRef: RefObject<HTMLElement | null>, onClose: () => void, enabled = true): void {
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || !enabled) return;
    let start: { x: number; y: number } | null = null;
    let distance = 0;
    const settle = () => {
      start = null;
      distance = 0;
      panel.style.transform = '';
      panel.classList.remove('is-dragging');
    };
    const onStart = (e: TouchEvent) => {
      settle();
      const target = e.target as Element;
      if (e.touches.length !== 1 || target.closest('textarea, [data-no-swipe]') || startsInScrolledContent(target, panel)) return;
      start = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.touches[0]!.clientX - start.x;
      const dy = e.touches[0]!.clientY - start.y;
      if (distance === 0 && (dy <= 0 || Math.abs(dx) > dy)) { start = null; return; }
      distance = Math.max(0, dy);
      if (e.cancelable) e.preventDefault();
      panel.classList.add('is-dragging');
      panel.style.transform = `translateY(${distance}px)`;
    };
    const onEnd = () => {
      const close = !!start && distance > CLOSE_DISTANCE;
      settle();
      if (close) onClose();
    };
    panel.addEventListener('touchstart', onStart, { passive: true });
    panel.addEventListener('touchmove', onMove, { passive: false });
    panel.addEventListener('touchend', onEnd);
    panel.addEventListener('touchcancel', settle);
    return () => {
      panel.removeEventListener('touchstart', onStart);
      panel.removeEventListener('touchmove', onMove);
      panel.removeEventListener('touchend', onEnd);
      panel.removeEventListener('touchcancel', settle);
    };
  }, [panelRef, onClose, enabled]);
}
