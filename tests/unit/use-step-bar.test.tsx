import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useStepBar, type StepBar, type StepPort } from '../../src/hooks/useStepBar';

function Step({ port, label, submit }: { port: StepPort; label: string; submit: () => void }) {
  useStepBar(port, { disabled: false, busy: false, dirty: true, error: label }, submit);
  return null;
}

function Host({ step, submit, atCommit }: { step: string; submit: () => void; atCommit?: (press: () => void) => void }) {
  const [bar, setBar] = useState<StepBar | null>(null);
  const onBar = useCallback((next: StepBar | null) => setBar(next), []);
  const submitRef = useRef<() => void>(() => {});
  useLayoutEffect(() => { atCommit?.(() => submitRef.current()); });
  return <><Step key={step} port={{ onBar, submitRef }} label={step} submit={submit} /><output>{bar ? bar.error : '沒有'}</output></>;
}

it('直接換到另一個子畫面，標題列是新畫面的狀態', () => {
  const { rerender } = render(<Host step="地點資訊" submit={() => {}} />);
  expect(screen.getByRole('status')).toHaveTextContent('地點資訊');
  rerender(<Host step="換地點" submit={() => {}} />);
  expect(screen.getByRole('status')).toHaveTextContent('換地點');
});

it('畫面一更新，按送出就是新的內容', () => {
  const before = vi.fn();
  const after = vi.fn();
  const { rerender } = render(<Host step="地點資訊" submit={before} />);
  let pressed = false;
  rerender(<Host step="地點資訊" submit={after} atCommit={(press) => { if (!pressed) { pressed = true; press(); } }} />);
  expect(before).not.toHaveBeenCalled();
  expect(after).toHaveBeenCalledTimes(1);
});
