import { useEffect, useLayoutEffect, type RefObject } from 'react';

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
  useLayoutEffect(() => { onBar({ disabled, busy, dirty, error }); }, [onBar, disabled, busy, dirty, error]);
  useEffect(() => () => onBar(null), [onBar]);
  useEffect(() => { submitRef.current = submit; });
}
