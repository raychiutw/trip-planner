import { Component } from 'react';
import type { ReactNode, ErrorInfo } from 'react';
import { captureException } from '@sentry/react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

const RETRY_KEY = 'eb_retry';
const MAX_RETRIES = 2;

/** 渲染錯誤的唯一回報出口：ErrorBoundary 與 AppRouter 的路由錯誤共用。 */
export function reportRenderError(error: unknown, componentStack: string | null | undefined) {
  // v2.33.44 round 6a: gate console.error 在 DEV — Sentry 已捕，prod console
  // 噴 stack 不增資訊且 leak filenames / line numbers 給 devtools 訪客。
  if (import.meta.env.DEV) {
    console.error('ErrorBoundary caught:', error, componentStack);
  }
  captureException(error, { extra: { componentStack } });
}

function handleReload() {
  const retries = Number(sessionStorage.getItem(RETRY_KEY) || '0');
  if (retries >= MAX_RETRIES) {
    sessionStorage.removeItem(RETRY_KEY);
    return; // Stop retrying
  }
  sessionStorage.setItem(RETRY_KEY, String(retries + 1));
  window.location.reload();
}

/** 整頁錯誤畫面。路由的 errorElement 也用這一份。 */
export function ErrorScreen() {
  const retries = Number(sessionStorage.getItem(RETRY_KEY) || '0');
  const canRetry = retries < MAX_RETRIES;

  return (
    <div className="flex flex-col items-center justify-center min-h-dvh bg-background px-6">
      {/* Decorative wave */}
      <svg width="80" height="40" viewBox="0 0 80 40" fill="none" className="mb-6 opacity-30">
        <path d="M0 20 Q20 5 40 20 T80 20" stroke="var(--color-accent)" strokeWidth="3" fill="none" />
        <path d="M0 28 Q20 13 40 28 T80 28" stroke="var(--color-accent)" strokeWidth="2" fill="none" opacity="0.5" />
      </svg>
      <h1 className="text-title2 font-semibold text-foreground mt-5 mb-2">哎呀，出了點狀況</h1>
      <p className="text-callout text-muted mb-6 max-w-xs text-center leading-relaxed">
        {canRetry
          ? '頁面遇到了意外的問題，重新載入通常可以解決'
          : '多次嘗試後仍然失敗，請稍後再試或聯繫管理員'}
      </p>
      {canRetry && (
        <button
          onClick={handleReload}
          className="tp-btn tp-btn-primary"
        >
          重新載入
        </button>
      )}
      <p className="text-caption text-muted mt-8 opacity-60">Tripline</p>
    </div>
  );
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportRenderError(error, info.componentStack);
  }

  componentDidMount() {
    // Clear retry counter on successful render
    sessionStorage.removeItem(RETRY_KEY);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? <ErrorScreen />;
    }
    return this.props.children;
  }
}
