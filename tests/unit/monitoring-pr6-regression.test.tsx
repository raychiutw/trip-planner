/**
 * PR6 monitoring regression — v2.33.129
 *
 * G5: CF _middleware.ts catch path → console.error + alertAdminTelegram
 * G11: ServerStatusBanner mount + offline render
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ServerStatusBanner } from '../../src/components/ServerStatusBanner';
import { reportFetchResult } from '../../src/lib/networkBus';

const MAIN = readFileSync(join(__dirname, '../../src/entries/main.tsx'), 'utf8');

describe('G11: ServerStatusBanner', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  it('online 時不 render', () => {
    const { container } = render(<ServerStatusBanner />);
    expect(container.querySelector('[data-testid="server-status-banner"]')).toBeNull();
  });

  it('offline → role=alert + 中文提示文案', () => {
    vi.useFakeTimers();
    const { container } = render(<ServerStatusBanner />);
    act(() => {
      reportFetchResult(false);
      vi.advanceTimersByTime(3100); // useOnlineStatus 3s debounce
    });
    const banner = container.querySelector('[data-testid="server-status-banner"]');
    expect(banner).toBeTruthy();
    expect(banner?.getAttribute('role')).toBe('alert');
    expect(banner?.textContent).toContain('目前離線');
    vi.useRealTimers();
  });

  it('mount 在 main.tsx root（ErrorBoundary > BrowserRouter 下 DarkModeInit 旁）', () => {
    expect(MAIN).toMatch(/import \{ OfflineQueueStatus \} from '\.\.\/components\/OfflineQueueStatus'/);
    expect(MAIN).toMatch(/<DarkModeInit \/>\s+<OfflineQueueStatusHost \/>/);
    expect(readFileSync(join(__dirname, '../../src/components/OfflineQueueStatus.tsx'), 'utf8')).toMatch(/<ServerStatusBanner pendingCount=\{pending\} \/>/);
  });
});
