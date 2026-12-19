import { typedApi, unwrap } from '../api/typed';
import { getOfflineQueue } from '../offline';
import { createIdbLedgerStore } from './ledgerStore';
import { createLocalLedgerHub, type LocalLedgerHub } from './localLedger';
import type { ExpenseLedger } from './types';

type UntypedGet = (path: string) => Promise<{ ok: boolean }>;

export async function fetchLedger(tripId: string): Promise<ExpenseLedger> {
  const get = (typedApi as unknown as { get: UntypedGet }).get;
  return unwrap(await get(`/api/trips/${encodeURIComponent(tripId)}/ledger`)) as unknown as ExpenseLedger;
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
