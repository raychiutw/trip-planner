import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker, type Blocker } from 'react-router-dom';
import { useSheetBehavior } from '../../hooks/useSheetBehavior';
import { useSwipeDownToClose } from '../../hooks/useSwipeDownToClose';
import { useSheetRoute } from '../../contexts/SheetRouteContext';
import { FormErrorBanner } from '../shell/FormHeaderExtras';
import FormTitleBar from './FormTitleBar';

export interface FormSheetProps {
  title: string;
  testId: string;
  onClose: () => void;
  /** 按 ✓ 才送出的表單：左 ✕ 右 ✓。 */
  submit?: { label: string; onSubmit: () => void; disabled?: boolean; busy?: boolean; testId?: string };
  /** 自動儲存的表單：只有 ✓（讀作「完成」）。pending＝還有變更沒存；flush 存完它們，回傳是否成功。 */
  autosave?: { pending: boolean; flush: () => Promise<boolean>; testId?: string };
  /** 使用者改過內容：離開前先問是否捨棄。 */
  dirty?: boolean;
  error?: string | null;
  errorTestId?: string;
  /** 錯誤橫幅右下的「重試」。 */
  onRetry?: () => void;
  /** 在同一個視窗推入的下一步。 */
  step?: { title: string; onBack: () => void; content: ReactNode; testId?: string } | null;
  /** 這個視窗有自己的網址（由 SheetRoutes 畫出）。 */
  routed?: boolean;
  children: ReactNode;
}

interface Leave {
  go: () => void;
  stay?: () => void;
}

function BackGuard({ active, onBack }: { active: () => boolean; onBack: (blocker: Blocker) => void }) {
  const blocker = useBlocker(({ historyAction }) => historyAction === 'POP' && active());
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

export default function FormSheet({ title, testId, onClose, submit, autosave, dirty = false, error, errorTestId, onRetry, step, routed = false, children }: FormSheetProps) {
  const [flushing, setFlushing] = useState(false);
  const [confirming, setConfirming] = useState<Leave | null>(null);
  const leavingRef = useRef(false);
  const mouseDownInsideRef = useRef(false);
  const sheetRoute = useSheetRoute();
  const hasDataRouter = useContext(DataRouterContext) !== null;
  const titleId = useId();
  const stepTitleId = useId();
  const busy = !!submit?.busy || flushing;

  const leave = async (how: Leave) => {
    if (busy) { how.stay?.(); return; }
    if (dirty) { setConfirming(how); return; }
    if (autosave?.pending) {
      setFlushing(true);
      const saved = await autosave.flush();
      setFlushing(false);
      if (!saved) { setConfirming(how); return; }
    }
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
    leavingRef.current = true;
    setConfirming(null);
    confirming?.go();
  };

  const onBack = step?.onBack;
  const { panelRef, backdropRef, handlePanelKeyDown } = useSheetBehavior(true, onBack ?? close, { canDismiss: !busy });
  const { panelRef: menuRef, handlePanelKeyDown: handleMenuKeyDown } = useSheetBehavior(!!confirming, stopConfirming, { modal: false });
  useSwipeDownToClose(panelRef, close, !busy);

  const unsaved = dirty || !!autosave?.pending;
  useEffect(() => {
    if (!unsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [unsaved]);

  const inStep = !!step;
  const wasInStepRef = useRef(false);
  const lastTouchedRef = useRef<HTMLElement | null>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const rememberTouched = (e: SyntheticEvent) => {
    lastTouchedRef.current = (e.target as Element).closest<HTMLElement>('button, a[href], input, textarea');
  };
  useLayoutEffect(() => {
    if (inStep && !stepRef.current?.contains(document.activeElement)) stepRef.current?.focus();
    if (!inStep && wasInStepRef.current) lastTouchedRef.current?.focus();
    wasInStepRef.current = inStep;
  }, [inStep]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submit && !submit.disabled && !busy) submit.onSubmit();
  };

  const browserBackLeaves = () => leavingRef.current || !!sheetRoute?.isClosing();
  const handleBrowserBack = (blocker: Blocker) => {
    const stay = () => blocker.reset?.();
    if (onBack && !busy) { stay(); onBack(); return; }
    if (!routed) { stay(); close(); return; }
    void leave({ go: () => blocker.proceed?.(), stay });
  };

  const discardMenu = confirming && (
    <>
      <div className="tp-form-discard-scrim" onClick={stopConfirming} data-testid={`${testId}-discard-scrim`} />
      <div ref={menuRef} tabIndex={-1} role="dialog" aria-label="還有沒儲存的變更" className={`tp-form-discard${autosave ? ' is-end' : ''}`} onKeyDown={handleMenuKeyDown}>
        <button type="button" className="tp-form-discard-btn tp-btn tp-btn-destructive" onClick={discard} data-testid={`${testId}-discard`}>捨棄變更</button>
      </div>
    </>
  );

  return createPortal(
    <div
      ref={backdropRef}
      className="tp-form-sheet-backdrop"
      role="presentation"
      onMouseDown={(e) => { mouseDownInsideRef.current = e.target !== e.currentTarget; }}
      onClick={(e) => {
        const dragged = mouseDownInsideRef.current;
        mouseDownInsideRef.current = false;
        if (e.target !== e.currentTarget || dragged) return;
        if (confirming) stopConfirming();
        else close();
      }}
      data-testid={`${testId}-backdrop`}
    >
      {hasDataRouter && (
        <BackGuard
          active={() => !browserBackLeaves() && (!routed || inStep || busy || unsaved)}
          onBack={handleBrowserBack}
        />
      )}
      <div
        ref={panelRef}
        tabIndex={-1}
        className="tp-form-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={inStep ? stepTitleId : titleId}
        onKeyDown={(e) => { if (!confirming) handlePanelKeyDown(e); }}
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
            leading={submit && { kind: 'cancel', label: '取消', onPress: close, disabled: busy, testId: `${testId}-cancel` }}
            confirm={submit
              ? { label: submit.label, disabled: submit.disabled, busy, testId: submit.testId }
              : autosave && { label: '完成', onPress: close, busy, testId: autosave.testId }}
          >
            {!inStep && discardMenu}
          </FormTitleBar>
          {error && <FormErrorBanner message={error} testId={errorTestId} onRetry={onRetry} />}
          <div className="tp-form-sheet-content">{children}</div>
        </form>
        {step && (
          <div ref={stepRef} tabIndex={-1} className="tp-form-sheet-body is-step" data-testid={step.testId ?? `${testId}-step`}>
            <FormTitleBar title={step.title} titleId={stepTitleId} leading={{ kind: 'back', label: '返回', onPress: step.onBack }}>
              {discardMenu}
            </FormTitleBar>
            <div className="tp-form-sheet-content">{step.content}</div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
