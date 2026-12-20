import { useSyncExternalStore } from 'react';
import { getLocalLedgerHub } from '../lib/expense';
import type { LocalLedger, LocalLedgerState } from '../lib/expense/localLedger';
import { getOfflineQueue } from '../lib/offline';

const noop = () => () => undefined;
const IDLE: LocalLedgerState = { status: 'loading', ledger: null, canWrite: false, pending: 0, pendingIds: [] };

export function useLocalLedger(userId: string | null | undefined, tripId: string | undefined): LocalLedgerState & { ledgerHandle: LocalLedger | null } {
  const queue = getOfflineQueue();
  const restoredAccountId = useSyncExternalStore(queue.subscribe, () => queue.getSnapshot().accountId);
  const accountId = userId ?? (userId === null ? restoredAccountId : null);
  const handle = accountId && tripId ? getLocalLedgerHub().open(accountId, tripId) : null;
  const state = useSyncExternalStore(handle?.subscribe ?? noop, () => handle?.getSnapshot() ?? IDLE);
  return { ...state, ledgerHandle: handle };
}
