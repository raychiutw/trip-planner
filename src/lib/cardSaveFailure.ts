export interface SaveFailure { status: number; message?: string; code?: string; clashes?: readonly string[] }

export const clashReason = (clashes: readonly string[]) => `協作者也修改了${clashes.join('、')}。`;

export const POI_CHANGED = { status: 409, code: 'POI_CHANGED', message: '' };

function reasonOf({ status, message, code, clashes }: SaveFailure): string {
  if (clashes?.length) return clashReason(clashes);
  if (status === 404) return '此停留點已被刪除。';
  if (status === 403) return '你沒有編輯這趟行程的權限。';
  if (status === 0) return '目前無法連線，請檢查網路後再試。';
  if (code === POI_CHANGED.code) return '景點已更換。';
  if (code === 'STALE_ENTRY') return '協作者更新了此停留點。';
  if (status === 400 && code && message) return /[。！？]$/.test(message) ? message : `${message}。`;
  return '可以再試一次。';
}

const KEPT = '，輸入的內容還在';

export const canReturnToEdit = ({ status }: SaveFailure) => ![403, 404].includes(status);

/** 卡片上直接改的欄位沒存到時的說明；輸入還在編輯器裡。 */
export function cardSaveFailure(what: string, failure: SaveFailure): string {
  return `${what}沒有存到${failure.status !== 404 ? KEPT : ''}。${reasonOf(failure)}`;
}

export function leftSaveFailure(name: string, what: string, failure: SaveFailure): string {
  return `「${name}」的${what}沒有存到${canReturnToEdit(failure) ? KEPT : ''}。${reasonOf(failure)}`;
}
