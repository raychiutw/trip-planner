/**
 * 離線提示收斂在 ServerStatusBanner 一處（#1832）：文案不承諾連線後會同步，並預留「N 筆尚未送出」的位置。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ServerStatusBanner } from '../../src/components/ServerStatusBanner';
import { reportFetchResult } from '../../src/lib/networkBus';

function goOffline() {
  act(() => {
    reportFetchResult(false);
    vi.advanceTimersByTime(3100);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

afterEach(() => {
  act(() => { reportFetchResult(true); });
  vi.useRealTimers();
});

describe('離線提示', () => {
  it('離線時說明顯示的是裝置上的資料、變更可能無法送出，不承諾會自動同步', () => {
    render(<ServerStatusBanner />);
    goOffline();
    const text = screen.getByTestId('server-status-banner').textContent ?? '';
    expect(text).toContain('目前離線');
    expect(text).toContain('裝置上的資料');
    expect(text).not.toMatch(/同步|自動上傳/);
  });

  it('沒有尚未送出的變更時不顯示筆數', () => {
    render(<ServerStatusBanner />);
    goOffline();
    expect(screen.queryByTestId('offline-pending-count')).toBeNull();
  });

  it('有尚未送出的變更時顯示「N 筆尚未送出」', () => {
    render(<ServerStatusBanner pendingCount={3} />);
    goOffline();
    expect(screen.getByTestId('offline-pending-count').textContent).toBe('3 筆尚未送出');
  });

  it('src/ 內沒有其他元件再承諾「連線恢復後同步／自動上傳」', () => {
    const root = resolve(__dirname, '../../src');
    const walk = (dir: string, out: string[] = []): string[] => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else if (/\.tsx?$/.test(p)) out.push(p);
      }
      return out;
    };
    const offenders = walk(root).filter((f) => /恢復後同步|連線後自動上傳/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
