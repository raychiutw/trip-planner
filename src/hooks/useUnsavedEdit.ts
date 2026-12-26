import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { dismissToast, showToast } from '../components/shared/Toast';
import { canReturnToEdit, leftSaveFailure, type SaveFailure } from '../lib/cardSaveFailure';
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

export function useUnsavedEdit<F extends CardField>({ tripId, entryId, field, poiId, name, ready }: UnsavedTarget<F>, restore: (edit: UnsavedEdit<F>) => void) {
  const navigate = useNavigate();
  const session = useRef(unsavedEdits.session());
  const find = (read: (target: EditTarget<F>) => UnsavedEdit<F> | undefined) => () => (tripId && entryId != null ? read({ tripId, entryId, field, poiId }) : undefined);
  const edit = useSyncExternalStore(unsavedEdits.subscribe, find(unsavedEdits.peek));
  const replaced = useSyncExternalStore(unsavedEdits.subscribe, find(unsavedEdits.ofReplacedPoi));
  const restoreRef = useRef(restore);
  restoreRef.current = restore;

  useEffect(() => {
    if (!edit || !ready) return;
    unsavedEdits.take(edit);
    restoreRef.current(edit);
  }, [edit, ready]);

  const beginSave = useCallback((draft: EditDraft<F>, writtenFor = { poiId, name }) => {
    const current = () => tripId != null && entryId != null && unsavedEdits.session() === session.current;
    const target = { tripId: tripId!, entryId: entryId!, field, ...writtenFor };
    const messageOf = (failed: SaveFailure) => leftSaveFailure(writtenFor.name ?? '停留點', CARD_FIELD_LABELS[field], failed);
    return {
      saved() {
        if (current()) unsavedEdits.saved(target, draft.turns);
      },
      reportUnsaved(failure: SaveFailure) {
        if (!current()) return;
        if (!canReturnToEdit(failure)) {
          showToast(messageOf(failure), 'error', 10_000);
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
