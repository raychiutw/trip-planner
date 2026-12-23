import { typedApi, unwrap } from '../api/typed';
import { getOfflineQueue } from '../offline';
import { createIdbLedgerStore } from './ledgerStore';
import { createLocalLedgerHub, type LocalLedgerHub } from './localLedger';
import type { ExpenseLedger } from './types';

export async function fetchLedger(tripId: string): Promise<ExpenseLedger> {
  return unwrap(await typedApi.get('/api/trips/{id}/ledger', { path: { id: tripId } }));
}

let singleton: LocalLedgerHub | null = null;
const store = createIdbLedgerStore();

export function getLocalLedgerHub(): LocalLedgerHub {
  singleton ??= createLocalLedgerHub({ store, queue: getOfflineQueue(), fetchLedger });
  return singleton;
}

export async function clearLocalLedgers(): Promise<void> {
  if (singleton) await singleton.clear();
  else await store.clearAll();
}
