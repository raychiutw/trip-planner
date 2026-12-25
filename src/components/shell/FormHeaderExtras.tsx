/** FormErrorBanner：標題列正下方的 `role="alert"` 錯誤橫幅，樣式 `.tp-form-error-banner` 在 css/tokens.css。 */
import { useEffect, useRef } from 'react';

export function FormErrorBanner({ message, testId, onRetry }: { message: string; testId?: string; onRetry?: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // 錯誤出現時把橫幅捲進可視範圍，避免使用者捲在下方看不到失敗。
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [message]);
  return (
    <p ref={ref} className="tp-form-error-banner" role="alert" data-testid={testId}>
      {message}
      {onRetry && <button type="button" className="tp-form-error-retry tp-btn tp-btn-inline tp-btn-primary" onClick={onRetry}>重試</button>}
    </p>
  );
}
