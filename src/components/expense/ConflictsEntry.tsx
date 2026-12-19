import { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { parseConflictPath } from '../../lib/expenseConflictView';
import type { ConflictInbox } from '../../lib/offline/conflictInbox';

const STYLES = `
.tp-conflicts-entry { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; padding: 12px 16px; min-height: var(--spacing-tap-min); border-radius: var(--radius-lg); background: var(--color-background); border: 1px solid var(--color-border); color: var(--color-destructive); font-weight: 600; text-decoration: none; }
.tp-conflicts-entry:hover { filter: brightness(var(--hover-brightness)); }
`;

export function ConflictsEntry({ inbox, tripId }: { inbox: ConflictInbox; tripId: string }) {
  const { items } = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot);
  const count = items.filter((c) => parseConflictPath(c.path).tripId === tripId).length;
  if (count === 0) return null;
  return (
    <>
      <style>{STYLES}</style>
      <Link className="tp-conflicts-entry" to={`/trip/${encodeURIComponent(tripId)}/expense/conflicts`} data-testid="expense-conflicts-entry">
        <span>{count} 筆離線時的變更需要處理</span>
        <span aria-hidden="true">›</span>
      </Link>
    </>
  );
}
