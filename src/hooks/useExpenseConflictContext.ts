import { useEffect, useMemo, useState } from 'react';
import { typedApi, unwrap } from '../lib/api/typed';
import type { ConflictViewContext } from '../lib/expenseConflictView';
import type { Currency } from '../lib/splitCore';

interface LedgerMember {
  id: string;
  name: string;
  userId: string | null;
}

export function useExpenseConflictContext(tripId: string | undefined): ConflictViewContext {
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [members, setMembers] = useState<LedgerMember[]>([]);

  useEffect(() => {
    let alive = true;
    typedApi.get('/api/currencies')
      .then((res) => { if (alive) setCurrencies(unwrap(res).items); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    typedApi.get('/api/trips/{id}/ledger', { path: { id: tripId } })
      .then((res) => { if (alive) setMembers(unwrap(res).members); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [tripId]);

  return useMemo(() => ({
    currencies,
    memberName: (id: string) => members.find((m) => m.id === id)?.name ?? null,
    userName: (id: string) => members.find((m) => m.userId === id)?.name ?? null,
  }), [currencies, members]);
}
