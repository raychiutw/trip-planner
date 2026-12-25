import { useRef, useEffect, useCallback } from 'react';
import { useBodyScrollLock } from './useBodyScrollLock';
import { FOCUSABLE_SELECTOR as FOCUSABLE } from '../lib/constants';

interface UseSheetBehaviorOptions {
  /**
   * 明確要求「還原到開啟前聚焦的元素」（bottom-sheet pattern）。
   *
   * ⚠ #1160 起這個 flag **不再是還原行為的開關**，只是「明確指定用這條路」。
   * 沒傳 flag 也沒傳 `triggerRef` 時，引擎預設就會還原到開啟當下的
   * `document.activeElement` —— 見下方 focus management 的說明。
   */
  restorePreviousFocus?: boolean;
  /**
   * 觸發按鈕的 ref —— 關閉時聚焦它（QuickPanel pattern），優先於預設的
   * 「還原 activeElement」。有些觸發元件關閉後會重繪，指名 ref 比記快照可靠。
   */
  triggerRef?: React.RefObject<HTMLElement | null>;
  /** 開啟者在視窗掛上前就被換掉時（換路由），由呼叫方先記下；關閉時找回同一顆按鈕。 */
  opener?: Element | null;
  /** Extra callback to run when Escape is pressed (before setIsOpen(false)). */
  onEscape?: () => void;
  /**
   * When true, prevents ALL scroll on the backdrop (wheel + touchmove), not just
   * self-targeted events. QuickPanel needs this; other sheets only block self-targeted.
   * Default: false (self-targeted only).
   */
  preventAllBackdropScroll?: boolean;
  /**
   * Focus this element on open instead of the panel container — e.g. a confirm
   * button (ConfirmSheet a11y: keyboard user hits Enter immediately). Default: panel.
   */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /**
   * When false, Escape must NOT dismiss — e.g. a form mid-submit ("busy" lock, so a
   * stray Escape can't look like a cancel while the request is in flight). Default true.
   */
  canDismiss?: boolean;
  /**
   * When true (default), lock body scroll while open — modal bottom sheet / centered
   * dialog. Set false for a NON-modal surface (desktop right-column operation panel)
   * so the covered content stays scrollable and interactive.
   */
  modal?: boolean;
}

interface UseSheetBehaviorResult {
  /** Attach to the panel/sheet element. */
  panelRef: React.RefObject<HTMLDivElement | null>;
  /** Attach to the backdrop element. */
  backdropRef: React.RefObject<HTMLDivElement | null>;
  /** onKeyDown handler for the panel — implements focus trap. */
  handlePanelKeyDown: (e: React.KeyboardEvent) => void;
}

/*
 * Module-level open-sheet registry — one shared stack across all instances so that
 * only the TOP-most sheet responds to Escape (F12): a nested confirm closes itself,
 * not the whole stack, on one Escape press. (Body scroll-lock is ref-counted inside
 * useBodyScrollLock; nested-modal z-index is handled by portal DOM order.)
 */
const openSheets: symbol[] = [];
function registerSheet(id: symbol) {
  if (!openSheets.includes(id)) openSheets.push(id);
}
function unregisterSheet(id: symbol) {
  const i = openSheets.indexOf(id);
  if (i !== -1) openSheets.splice(i, 1);
}
function isTopSheet(id: symbol): boolean {
  return openSheets.length > 0 && openSheets[openSheets.length - 1] === id;
}

function connectedTrigger(ref?: React.RefObject<HTMLElement | null>): HTMLElement | null {
  // The opener may be replaced while the sheet is open; use the latest ref at close.
  return ref?.current?.isConnected ? ref.current : null;
}

function hasOpenPopover(root: ParentNode | null): boolean {
  try {
    return !!root?.querySelector(':popover-open');
  } catch {
    return false; // 環境不支援 :popover-open
  }
}

function isTypingOutside(panel: HTMLElement | null): boolean {
  const el = document.activeElement;
  const surface = panel?.parentElement?.closest('[role="dialog"]') ?? panel; // 視窗裡的選單：在同一個視窗內輸入不算外面
  return !!el && !surface?.contains(el) && el.matches('input, textarea, select, [contenteditable="true"]');
}

/** 開啟者可能被換掉（換版面時重新掛載）：用 id 或 data-testid 找回同一顆按鈕。 */
export function findReplacement(opener: HTMLElement): HTMLElement | null {
  const { testid } = opener.dataset;
  if (opener.id) return document.getElementById(opener.id);
  return testid ? document.querySelector<HTMLElement>(`[data-testid=${JSON.stringify(testid)}]`) : null;
}

/** 焦點回到開啟者；它不在畫面上時找回同一顆，還沒重畫就等它出現。 */
export function restoreFocus(target: HTMLElement, fallback: HTMLElement | null = null) {
  if (target.isConnected) {
    target.focus();
    return;
  }
  const focusFallback = () => {
    if (fallback?.isConnected && document.activeElement === document.body) {
      if (!fallback.hasAttribute('tabindex')) fallback.tabIndex = -1;
      fallback.focus();
    }
  };
  // A route may remove the opener and mount its replacement only after userinfo loads.
  // Observe a stable ID when one exists; otherwise return to the surviving landmark.
  const replacement = findReplacement(target);
  if (replacement) {
    replacement.focus();
  } else if (target.id || target.dataset.testid) {
    const observer = new MutationObserver(() => {
      const next = findReplacement(target);
      if (!next) return;
      observer.disconnect();
      window.clearTimeout(timeout);
      if (document.activeElement === document.body) next.focus();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timeout = window.setTimeout(() => { observer.disconnect(); focusFallback(); }, 5000);
  } else {
    focusFallback();
  }
}

/**
 * 是否有任何 engine sheet/modal 開啟中（ConfirmModal / AiConsent 等只在開啟時
 * 註冊）。給 OperationShell 桌機 Escape 判斷「內層有 modal 開著就別關整個 panel」——比掃 DOM
 * 找 role=dialog 可靠：sheet 類元件即使關閉也可能常駐 DOM，registry 只記真正開啟的。
 */
export function isAnySheetOpen(): boolean {
  return openSheets.length > 0;
}

/**
 * Shared sheet/overlay behavior engine — the single source for bottom sheets, centered
 * modals, content sheets, and (non-modal) operation panels:
 *
 * 1. Top-most-sheet registry (for nested Escape)
 * 2. Body scroll lock (iOS Safari safe, ref-counted) — only when `modal`
 * 3. Focus management on open/close (optionally to `initialFocusRef`)
 * 4. Escape (top-most only, IME-safe, honors `canDismiss`)
 * 5. Focus trap on Tab key
 * 6. Backdrop scroll prevention (wheel + touchmove, passive: false)
 */
export function useSheetBehavior(
  isOpen: boolean,
  onClose: () => void,
  options: UseSheetBehaviorOptions = {},
): UseSheetBehaviorResult {
  const {
    restorePreviousFocus = false,
    triggerRef,
    opener = null,
    onEscape,
    preventAllBackdropScroll = false,
    initialFocusRef,
    canDismiss = true,
    modal = true,
  } = options;

  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<Element | null>(null);
  const fallbackFocusRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef(opener);
  openerRef.current = opener;
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const idRef = useRef<symbol>(Symbol('sheet'));

  /* 1. Open-sheet registry (top-most tracking for nested Escape) */
  useEffect(() => {
    const id = idRef.current;
    if (isOpen) registerSheet(id);
    else unregisterSheet(id);
    return () => unregisterSheet(id);
  }, [isOpen]);

  /* 2. Body scroll lock — modal surfaces only (non-modal desktop panel stays unlocked) */
  useBodyScrollLock(isOpen && modal);

  /* 3. Focus management on open/close/unmount
   *
   * #1160：焦點還原改成**預設行為**，不再要求呼叫方明確開啟。
   *
   * 原本 `previousFocusRef` 只在 `restorePreviousFocus === true` 時才記，關閉時的
   * 三種情況只處理兩種 —— 兩者都沒傳就**什麼都不做**，鍵盤使用者被丟回文件頂端、
   * 要重新 Tab 一遍才能回到原位。而三個共用對話框（ConfirmModal / InputModal /
   * ConflictModal，共 26 處 JSX 使用）都只傳 `initialFocusRef`，全部落在那一格。
   *
   * 改引擎預設值一次修好全部呼叫點，比逐一改 26 個呼叫點的變更面小得多。
   * **既有兩條明確路徑的行為完全不變** —— 新邏輯只補「兩者都沒傳」的 fallback：
   *   restorePreviousFocus  → 還原 activeElement 快照（不變）
   *   triggerRef            → 聚焦指定的觸發元素（不變，優先於快照）
   *   兩者都沒傳            → **改為**還原 activeElement 快照（原本什麼都不做）
   *
   * 快照改為無條件記錄：成本是一次 `document.activeElement` 讀取，而只在需要時才用。
   */
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = openerRef.current ?? document.activeElement;
    fallbackFocusRef.current = previousFocusRef.current instanceof HTMLElement
      ? previousFocusRef.current.closest<HTMLElement>('main, [role="main"], aside, [role="complementary"], [role="dialog"]')
      : null;
    const focusedAtOpen = document.activeElement;
    const frame = requestAnimationFrame(() => {
      const focused = document.activeElement;
      const movedByUser = focused !== focusedAtOpen && focused !== document.body && focused !== panelRef.current
        && (!modalRef.current || !!panelRef.current?.contains(focused));
      if (isTopSheet(idRef.current) && !movedByUser) (initialFocusRef?.current ?? panelRef.current)?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      // Also runs when a route removes an open sheet without an open=false render.
      const target = (!restorePreviousFocus && connectedTrigger(triggerRef)) || previousFocusRef.current;
      if (target instanceof HTMLElement) restoreFocus(target, fallbackFocusRef.current);
      previousFocusRef.current = null;
      fallbackFocusRef.current = null;
    };
  }, [isOpen, restorePreviousFocus, triggerRef, initialFocusRef]);

  /* 4. Escape — top-most sheet only, skip IME composition, honor canDismiss (busy lock) */
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (e.defaultPrevented) return;
      if (hasOpenPopover(modal ? panelRef.current : document)) return; // 內層選單先關，瀏覽器會處理
      if (!modal && isTypingOutside(panelRef.current)) return;
      if (e.isComposing) return; // IME 組字中的 Escape 交給輸入法取消 composition，不關 sheet
      if (!isTopSheet(idRef.current)) return; // 巢狀時只有最上層回應
      if (!canDismiss) return; // busy（送出中）鎖住
      e.preventDefault();
      onEscape?.();
      onClose();
      if (!restorePreviousFocus && triggerRef?.current) {
        triggerRef.current.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, onEscape, restorePreviousFocus, triggerRef, canDismiss, modal]);

  /* 5. Focus trap on Tab key */
  const handlePanelKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest('[inert]'));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (first && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
        return;
      }
    } else {
      if (last && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
        return;
      }
    }
    if (!panel.contains(e.target as Node)) return;
    const wrapTarget = e.shiftKey ? last : first;
    window.setTimeout(() => {
      if (isTopSheet(idRef.current) && panel.isConnected && !panel.contains(document.activeElement)) wrapTarget?.focus();
    }, 0);
  }, []);

  /* 6. Backdrop scroll prevention (native listeners, passive: false) */
  useEffect(() => {
    if (!isOpen) return;
    const backdrop = backdropRef.current;
    if (!backdrop) return;
    const prevent = (e: Event) => {
      if (preventAllBackdropScroll || e.target === backdrop) e.preventDefault();
    };
    backdrop.addEventListener('wheel', prevent, { passive: false });
    backdrop.addEventListener('touchmove', prevent, { passive: false });
    return () => {
      backdrop.removeEventListener('wheel', prevent);
      backdrop.removeEventListener('touchmove', prevent);
    };
  }, [isOpen, preventAllBackdropScroll]);

  return { panelRef, backdropRef, handlePanelKeyDown };
}
