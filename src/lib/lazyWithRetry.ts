import { lazy } from 'react';
import type { ComponentType } from 'react';
import { hasUnsavedWork } from './unsavedWork';

/**
 * Wrap a dynamic import with retry + reload fallback.
 *
 * After a deployment with new chunk hashes, users still running the old build
 * get a "Failed to fetch dynamically imported module" error because the old
 * chunk hash no longer exists on the CDN. This retries the import once, then
 * reloads the page to fetch fresh HTML with the new chunk references.
 *
 * The `lazyWithRetry_reloaded` sessionStorage timestamp prevents infinite reload
 * loops: at most one automatic reload per minute, then the error surfaces.
 *
 * Use this for EVERY `lazy(() => import(...))` call (route-level pages AND
 * component-level lazies like TripSheet / TpMap / TripMapRail), otherwise a
 * stale chunk surfaces as an uncaught error in Sentry instead of self-healing.
 */
const RELOAD_KEY = 'lazyWithRetry_reloaded';
const RELOAD_COOLDOWN_MS = 60_000;
let ReloadNotice: ComponentType | null = null;

export function setReloadNotice(notice: ComponentType): void {
  ReloadNotice = notice;
}

export function reloadOnceForStaleChunk(): boolean {
  if (hasUnsavedWork()) return false;
  if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) ?? 0) < RELOAD_COOLDOWN_MS) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<P = any>(
  importFn: () => Promise<{ default: ComponentType<P> }>,
) {
  return lazy(() =>
    importFn().catch(
      () =>
        new Promise<{ default: ComponentType<P> }>((resolve, reject) => {
          // Retry once after a short delay
          setTimeout(() => {
            importFn()
              .then(resolve)
              .catch(() => {
                // Return a never-resolving promise while reload happens
                if (reloadOnceForStaleChunk()) return;
                if (ReloadNotice && hasUnsavedWork()) {
                  resolve({ default: ReloadNotice as ComponentType<P> });
                  return;
                }
                reject(new Error('Failed to load module after retry and reload'));
              });
          }, 1500);
        }),
    ),
  );
}
