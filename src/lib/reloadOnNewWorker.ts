import { hasUnsavedWork } from './unsavedWork';

const RELOADED_KEY = 'tp-sw-controller-reload';

export function reloadOnNewWorker(worker: ServiceWorkerContainer): void {
  const hadController = Boolean(worker.controller);
  sessionStorage.removeItem(RELOADED_KEY);
  worker.addEventListener('controllerchange', () => {
    if (!hadController || sessionStorage.getItem(RELOADED_KEY) || hasUnsavedWork()) return;
    sessionStorage.setItem(RELOADED_KEY, '1');
    window.location.reload();
  });
}
