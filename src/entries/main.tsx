import '../lib/polyfills';
import { initSentry } from '../lib/sentry';
import { flushPendingReports } from '../components/shared/ErrorPlaceholder';
import { reloadOnNewWorker } from '../lib/reloadOnNewWorker';
initSentry();

// 上線後自動送出離線暫存的錯誤回報
flushPendingReports();

if ('serviceWorker' in navigator) {
  reloadOnNewWorker(navigator.serviceWorker);
  // SW load 失敗（iOS Chrome 偶發 TypeError/SecurityError）會讓 getRegistration 或
  // reg.update() reject。沒 catch 會 bubble 成 unhandled rejection 進 Sentry。
  // 真實 user 沒 functional impact（SW 是 enhancement），靜默吞 reject。
  navigator.serviceWorker
    .getRegistration()
    .then((reg) => {
      if (reg) return reg.update();
    })
    .catch(() => {});
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ErrorBoundary } from '../components/shared/ErrorBoundary';
import ReloadToContinue from '../components/shared/ReloadToContinue';
import { setReloadNotice } from '../lib/lazyWithRetry';
import { appRoutes } from './appRoutes';
import '../../css/tokens.css';

setReloadNotice(ReloadToContinue);

const el = document.getElementById('reactRoot');
if (el) {
  // Reuse existing root on Vite HMR to avoid "createRoot on same container" error
  const existingRoot = (el as unknown as { _reactRoot?: ReturnType<typeof createRoot> })._reactRoot;
  const root = existingRoot ?? createRoot(el);
  (el as unknown as { _reactRoot: typeof root })._reactRoot = root;

  const router = createBrowserRouter(appRoutes);

  root.render(
    <StrictMode>
      <ErrorBoundary>
        <RouterProvider router={router} />
      </ErrorBoundary>
    </StrictMode>
  );
}
