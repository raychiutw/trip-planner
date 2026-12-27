import { showToast } from './toastBus';

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    showToast('已複製', 'success');
    return true;
  } catch {
    showToast('無法複製，請選取文字自行複製', 'error');
    return false;
  }
}
