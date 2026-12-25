import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { dismissToast, showToast } from '../components/shared/Toast';
import { canReturnToEdit, cardSaveFailure, leftSaveFailure, type SaveFailure } from '../lib/cardSaveFailure';
import type { Fields } from '../lib/offline/fieldMerge';
import { routes } from '../lib/routes';
import { unsavedEdits, type CardField, type UnsavedEdit } from '../lib/unsavedEdits';

interface Target {
  tripId: string | null;
  entryId: number | null;
  field: CardField;
  poiId?: number | null;
  name?: string;
  ready: boolean;
}

const LABELS: Record<CardField, string> = { time: '時間', note: '備註' };

export function useUnsavedEdit({ tripId, entryId, field, poiId, name, ready }: Target, restore: (edit: UnsavedEdit) => void) {
  const navigate = useNavigate();
  const session = useRef(unsavedEdits.session());
  const edit = useSyncExternalStore(unsavedEdits.subscribe, () => (tripId && entryId != null ? unsavedEdits.peek({ tripId, entryId, field }) : undefined));
  const restoreRef = useRef(restore);
  restoreRef.current = restore;

  useEffect(() => {
    if (!edit || !ready) return;
    unsavedEdits.take(edit);
    if (edit.poiId === poiId) restoreRef.current(edit);
  }, [edit, ready, poiId]);

  return useCallback((failure: SaveFailure, draft: { base: Fields; mine: Fields }) => {
    if (!tripId || entryId == null || unsavedEdits.session() !== session.current) return;
    const message = leftSaveFailure(name ?? '停留點', LABELS[field], failure);
    if (!canReturnToEdit(failure)) {
      showToast(message, 'error', 10_000);
      return;
    }
    const notice = showToast(message, 'error', 10_000, {
      label: '回去處理',
      onClick: () => navigate(`${routes.tripsSelected(tripId)}&focus=${entryId}`, { state: { scrollAnchor: `entry-${entryId}` } }),
    });
    unsavedEdits.keep({ tripId, entryId, field, poiId, ...draft, error: cardSaveFailure(LABELS[field], failure), dismissNotice: () => dismissToast(notice) });
  }, [tripId, entryId, field, poiId, name, navigate]);
}
