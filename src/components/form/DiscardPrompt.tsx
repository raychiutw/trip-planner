import { useSheetBehavior } from '../../hooks/useSheetBehavior';

/** 掛在標題列 ✕ 下方的「捨棄變更」小選單。 */
export default function DiscardPrompt({ onStay, onDiscard, testId }: { onStay: () => void; onDiscard: () => void; testId?: string }) {
  const { panelRef, handlePanelKeyDown } = useSheetBehavior(true, onStay, { modal: false });
  return (
    <>
      <div className="tp-form-discard-scrim" onClick={onStay} />
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-label="還有沒儲存的變更" className="tp-form-discard" onKeyDown={handlePanelKeyDown}>
        <button type="button" className="tp-form-discard-btn tp-btn tp-btn-destructive" onClick={onDiscard} data-testid={testId}>捨棄變更</button>
      </div>
    </>
  );
}
