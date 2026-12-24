import { useSheetBehavior } from '../../hooks/useSheetBehavior';

/** 掛在標題列 ✕ 下方的「捨棄變更」小選單。 */
export default function DiscardPrompt({ onStay, onDiscard, atEnd = false, testId }: { onStay: () => void; onDiscard: () => void; atEnd?: boolean; testId?: string }) {
  const { panelRef, handlePanelKeyDown } = useSheetBehavior(true, onStay, { modal: false });
  return (
    <>
      <div className="tp-form-discard-scrim" onClick={onStay} data-testid={testId && `${testId}-scrim`} />
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-label="還有沒儲存的變更" className={`tp-form-discard${atEnd ? ' is-end' : ''}`} onKeyDown={handlePanelKeyDown}>
        <button type="button" className="tp-form-discard-btn tp-btn tp-btn-destructive" onClick={onDiscard} data-testid={testId}>捨棄變更</button>
      </div>
    </>
  );
}
