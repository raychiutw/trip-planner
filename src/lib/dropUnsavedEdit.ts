import { copyText } from './copyText';
import { dismissToast, showToast } from './toastBus';
import { unsavedEdits, type UnsavedEdit } from './unsavedEdits';

export function dropUnsavedEdit(edit: UnsavedEdit, reason: string): void {
  unsavedEdits.take(edit);
  const { note } = edit.mine as { note?: string };
  const text = note?.trim();
  const notice = showToast(`${reason}，你的修改無法儲存。`, 'error', 10_000, ...(text ? [{ label: '複製', onClick: () => void copyText(text) }] : []));
  if (text) unsavedEdits.onClear(() => dismissToast(notice));
}
