import { useEffect, type RefObject } from 'react';

/** 停留點視窗下一步的標題列與錯誤橫幅：按鈕畫在視窗上，狀態在那一步自己手上。 */
export interface StepBar {
  disabled: boolean;
  busy: boolean;
  dirty: boolean;
  error: string | null;
}

export interface StepPort {
  onBar: (bar: StepBar | null) => void;
  submitRef: RefObject<() => void>;
}

export function useStepBar({ onBar, submitRef }: StepPort, { disabled, busy, dirty, error }: StepBar, submit: () => void) {
  useEffect(() => { onBar({ disabled, busy, dirty, error }); }, [onBar, disabled, busy, dirty, error]);
  useEffect(() => () => onBar(null), [onBar]);
  useEffect(() => { submitRef.current = submit; });
}
