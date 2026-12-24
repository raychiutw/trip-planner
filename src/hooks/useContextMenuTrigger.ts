/**
 * 右鍵 / 長按 / Shift+F10 / 選單鍵 / Delete 的共用綁定（#1694、#1695）：所有卡片的選單（RailRowMenu、TripCardMenu）
 * 都走這一支，不各寫一套。`openAt` 收游標座標（鍵盤則為元素左側垂直置中）；
 * 長按時手指還按著就會呼叫，`held` 是 true。`onDeleteKey` 沒傳＝沒有 Delete 行為。
 */
import { useEffect, useRef } from 'react';

import { isEditableTarget } from '../lib/isEditableTarget';
export { isEditableTarget };

const HOLD_MS = 480;
const HOLD_SLOP = 10;

export function useContextMenuTrigger(
  targetRef: React.RefObject<HTMLElement | null> | undefined,
  openAt: (x: number, y: number, held?: boolean) => void,
  onDeleteKey?: () => void,
) {
  const openRef = useRef(openAt);
  const deleteRef = useRef(onDeleteKey);
  openRef.current = openAt;
  deleteRef.current = onDeleteKey;
  useEffect(() => {
    const el = targetRef?.current;
    if (!el) return;
    const doc = el.ownerDocument;
    let hold: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
    let held = false;
    const keepsNative = (target: EventTarget | null) => {
      // 列內的連結保留瀏覽器原生選單；列本身就是連結（側欄行程列）則照開。
      const link = (target as HTMLElement).closest('a[href]');
      return isEditableTarget(target) || !!(link && link !== el) || !!(target as HTMLElement).closest('[role="menu"], [data-no-context-menu]');
    };
    const swallowClick = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
    const cancelHold = () => { if (hold) clearTimeout(hold.timer); hold = null; };
    const openHeld = () => {
      if (!hold) return;
      const { x, y } = hold;
      cancelHold();
      held = true;
      // 放開手指時的 click 不能打開這一列，也不能選到剛好在手指下的選單項目。
      doc.addEventListener('click', swallowClick, true);
      openRef.current(x, y, true);
    };
    const onDown = (e: PointerEvent) => {
      cancelHold();
      if (e.pointerType === 'mouse' || !e.isPrimary || keepsNative(e.target) || (e.target as HTMLElement).closest('[aria-haspopup]')) return;
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(openHeld, HOLD_MS) };
    };
    const onMove = (e: PointerEvent) => {
      if (hold && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_SLOP) cancelHold();
    };
    const endHeld = () => { held = false; doc.removeEventListener('click', swallowClick, true); };
    const onCtx = (e: MouseEvent) => {
      if (held) { e.preventDefault(); return; }
      if (keepsNative(e.target)) return;
      e.preventDefault();
      if (hold) { openHeld(); return; }
      const { clientX: x, clientY: y } = e;
      // WebKit 在按下時就送 contextmenu，之後的 pointerup 會把剛開的 popover 當成「點外面」關掉；
      // 按鍵還沒放開就等放開之後再開（Chromium／鍵盤 buttons 為 0，照舊立即開）。
      if (e.buttons) {
        const done = () => { doc.removeEventListener('pointerup', done, true); doc.removeEventListener('pointercancel', done, true); setTimeout(() => openRef.current(x, y), 0); };
        doc.addEventListener('pointerup', done, true);
        doc.addEventListener('pointercancel', done, true);
      } else openRef.current(x, y);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat || isEditableTarget(e.target) || (e.target as HTMLElement).closest('[data-no-context-menu]')) return;
      if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
        e.preventDefault();
        const r = el.getBoundingClientRect();
        openRef.current(r.left + 16, r.top + r.height / 2);
      } else if (e.key === 'Delete' && deleteRef.current && !(e.target instanceof HTMLInputElement && e.target.type === 'checkbox')) {
        e.preventDefault();
        deleteRef.current();
      }
    };
    el.dataset.contextMenu = '';
    el.addEventListener('contextmenu', onCtx);
    el.addEventListener('keydown', onKey);
    doc.addEventListener('pointerdown', endHeld, true);
    doc.addEventListener('keydown', endHeld, true);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', cancelHold);
    el.addEventListener('pointercancel', cancelHold);
    return () => {
      cancelHold();
      endHeld();
      delete el.dataset.contextMenu;
      el.removeEventListener('contextmenu', onCtx);
      el.removeEventListener('keydown', onKey);
      doc.removeEventListener('pointerdown', endHeld, true);
      doc.removeEventListener('keydown', endHeld, true);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', cancelHold);
      el.removeEventListener('pointercancel', cancelHold);
    };
  }, [targetRef]);
}
