import { downloadTripJson } from '../../lib/tripExport';
import { showToast } from '../../lib/toastBus';

export type TripDownloadFormat = 'pdf' | 'json';

/** 下載整趟行程並以 toast 回報結果。PDF 的程式較大，用到才載入。 */
export async function downloadTrip({ tripId, name, format }: { tripId: string; name: string; format: TripDownloadFormat }): Promise<void> {
  const trip = { name };
  try {
    if (format === 'json') {
      await downloadTripJson({ tripId, trip });
      return;
    }
    const { renderTripPrintPdf } = await import('./renderTripPrintPdf');
    let withoutNotes = false;
    const result = await renderTripPrintPdf({
      tripId, trip,
      onPhase: (phase) => showToast(phase === 'preparing' ? '正在準備 PDF…' : '正在輸出 PDF…', 'info', 1500),
      onSavedWithoutNotes: () => { withoutNotes = true; },
    });
    if (withoutNotes) {
      showToast('筆記讀取失敗，這份 PDF 沒有筆記', 'error', 10_000, { label: '重試', onClick: () => void downloadTrip({ tripId, name, format }) });
      return;
    }
    showToast(result === 'saved' ? 'PDF 已下載' : 'PDF 正在產生中', 'info', 3000);
  } catch (err) {
    console.error(`[downloadTrip] ${format} 失敗:`, err);
    showToast(format === 'pdf' ? 'PDF 產生失敗，請重試' : '下載失敗，請稍後再試', 'error', 3000);
  }
}
