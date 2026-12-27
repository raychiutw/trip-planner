/**
 * toastBus.ts — leaf-layer pub/sub for global toast notifications.
 *
 * v2.33.54 round 10: extracted from `src/components/shared/Toast.tsx` to break
 * the `lib → components` reverse import (tripExport.ts previously imported
 * `showToast` from a component file).
 *
 * `lib/` is the architectural leaf — no React, no JSX, no component imports.
 * <ToastContainer> in components/shared/Toast.tsx subscribes via the listener
 * registry exported here.
 */

import type { ErrorSeverity } from './errors';

export type ToastType = 'error' | 'success' | 'info' | 'online';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  /** ms — 預設 3000 */
  duration?: number;
  action?: ToastAction;
}

type Listener = () => void;
let nextId = 1;
let toasts: ToastItem[] = [];
let shown: readonly ToastItem[] = toasts;
const listeners = new Set<Listener>();

const PRESS_LIMIT_MS = 5000;
const CLICK_WAIT_MS = 300;
let pressTimer: ReturnType<typeof setTimeout> | undefined;
const pressed = new Set<number>();

function notify(): void {
  if (pressTimer !== undefined) return;
  shown = toasts;
  listeners.forEach((fn) => fn());
}

function endPress(): void {
  clearTimeout(pressTimer);
  pressTimer = undefined;
  pressed.clear();
  if (shown !== toasts) notify();
}

function holdFor(ms: number): void {
  clearTimeout(pressTimer);
  pressTimer = setTimeout(endPress, ms);
}

function onPress({ pointerId }: PointerEvent): void {
  if (pressed.size === 0) holdFor(PRESS_LIMIT_MS);
  pressed.add(pointerId);
}

function onRelease({ pointerId }: PointerEvent): void {
  if (pressed.delete(pointerId) && pressed.size === 0) holdFor(CLICK_WAIT_MS);
}

function onClick(): void {
  if (pressed.size === 0) endPress();
}

function watchPresses(): void {
  window.addEventListener('pointerdown', onPress, true);
  window.addEventListener('pointerup', onRelease, true);
  window.addEventListener('pointercancel', onRelease, true);
  window.addEventListener('click', onClick);
}

function unwatchPresses(): void {
  window.removeEventListener('pointerdown', onPress, true);
  window.removeEventListener('pointerup', onRelease, true);
  window.removeEventListener('pointercancel', onRelease, true);
  window.removeEventListener('click', onClick);
  endPress();
}

export function getToasts(): readonly ToastItem[] {
  return shown;
}

export function subscribeToasts(fn: Listener): () => void {
  if (listeners.size === 0) watchPresses();
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) unwatchPresses();
  };
}

export function showToast(message: string, type: ToastType = 'info', duration = 3000, action?: ToastAction): number {
  const id = nextId++;
  toasts = [...toasts, { id, message, type, duration, action }];
  notify();
  return id;
}

export function dismissToast(id: number): void {
  toasts = toasts.filter((t) => t.id !== id);
  notify();
}

/** @internal — for testing only */
export function resetToasts(): void {
  toasts = [];
  endPress();
  notify();
}

/** 根據錯誤嚴重度顯示 Toast — minor 不跳。 */
export function showErrorToast(message: string, severity: ErrorSeverity): void {
  if (severity === 'minor') return;
  showToast(message, severity === 'background' ? 'info' : 'error');
}
