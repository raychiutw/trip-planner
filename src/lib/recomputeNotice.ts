import { showToast } from './toastBus';
import { recomputeFailedMessage } from './travelRecompute';

export function noticeRecompute(recompute: Promise<boolean>, message = '停留點已儲存，但車程更新失敗，重新整理後再試'): void {
  void recompute.then((ok) => { if (!ok) showToast(recomputeFailedMessage(message), 'info', 5000); });
}

export const STOP_DELETED_RECOMPUTE_FAILED = '停留點已刪除，但車程更新失敗，重新整理後再試';
