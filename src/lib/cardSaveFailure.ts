export interface SaveFailure { status: number; message?: string; code?: string }

function reasonOf({ status, message, code }: SaveFailure, kept: boolean): string {
  if (status === 404) return '此停留點已被刪除。';
  if (status === 403) return '你沒有編輯這趟行程的權限。';
  if (status === 0) return '目前無法連線，請檢查網路後再試。';
  if (status === 400 && code && message) return /[。！？]$/.test(message) ? message : `${message}。`;
  if (status === 400 && !kept) return '伺服器不接受這個內容。';
  return '可以再試一次。';
}

export const canRetrySave = ({ status }: SaveFailure) => ![400, 403, 404].includes(status);

/** 卡片上直接改的欄位沒存到時的說明；`kept` 是輸入還看得到。 */
export function cardSaveFailure(what: string, failure: SaveFailure, kept: boolean): string {
  return `${what}沒有存到${kept && failure.status !== 404 ? '，輸入的內容還在' : ''}。${reasonOf(failure, kept)}`;
}
