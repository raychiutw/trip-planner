import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker, type Blocker, type BlockerFunction } from 'react-router-dom';
import { findReplacement, useSheetBehavior } from '../../hooks/useSheetBehavior';
import { useUnloadWarning } from '../../hooks/useUnloadWarning';
import { useSwipeDownToClose } from '../../hooks/useSwipeDownToClose';
import { SHEET_ATTACHED, useSheetRoute } from '../../contexts/SheetRouteContext';
import { staysInStopSheet } from '../../lib/sheetRoutes';
import { FormErrorBanner } from '../shell/FormHeaderExtras';
import { MovableSlot } from '../shell/MovableHost';
import DiscardPrompt from './DiscardPrompt';
import FormTitleBar, { type FormTitleBarProps } from './FormTitleBar';

export interface FormAutosave {
  pending: boolean;
  flush: () => Promise<boolean | 'stay'>;
}

export interface FormSheetStep {
  title: string;
  onBack: () => void;
  content: ReactNode;
  testId?: string;
  routed?: boolean;
  confirm?: FormTitleBarProps['confirm'];
  action?: FormTitleBarProps['action'];
  dirty?: boolean;
  error?: string | null;
  errorTestId?: string;
  onRetry?: () => void;
}

export interface FormSheetProps {
  title: string;
  testId: string;
  onClose: () => void;
  submit?: { label: string; onSubmit: () => void; disabled?: boolean; busy?: boolean; testId?: string; text?: boolean; shortcut?: boolean };
  autosave?: FormAutosave & { testId?: string };
  closeAt?: 'start';
  dirty?: boolean;
  error?: string | null;
  errorTestId?: string;
  onRetry?: () => void;
  step?: FormSheetStep | null;
  routed?: boolean;
  children: ReactNode;
}

interface Leave {
  go: () => void;
  stay?: () => void;
  stepOnly?: boolean;
}

export function BackGuard({ shouldBlock, onBack }: { shouldBlock: BlockerFunction; onBack: (blocker: Blocker) => void }) {
  const shouldBlockRef = useRef(shouldBlock);
  shouldBlockRef.current = shouldBlock;
  const blocker = useBlocker(useCallback((args: Parameters<BlockerFunction>[0]) => shouldBlockRef.current(args), []));
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const blocked = blocker.state === 'blocked';
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  useEffect(() => {
    if (blocked) onBackRef.current(blockerRef.current);
  }, [blocked]);
  return null;
}

export default function FormSheet({ title, testId, onClose, submit, autosave, closeAt, dirty = false, error, errorTestId, onRetry, step, routed = false, children }: FormSheetProps) {
  const [flushing, setFlushing] = useState(false);
  const [confirming, setConfirming] = useState<Leave | null>(null);
  const leavingRef = useRef(false);
  const mouseDownInsideRef = useRef(false);
  const sheetRoute = useSheetRoute();
  const hasDataRouter = useContext(DataRouterContext) !== null;
  const titleId = useId();
  const stepTitleId = useId();
  const pane = routed && !!sheetRoute?.pane;
  const host = routed ? sheetRoute?.host ?? null : null;
  const busy = !!submit?.busy || !!step?.confirm?.busy || flushing;
  const stepDirty = !!step?.dirty;
  const changed = dirty || stepDirty;

  const leave = async (how: Leave) => {
    if (busy) { how.stay?.(); return; }
    if (!how.stepOnly && autosave?.pending) {
      setFlushing(true);
      const saved = await autosave.flush();
      setFlushing(false);
      if (saved === 'stay') { how.stay?.(); return; }
      if (!saved) { setConfirming(how); return; }
    }
    if (how.stepOnly ? stepDirty : changed) { setConfirming(how); return; }
    leavingRef.current = true;
    how.go();
  };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const close = useCallback(() => void leaveRef.current({ go: onClose }), [onClose]);
  const stopConfirming = useCallback(() => {
    confirming?.stay?.();
    setConfirming(null);
  }, [confirming]);
  const discard = () => {
    if (busy) return;
    leavingRef.current = true;
    setConfirming(null);
    confirming?.go();
  };

  const stepBack = step?.onBack;
  const onBack = useMemo(() => stepBack && (() => void leaveRef.current({ go: stepBack, stepOnly: true })), [stepBack]);
  const { panelRef, backdropRef, handlePanelKeyDown } = useSheetBehavior(true, onBack ?? close, { canDismiss: !busy, modal: !pane, opener: routed ? sheetRoute?.opener : null });
  useSwipeDownToClose(panelRef, close, !busy && !pane);

  const hasUnsaved = () => changed || !!autosave?.pending;
  useUnloadWarning(hasUnsaved);

  const inStep = !!step;
  const stepKey = step?.testId ?? step?.title;
  const [firstStepKey] = useState(stepKey);
  useEffect(() => { leavingRef.current = false; }, [stepKey]);

  const lastFocusRef = useRef<HTMLElement | null>(null);
  const scrolledRef = useRef<{ el: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!host) return;
    const settle = () => {
      if (!host.isConnected || document.activeElement !== document.body) return;
      if (scrolledRef.current) scrolledRef.current.el.scrollTop = scrolledRef.current.top;
      const last = lastFocusRef.current;
      (last?.isConnected && !last.closest('[inert]') ? last : panelRef.current)?.focus({ preventScroll: true });
    };
    settle();
    host.addEventListener(SHEET_ATTACHED, settle);
    return () => host.removeEventListener(SHEET_ATTACHED, settle);
  }, [host, pane, panelRef]);
  const wasInStepRef = useRef(false);
  const lastTouchedRef = useRef<HTMLElement | null>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const stepTrailRef = useRef<{ key: string | undefined; touched: HTMLElement | null }[]>([]);
  const rememberTouched = (e: SyntheticEvent) => {
    const touched = (e.target as Element).closest<HTMLElement>('button, a[href], input, textarea');
    const here = inStep ? stepTrailRef.current[stepTrailRef.current.length - 1] : undefined;
    if (here) here.touched = touched;
    else lastTouchedRef.current = touched;
  };
  useLayoutEffect(() => {
    const trail = stepTrailRef.current;
    const visited = trail.findIndex((s) => s.key === stepKey);
    stepTrailRef.current = !inStep ? [] : visited < 0 ? [...trail, { key: stepKey, touched: null }] : trail.slice(0, visited + 1);
    if (inStep && !stepRef.current?.contains(document.activeElement)) {
      const opener = visited >= 0 ? trail[visited]!.touched : null;
      (opener && findReplacement(opener) || stepRef.current)?.focus();
    }
    if (!inStep && wasInStepRef.current) lastTouchedRef.current?.focus();
    wasInStepRef.current = inStep;
  }, [inStep, stepKey]);

  const trySubmit = () => {
    if (submit && !submit.disabled && !busy && !confirming) submit.onSubmit();
  };
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    trySubmit();
  };
  const trySubmitRef = useRef(trySubmit);
  trySubmitRef.current = trySubmit;
  const unlessConfirming = (act?: () => void) => act && (() => { if (!confirming) act(); });
  const shortcut = !!submit?.shortcut && !inStep;
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.defaultPrevented || !(e.metaKey || e.ctrlKey) || (e.key !== 'Enter' && e.key !== 's')) return;
      e.preventDefault();
      trySubmitRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcut]);

  const shouldBlock: BlockerFunction = ({ currentLocation, nextLocation, historyAction }) => {
    if (leavingRef.current || sheetRoute?.isClosing()) return false;
    const back = historyAction === 'POP';
    if (!routed) return back;
    if (currentLocation.pathname === nextLocation.pathname) return false;
    if (staysInStopSheet(currentLocation.pathname, nextLocation.pathname)) return busy || stepDirty;
    return (back || pane) && ((inStep && !step.routed) || busy || hasUnsaved());
  };
  const handleBlocked = (blocker: Blocker) => {
    const stay = () => blocker.reset?.();
    const { pathname } = sheetRoute?.sheet ?? {};
    if (routed && pathname && blocker.location && staysInStopSheet(pathname, blocker.location.pathname)) {
      void leave({ go: () => blocker.proceed?.(), stay, stepOnly: true });
      return;
    }
    if (onBack && !step?.routed && !busy) { stay(); onBack(); return; }
    if (!routed) { stay(); close(); return; }
    void leave({ go: () => blocker.proceed?.(), stay });
  };

  const discardMenu = confirming && (
    <DiscardPrompt onStay={stopConfirming} onDiscard={discard} atEnd={!!autosave && !step?.confirm} testId={`${testId}-discard`} />
  );

  const sheet = createPortal(
    <div
      ref={backdropRef}
      className={`tp-form-sheet-backdrop${pane ? ' is-pane' : ''}`}
      role="presentation"
      onMouseDown={(e) => { mouseDownInsideRef.current = e.target !== e.currentTarget; }}
      onClick={(e) => {
        const dragged = mouseDownInsideRef.current;
        mouseDownInsideRef.current = false;
        if (pane || e.target !== e.currentTarget || dragged) return;
        if (confirming) stopConfirming();
        else close();
      }}
      data-testid={`${testId}-backdrop`}
    >
      {hasDataRouter && (
        <BackGuard shouldBlock={shouldBlock} onBack={handleBlocked} />
      )}
      <div
        ref={panelRef}
        tabIndex={-1}
        className="tp-form-sheet"
        role="dialog"
        aria-modal={!pane || undefined}
        aria-labelledby={inStep ? stepTitleId : titleId}
        onKeyDown={(e) => { if (!confirming && !pane) handlePanelKeyDown(e); }}
        onFocusCapture={(e) => { lastFocusRef.current = e.target; }}
        onScrollCapture={(e) => { const el = e.target as HTMLElement; scrolledRef.current = { el, top: el.scrollTop }; }}
        data-testid={testId}
      >
        <form
          className="tp-form-sheet-body"
          noValidate
          inert={inStep}
          aria-hidden={inStep || undefined}
          onSubmit={handleSubmit}
          onFocusCapture={rememberTouched}
          onClickCapture={rememberTouched}
          data-testid={`${testId}-body`}
        >
          <FormTitleBar
            title={title}
            titleId={titleId}
            leading={submit
              ? { kind: 'cancel', label: '取消', onPress: close, disabled: busy, testId: `${testId}-cancel` }
              : closeAt === 'start' ? { kind: 'cancel', label: '關閉', onPress: close, testId: `${testId}-close` } : undefined}
            action={submit || autosave || closeAt === 'start' ? undefined : { icon: 'x-mark', label: '關閉', onPress: close, testId: `${testId}-close` }}
            confirm={submit
              ? { label: submit.label, disabled: submit.disabled, busy, testId: submit.testId, text: submit.text }
              : autosave && { label: '完成', onPress: close, busy, testId: autosave.testId }}
          >
            {!inStep && discardMenu}
          </FormTitleBar>
          {error && <FormErrorBanner message={error} testId={errorTestId} onRetry={unlessConfirming(onRetry)} />}
          <div className="tp-form-sheet-content">{children}</div>
        </form>
        {step && (
          <div key={stepKey} ref={stepRef} tabIndex={-1} className={`tp-form-sheet-body is-step${stepKey === firstStepKey ? ' is-first' : ''}`} onFocusCapture={rememberTouched} onClickCapture={rememberTouched} data-testid={step.testId ?? `${testId}-step`}>
            <FormTitleBar
              title={step.title}
              titleId={stepTitleId}
              leading={{ ...(step.confirm ? { kind: 'cancel', label: '取消' } : { kind: 'back', label: '返回' }), onPress: onBack, disabled: busy, testId: step.testId && `${step.testId}-back` }}
              confirm={step.confirm && { ...step.confirm, onPress: unlessConfirming(step.confirm.onPress) }}
              action={step.action}
            >
              {discardMenu}
            </FormTitleBar>
            {step.error && <FormErrorBanner message={step.error} testId={step.errorTestId} onRetry={unlessConfirming(step.onRetry)} />}
            <div className="tp-form-sheet-content">{step.content}</div>
          </div>
        )}
      </div>
    </div>,
    host ?? document.body,
  );
  return (
    <>
      {host && !pane && createPortal(<MovableSlot host={host} />, document.body)}
      {sheet}
    </>
  );
}
