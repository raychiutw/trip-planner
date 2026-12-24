/** 時間 chip + popover（#1262 自 TimelineRail 拆出）。改時間走 entry 變更 module 的 updateEntry。 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { updateEntry } from '../../lib/entryMutations';
import { recomputeFailedMessage } from '../../lib/travelRecompute';
import { isAnySheetOpen } from '../../hooks/useSheetBehavior';
import Icon from '../shared/Icon';
import { showToast } from '../shared/Toast';
import { TripTimePicker } from '../TripTimePicker';
import { formatTimeRange } from '../../lib/timelineUtils';

export function EntryTimeChip({ tripId, entryId, dayNum, start, end }: {
  tripId: string | null;
  entryId: number | null;
  dayNum: number | null;
  start: string | null;
  end: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [startDraft, setStartDraft] = useState(start ?? '');
  const [endDraft, setEndDraft] = useState(end ?? '');
  const chipRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  // popup 關閉時，隨 entry 最新值 seed draft（refetch / master swap 帶新時間）；開啟中
  // 不動，保住使用者進行中的編輯。
  useEffect(() => {
    if (!open) { setStartDraft(start ?? ''); setEndDraft(end ?? ''); }
  }, [start, end, open]);

  // 定位：chip 正下方；open 期間隨 scroll / resize 重算（fixed viewport 座標）。存檔改在
  // 關閉時（見下），open 期間不觸發重排，故 popup 不會邊編邊跳位、deps 只需 [open]。
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = chipRef.current?.getBoundingClientRect();
      if (r) setPos({ top: r.bottom + 6, left: r.left });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  // 開啟時把焦點移入 popup（容器 tabIndex=-1）：否則鍵盤使用者停在 chip、要 tab 過整頁才到
  // picker（popup portal 到 body、位於 DOM 末端）。pos 已於上方 layout effect 同步設好 → 此 passive
  // effect 執行時 portal 已掛載，popRef.current 可用。
  useEffect(() => {
    if (open) popRef.current?.focus();
  }, [open]);

  // 存檔：關閉 popup 時把 draft 與原值 diff，只送有變的欄位、一次 PATCH（起訖同批 → 後端
  // effective-merge 驗證先後、只觸發一次重排/重算；避免每 pick 一發 + LWW 亂序 race）。
  const flushSave = useCallback(async () => {
    if (!tripId || entryId == null) return;
    const nextStart = startDraft === '' ? null : startDraft;
    const nextEnd = endDraft === '' ? null : endDraft;
    const body: Record<string, string | null> = {};
    if (nextStart !== (start || null)) body.start_time = nextStart;
    if (nextEnd !== (end || null)) body.end_time = nextEnd;
    if (Object.keys(body).length === 0) return; // 無變動 → 不打
    // #1260：後端已依抵達時間重排當日；module 內 emit + 重算，這裡只決定 toast。
    const r = await updateEntry(tripId, entryId, dayNum, body, { queueWhenOffline: true });
    if (!r.ok) {
      // 400 = 起訖倒置（後端 effective merge 驗證）；其餘一律失敗。draft 隨關閉後 re-seed 回原值。
      showToast(r.status === 400 ? '抵達時間需早於離開時間' : '時間儲存失敗', 'error', 5000);
      return;
    }
    void r.recompute.then((ok) => {
      if (!ok) showToast(recomputeFailedMessage('時間已儲存，車程更新失敗，重新整理後再試'), 'info', 5000);
    });
  }, [tripId, entryId, dayNum, startDraft, endDraft, start, end]);

  const closeAndSave = useCallback(() => {
    setOpen(false);
    void flushSave();
  }, [flushSave]);

  // outside-click 關閉並存檔：排除本 popup、chip、以及內層 TripTimePicker 的 .tp-time-popover portal。
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('.tp-rail-time-pop, .tp-time-popover') || (t && chipRef.current?.contains(t))) return;
      closeAndSave();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, closeAndSave]);

  // Esc 關閉（#1445 F17）。popup 自己的 onKeyDown 只有「焦點在 popup 內」才收得到 Esc；
  // 用滑鼠點開 chip 時焦點留在 chip 按鈕上（popup 外），Esc 沒人接，鍵盤使用者只能按「完成」。
  // 加 document 層 listener 補這條路。焦點在 popup 內時 popup 的 onKeyDown 會 stopPropagation，
  // 這裡不會重複觸發（否則會送兩次存檔）。內層 TripTimePicker 的 popover 是 React portal，其 Esc 靠
  // 合成事件冒泡到 popup 的 onKeyDown 處理（TripTimePicker 本身沒有 Escape 處理）；若日後改成原生
  // Popover API，這條冒泡路徑會斷，要改看 :popover-open。
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // IME 組字中的 Esc 是取消組字，不是關浮層；長按的重複 keydown 只處理第一下
      // （第一下 setOpen(false) 的 cleanup 未必在下一個 keydown 前跑完，會存兩次）。
      if (e.isComposing || e.keyCode === 229 || e.repeat) return;
      // 別的浮層在最上層（engine sheet／原生 popover／行程下拉）→ Esc 讓給它，不要搶焦點或連帶關閉；
      // 與 OperationShell 的 nested guard 同一套判斷。
      if (isAnySheetOpen()) return;
      try { if (document.querySelector(':popover-open')) return; } catch { /* jsdom 不支援 :popover-open */ }
      if (document.querySelector('.tp-titlebar-trip-dropdown')) return;
      if ((e.target as HTMLElement | null)?.closest?.('.tp-time-popover')) return;
      // 焦點在 popup 內：popup 自己的 onKeyDown 會處理（並 stopPropagation）；capture 階段先到的這裡要讓開，否則存檔兩次。
      if (popRef.current?.contains(e.target as Node)) return;
      // 標成已處理：桌機右欄 panel（OperationShell）也在 document 上聽 Esc 並會整個關閉；
      // 這個 popover 不是 Popover API、也不進 sheet registry，它的 nested guard 擋不到，
      // 不標的話一次 Esc 會同時關 popover 與整個 panel（草稿一起丟）。capture 階段先於 bubble 階段的 panel handler。
      e.preventDefault();
      closeAndSave();
      chipRef.current?.focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, closeAndSave]);

  const hasTime = !!(start || end);
  const disabled = entryId == null || tripId == null;
  // WCAG 2.5.3：accessible name 以可見文字開頭（原本 aria-label 整個蓋掉可見的時間）
  const chipText = hasTime ? formatTimeRange(start ?? '', end ?? '') : '設定時間';

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        className={clsx('tp-rail-time-chip tp-btn tp-btn-inline', !hasTime && 'is-empty')}
        onClick={(e) => { e.stopPropagation(); if (disabled) return; if (open) closeAndSave(); else setOpen(true); }}
        disabled={disabled}
        aria-expanded={open}
        aria-label={`${chipText}，編輯起訖時間`}
        data-testid={entryId != null ? `timeline-rail-time-chip-${entryId}` : undefined}
      >
        <span>{chipText}</span>
        <Icon name="pencil" />
      </button>
      {open && pos && createPortal(
        <div
          ref={popRef}
          className="tp-rail-time-pop"
          style={{ top: pos.top, left: pos.left }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            // Escape 關閉並存檔、焦點歸還 chip（鍵盤流程收尾；chip 常駐掛載，resort 後 React 復用同節點）。
            if (e.key === 'Escape') { e.stopPropagation(); closeAndSave(); chipRef.current?.focus(); }
          }}
          role="dialog"
          /* ⚠ 刻意**不加** aria-modal（#1150 story 6）。它是錨定在 chip 旁的 popover：
           * 沒有 backdrop、底下內容完全可見可互動、點外面會關閉並存檔（見上方 outside-click）。
           * `aria-modal="true"` 對輔助技術的意思是「這層外面的東西是 inert 的」—— 這裡不是，
           * 宣告了就是假宣稱（螢幕閱讀器會把實際上還能用的內容藏起來）。
           * 非模態的正確收尾本來就已經有了：Escape 關閉存檔 + 焦點歸還 chip。 */
          aria-label="起訖時間"
          tabIndex={-1}
        >
          <div className="tp-rail-time-pop-row">
            <span className="tp-rail-time-pop-label">抵達</span>
            <TripTimePicker value={startDraft} onChange={setStartDraft} clearable ariaLabel="抵達時間" />
          </div>
          <div className="tp-rail-time-pop-row">
            <span className="tp-rail-time-pop-label">離開</span>
            <TripTimePicker value={endDraft} onChange={setEndDraft} clearable ariaLabel="離開時間" />
          </div>
          <button type="button" className="tp-rail-time-pop-done tp-btn tp-btn-inline tp-btn-primary" onClick={closeAndSave}>完成</button>
        </div>,
        document.body,
      )}
    </>
  );
}

