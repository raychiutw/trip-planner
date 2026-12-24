import { useSyncExternalStore } from 'react';
import { MQ_DESKTOP, MQ_WIDE } from './breakpoints';

/**
 * 狀態寫法與 hooks/useMyTrips.ts 一致（模組層變數＋手刻 subscribe/emit＋useSyncExternalStore）：
 * 專案沒有其他共用 store 慣例，且這份狀態要在 React 之外（matchMedia 監聽）就開始追蹤。
 *
 * 側欄的顯示狀態（#1708、#1926）。
 * - 1024 以上：固定在左側；手動隱藏存 localStorage，跨頁、跨 session 保留。
 * - 1024 以下：收起；叫出來時浮在主區上，只是暫時的，換頁、跨過 720 或 1024 就收起，不寫入偏好。
 */
const KEY = 'tp-sidebar-collapsed';

export type SidebarState = 'inline' | 'hidden' | 'drawer';

const media = (query: string) =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null;
const desktopMql = media(MQ_DESKTOP);
const wideMql = media(MQ_WIDE);

function readPref(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

let pref = readPref();
let desktop = desktopMql?.matches ?? true;
let drawerOpen = false;
let snapshot = compute();
const subs = new Set<() => void>();

function compute(): SidebarState {
  if (desktop) return pref ? 'hidden' : 'inline';
  return drawerOpen ? 'drawer' : 'hidden';
}
function emit() {
  const next = compute();
  if (next !== snapshot) { snapshot = next; subs.forEach((f) => f()); }
}

desktopMql?.addEventListener?.('change', (e) => { desktop = e.matches; drawerOpen = false; emit(); });
wideMql?.addEventListener?.('change', () => { drawerOpen = false; emit(); });

export function toggleSidebar(): void {
  if (desktop) {
    pref = !pref;
    try { localStorage.setItem(KEY, pref ? '1' : '0'); } catch { /* 無痕模式等：本次 session 仍有效 */ }
  } else drawerOpen = !drawerOpen;
  emit();
}

export function closeSidebarDrawer(): void {
  drawerOpen = false;
  emit();
}

export function useSidebarState(): SidebarState {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => snapshot, () => 'inline');
}
