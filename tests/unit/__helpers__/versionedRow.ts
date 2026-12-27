import { ApiError } from '../../../src/lib/errors';
import { EXPENSE_OFFLINE_OPS } from '../../../src/lib/expense/ops';
import { createConflictInbox } from '../../../src/lib/offline/conflictInbox';
import { createMemoryConflictStore } from '../../../src/lib/offline/conflictStore';
import { createOfflineQueue, type OfflineSend } from '../../../src/lib/offline/queueEngine';
import { createMemoryQueueStore } from '../../../src/lib/offline/queueStore';
import type { ErrorCodeType } from '../../../src/types/api';

export const failure = (status: number, code: string, extra = {}) => new ApiError(code as ErrorCodeType, status, undefined, { error: { code, ...extra } });

export function createVersionedRow<Row extends { version: number }>(start: Row, refuse: (changes: Partial<Row>) => ApiError | null = () => null) {
  let row = start;
  let exists = true;
  let remaining = Infinity;
  const seenVersions: number[] = [];
  const notAdopted: string[][] = [];
  const store = createMemoryQueueStore();
  const conflicts = createMemoryConflictStore();
  const stale = () => failure(409, 'STALE_ENTRY', { current: { ...row } });
  const send: OfflineSend = async (method, path, body) => {
    if (remaining-- <= 0) throw failure(0, 'NET_OFFLINE');
    if (method === 'DELETE') {
      if (Number(new URLSearchParams(path.split('?')[1]).get('expectedVersion')) !== row.version) throw stale();
      exists = false;
      return {};
    }
    const { expectedVersion, ...fields } = body as Partial<Row> & { expectedVersion: number };
    const changes = fields as unknown as Partial<Row>;
    seenVersions.push(expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw failure(400, 'DATA_VALIDATION');
    if (expectedVersion !== row.version) throw stale();
    const refused = refuse(changes);
    if (refused) throw refused;
    row = { ...row, ...changes, version: row.version + 1 };
    return { ...row };
  };
  return {
    cloud: () => row,
    exists: () => exists,
    seenVersions,
    notAdopted,
    list: () => conflicts.list('u1'),
    isOnline: () => remaining > 0,
    dropAfter: (requests: number) => { remaining = requests; },
    partner: (changes: Partial<Row>) => { row = { ...row, ...changes, version: row.version + 1 }; return { ...row }; },
    async openQueue() {
      const queue = createOfflineQueue({ send, store, ops: EXPENSE_OFFLINE_OPS, conflicts, onNotAdopted: (_conflict, fields) => { notAdopted.push(fields); } });
      await queue.setAccount('u1');
      return { queue, inbox: createConflictInbox({ store: conflicts, queue }) };
    },
  };
}
