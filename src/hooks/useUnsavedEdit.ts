import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { dismissToast, showToast } from '../components/shared/Toast';
import { canReturnToEdit, leftSaveFailure, type SaveFailure } from '../lib/cardSaveFailure';
import { copyText } from '../lib/copyText';
import { stopOnTripPage } from '../lib/routes';
import { CARD_FIELD_LABELS, unsavedEdits, type CardField, type EditDraft, type EditTarget, type UnsavedEdit } from '../lib/unsavedEdits';

export interface UnsavedTarget<F extends CardField> {
  tripId: string | null;
  entryId: number | null;
  field: F;
  poiId?: number | null;
  name?: string;
  ready: boolean;
}

export function useUnsavedEdit<F extends CardField>({ tripId, entryId, field, poiId, name, ready }: UnsavedTarget<F>, restore: (edit: UnsavedEdit<F>) => void, drop: () => void) {
  const navigate = useNavigate();
  const find = (read: (target: EditTarget<F>) => UnsavedEdit<F> | undefined) => () => (tripId && entryId != null ? read({ tripId, entryId, field, poiId }) : undefined);
  const edit = useSyncExternalStore(unsavedEdits.subscribe, find(unsavedEdits.peek));
  const replaced = useSyncExternalStore(unsavedEdits.subscribe, find(unsavedEdits.ofReplacedPoi));
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const dropRef = useRef(drop);
  dropRef.current = drop;
  const timesCleared = useSyncExternalStore(unsavedEdits.subscribe, unsavedEdits.timesCleared);
  const seenClearedRef = useRef(timesCleared);

  useLayoutEffect(() => {
    if (seenClearedRef.current === timesCleared) return;
    seenClearedRef.current = timesCleared;
    dropRef.current();
  }, [timesCleared]);

  useEffect(() => {
    if (!edit || !ready) return;
    unsavedEdits.take(edit);
    restoreRef.current(edit);
  }, [edit, ready]);

  const beginSave = useCallback((draft: EditDraft<F>, writtenFor = { poiId, name }) => {
    const hasTarget = tripId != null && entryId != null;
    const target = { tripId: tripId!, entryId: entryId!, field, ...writtenFor };
    const messageOf = (failed: SaveFailure) => leftSaveFailure(writtenFor.name ?? '停留點', CARD_FIELD_LABELS[field], failed);
    return {
      saved() {
        if (hasTarget) unsavedEdits.saved(target, draft.turns);
      },
      reportUnsaved(failure: SaveFailure) {
        if (!hasTarget || unsavedEdits.isFromBeforeClear(draft.turns)) return;
        if (!canReturnToEdit(failure)) {
          const { note } = draft.mine as { note?: string };
          const copyable = failure.kind === 'forbidden' ? note?.trim() : undefined;
          const notice = showToast(messageOf(failure), 'error', 10_000, ...(copyable ? [{ label: '複製', onClick: () => void copyText(copyable) }] : []));
          if (copyable) unsavedEdits.onClear(() => dismissToast(notice));
          return;
        }
        unsavedEdits.keep({ ...target, ...draft, failure }, (edit) => {
          const notice = showToast(messageOf(edit.failure), 'error', 10_000, {
            label: '回去處理',
            onClick: () => navigate(...stopOnTripPage(target)),
          });
          return () => dismissToast(notice);
        });
      },
    };
  }, [tripId, entryId, field, poiId, name, navigate]);
  return { beginSave, replaced };
}
