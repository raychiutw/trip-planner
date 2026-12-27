import { useEffect } from 'react';
import { notAdoptedMessage } from '../lib/expenseConflictView';
import { onEarlierEditNotAdopted } from '../lib/offline';
import { showToast } from '../lib/toastBus';

export function useNotAdoptedToast(subscribe = onEarlierEditNotAdopted): void {
  useEffect(() => subscribe((conflict, fields) => { showToast(notAdoptedMessage(conflict, fields), 'info', 8_000); }), [subscribe]);
}
