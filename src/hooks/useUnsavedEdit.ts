import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { dismissToast, showToast } from '../components/shared/Toast';
import { canReturnToEdit, leftSaveFailure, type SaveFailure } from '../lib/cardSaveFailure';
import type { Fields } from '../lib/offline/fieldMerge';
import { unsavedEdits, type CardField, type EditTarget, type UnsavedEdit } from '../lib/unsavedEdits';

export interface UnsavedTarget {
  tripId: string | null;
  entryId: number | null;
  field: CardField;
  poiId?: number | null;
  name?: string;
  ready: boolean;
}

const LABELS: Record<CardField, string> = { time: '時間', note: '備註' };

export function useUnsavedEdit({ tripId, entryId, field, poiId, name, ready }: UnsavedTarget, restore: (edit: UnsavedEdit) => void) {
  const navigate = useNavigate();
  const session = useRef(unsavedEdits.session());
  const find = (read: (target: EditTarget) => UnsavedEdit | undefined) => () => (tripId && entryId != null ? read({ tripId, entryId, field, poiId }) : undefined);
  const edit = useSyncExternalStore(unsavedEdits.subscribe, find(unsavedEdits.peek));
  const replaced = useSyncExternalStore(unsavedEdits.subscribe, find(unsavedEdits.ofReplacedPoi));
  const restoreRef = useRef(restore);
  restoreRef.current = restore;

  useEffect(() => {
    if (!edit || !ready) return;
    unsavedEdits.take(edit);
    restoreRef.current(edit);
  }, [edit, ready]);

  const beginSave = useCallback((draft: { base: Fields; mine: Fields }, writtenFor = { poiId, name }) => {
    const turn = unsavedEdits.nextTurn();
    const current = () => tripId != null && entryId != null && unsavedEdits.session() === session.current;
    const target = { tripId: tripId!, entryId: entryId!, field, poiId: writtenFor.poiId };
    return {
      saved() {
        if (current()) unsavedEdits.saved(target, Object.keys(draft.mine), turn);
      },
      left(failure: SaveFailure) {
        if (!current()) return;
        const message = leftSaveFailure(writtenFor.name ?? '停留點', LABELS[field], failure);
        if (!canReturnToEdit(failure)) {
          showToast(message, 'error', 10_000);
          return;
        }
        unsavedEdits.keep({ ...target, ...draft, failure }, turn, () => {
          const notice = showToast(message, 'error', 10_000, {
            label: '回去處理',
            onClick: () => navigate(...unsavedEdits.placeOf(target)),
          });
          return () => dismissToast(notice);
        });
      },
    };
  }, [tripId, entryId, field, poiId, name, navigate]);
  return { beginSave, replaced };
}
