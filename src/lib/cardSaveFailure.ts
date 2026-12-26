export type SaveFailure =
  | { kind: 'clash'; labels: readonly string[] }
  | { kind: 'invalid'; message: string }
  | { kind: 'stale' | 'gone' | 'forbidden' | 'offline' | 'poiChanged' | 'timeOrder' | 'retry' };

export function failureOf({ status, code, message }: { status: number; code?: string; message?: string }): SaveFailure {
  if (status === 404) return { kind: 'gone' };
  if (status === 403) return { kind: 'forbidden' };
  if (status === 0) return { kind: 'offline' };
  if (code === 'STALE_ENTRY') return { kind: 'stale' };
  if (status === 400 && code && message) return { kind: 'invalid', message };
  return { kind: 'retry' };
}

export const clashReason = (clashes: readonly string[]) => `協作者也修改了${clashes.join('、')}。`;

export const TIME_ORDER_REASON = '結束時間要晚於開始時間。';

export function reasonOf(failure: SaveFailure): string {
  switch (failure.kind) {
    case 'clash': return clashReason(failure.labels);
    case 'gone': return '此停留點已被刪除。';
    case 'forbidden': return '你沒有編輯這趟行程的權限。';
    case 'offline': return '目前無法連線，請檢查網路後再試。';
    case 'poiChanged': return '景點已更換。';
    case 'stale': return '協作者更新了此停留點。';
    case 'timeOrder': return TIME_ORDER_REASON;
    case 'invalid': return /[。！？]$/.test(failure.message) ? failure.message : `${failure.message}。`;
    case 'retry': return '可以再試一次。';
  }
}

const KEPT = '，輸入的內容還在';

export const canReturnToEdit = ({ kind }: SaveFailure) => kind !== 'forbidden' && kind !== 'gone';

/** 卡片上直接改的欄位沒存到時的說明；輸入還在編輯器裡。 */
export function cardSaveFailure(what: string, failure: SaveFailure): string {
  return `${what}沒有存到${failure.kind !== 'gone' ? KEPT : ''}。${reasonOf(failure)}`;
}

export function leftSaveFailure(name: string, what: string, failure: SaveFailure): string {
  return `「${name}」的${what}沒有存到${canReturnToEdit(failure) ? KEPT : ''}。${reasonOf(failure)}`;
}
