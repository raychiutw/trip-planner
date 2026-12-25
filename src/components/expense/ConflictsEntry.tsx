import { useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import AlertPanel from '../shared/AlertPanel';
import { parseConflictPath } from '../../lib/expenseConflictView';
import type { ConflictInbox } from '../../lib/offline/conflictInbox';

export function ConflictsEntry({ inbox, tripId }: { inbox: ConflictInbox; tripId: string }) {
  const navigate = useNavigate();
  const { items } = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot);
  const count = items.filter((c) => parseConflictPath(c.path).tripId === tripId).length;
  if (count === 0) return null;
  return (
    <div className="tp-xp-conflicts-entry" data-testid="expense-conflicts-entry">
      <AlertPanel variant="error" title={`${count} 筆同步衝突`} actionLabel="檢視" onAction={() => navigate(`/trip/${encodeURIComponent(tripId)}/expense/conflicts`)} />
    </div>
  );
}
