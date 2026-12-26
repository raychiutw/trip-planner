import { useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import AlertPanel from '../shared/AlertPanel';
import { parseConflictPath } from '../../lib/expenseConflictView';
import { routes } from '../../lib/routes';
import type { ConflictInbox } from '../../lib/offline/conflictInbox';

const STYLES = `
.tp-conflicts-entry > .tp-alert-panel { align-items: center; margin: 0 0 16px; padding: 8px 12px; border: 0; }
`;

export function ConflictsEntry({ inbox, tripId }: { inbox: ConflictInbox; tripId: string }) {
  const navigate = useNavigate();
  const { items } = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot);
  const count = items.filter((c) => parseConflictPath(c.path).tripId === tripId).length;
  if (count === 0) return null;
  return (
    <div className="tp-conflicts-entry" data-testid="expense-conflicts-entry">
      <style>{STYLES}</style>
      <AlertPanel variant="error" title={`${count} 筆同步衝突`} actionLabel="檢視" onAction={() => navigate(routes.tripSyncConflicts(tripId))} />
    </div>
  );
}
