import { useEffect } from 'react';
import { isAnySheetOpen } from '../../hooks/useSheetBehavior';
import { isEditableTarget } from '../../lib/isEditableTarget';
import { isPaneOp, type ExpenseOp } from './useExpenseUrlState';

export interface ExpenseShortcutOptions {
  desktop: boolean;
  canWrite: boolean;
  op: ExpenseOp;
  repayOpen: boolean;
  overlayOpen: boolean;
  openNew: () => void;
  closeAll: () => void;
}

export function useExpenseShortcuts({ desktop, canWrite, op, repayOpen, overlayOpen, openNew, closeAll }: ExpenseShortcutOptions): void {
  useEffect(() => {
    if (!desktop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat || e.defaultPrevented) return;
      if (canWrite && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'n' && !op && !repayOpen) {
        e.preventDefault();
        openNew();
      } else if (e.key === 'Escape' && isPaneOp(op) && !isAnySheetOpen() && !isEditableTarget(e.target) && !overlayOpen) {
        e.preventDefault();
        closeAll();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [desktop, canWrite, op, repayOpen, overlayOpen, openNew, closeAll]);
}
