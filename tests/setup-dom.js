/**
 * Jest-DOM matchers 設定（toBeInTheDocument, toHaveAttribute 等）
 * 供 @testing-library/react 元件測試使用。
 */
import '@testing-library/jest-dom';
import 'fake-indexeddb/auto';
import { configure } from '@testing-library/react';

// waitFor / findBy* 預設逾時 1000ms，CI 吃緊時 effect／Headless UI 註冊拖過 1 秒就間歇失敗。
// 只影響「等得到」的案例（成功就立刻返回）；刻意等不到的負向斷言請個別傳 { timeout }。
configure({ asyncUtilTimeout: 5000 });

// Node.js 25 內建 localStorage accessor；讀取它會噴 `--localstorage-file`
// warning。用 descriptor 偵測後直接覆蓋，避免觸發 getter。
const localStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
if (
  !localStorageDescriptor ||
  typeof localStorageDescriptor.get === 'function' ||
  !localStorageDescriptor.value ||
  typeof localStorageDescriptor.value.clear !== 'function'
) {
  const store = new Map();
  const ls = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: ls, writable: true, configurable: true });
  if (typeof globalThis.window !== 'undefined') {
    Object.defineProperty(globalThis.window, 'localStorage', { value: ls, writable: true, configurable: true });
  }
}

// jsdom 不提供 ResizeObserver — @headlessui Listbox 內部 element-movement
// observer 需要它。提供 no-op stub。
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub;
}

// 測試環境的基準是「沒有任何 media query 成立」，要測特定寬度或外觀的測試自己換掉它。
// jsdom 31.1 起有真的 matchMedia，但視窗固定是 1024×768：沒指定寬度的測試會變成桌機版面，
// 而且它的方法在 prototype 上，用 {...matchMedia(q)} 改寫會遺失。所以一律換成 stub，不看有沒有內建。
if (typeof globalThis.window !== 'undefined') {
  Object.defineProperty(globalThis.window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
