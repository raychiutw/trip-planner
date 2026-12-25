/** 停留點卡片上的起訖時間：點了就在同一張卡片裡編輯，關閉就是儲存。改時間走 entry 變更 module 的 updateEntry。 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import clsx from 'clsx';
import { updateEntry } from '../../lib/entryMutations';
import { canRetrySave, cardSaveFailure } from '../../lib/cardSaveFailure';
import { stopBase } from '../../lib/offline/tripOfflineOps';
import { noticeRecompute } from '../../lib/recomputeNotice';
import { useJustSaved } from '../../hooks/useJustSaved';
import { isAnySheetOpen } from '../../hooks/useSheetBehavior';
import { showToast } from '../shared/Toast';
import InlineError from '../shared/InlineError';
import { FormGroup, FormTimeRow } from '../form/FormRows';
import { formatTimeRange } from '../../lib/timelineUtils';
import UnsavedEditGuard from './UnsavedEditGuard';

const ORDER_ERROR = '結束時間要晚於開始時間。';

interface Times { start: string; end: string }

export function EntryTimeChip({ tripId, entryId, dayNum, name, start, end, version, readOnly = false }: {
  tripId: string | null;
  entryId: number | null;
  dayNum: number | null;
  name?: string;
  start: string | null;
  end: string | null;
  version?: number;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [savedStart, commitStart] = useJustSaved(start ?? '', `${tripId}:${entryId}`);
  const [savedEnd, commitEnd] = useJustSaved(end ?? '', `${tripId}:${entryId}`);
  const [edits, setEdits] = useState<Partial<Times>>({});
  const saved: Times = { start: savedStart, end: savedEnd };
  const draft: Times = { ...saved, ...edits };
  const [failure, setFailure] = useState<string | null>(null);
  const editorId = useId();
  const chipRef = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const savingRef = useRef(false);

  const invalid = !!draft.start && !!draft.end && draft.start >= draft.end;
  const change = (field: keyof Times, value: string) => {
    setEdits(({ [field]: _before, ...rest }) => (value === saved[field] ? rest : { ...rest, [field]: value }));
    setFailure(null);
  };

  const save = async () => {
    if (!tripId || entryId == null) return;
    const body: Record<string, string | null> = {};
    if (draft.start !== savedStart) body.start_time = draft.start || null;
    if (draft.end !== savedEnd) body.end_time = draft.end || null;
    if (Object.keys(body).length === 0) return;
    savingRef.current = true;
    const r = await updateEntry(tripId, entryId, dayNum, body, { queueWhenOffline: true, base: stopBase({ title: name, startTime: savedStart, endTime: savedEnd }), version });
    savingRef.current = false;
    if (!r.ok) {
      const failed = r.status === 400 ? { ...r, code: 'ORDER', message: ORDER_ERROR } : r;
      const reason = cardSaveFailure('時間', failed, mountedRef.current);
      if (r.status === 404) {
        showToast(reason, 'error', 5000);
        return;
      }
      if (!mountedRef.current) {
        showToast(reason, 'error', 10_000, canRetrySave(r) ? { label: '重試', onClick: () => void saveRef.current() } : undefined);
        return;
      }
      setFailure(reason);
      setOpen(true);
      return;
    }
    if ('start_time' in body) commitStart(draft.start);
    if ('end_time' in body) commitEnd(draft.end);
    setEdits({});
    noticeRecompute(r.recompute, '時間已儲存，車程更新失敗，重新整理後再試');
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  const closeAndSave = useCallback(() => {
    if (invalid) return false;
    setOpen(false);
    setFailure(null);
    void saveRef.current();
    return true;
  }, [invalid]);

  const finish = () => { if (closeAndSave()) chipRef.current?.focus(); };
  const discard = () => {
    setOpen(false);
    setFailure(null);
    chipRef.current?.focus();
  };
  const toggle = () => {
    if (open) { closeAndSave(); return; }
    if (savingRef.current) return;
    setEdits({});
    setOpen(true);
  };

  // 點到或移到編輯區外面就關閉並存檔；已經存失敗的留著等使用者決定。
  useEffect(() => {
    if (!open || failure) return;
    const onOutside = (e: Event) => {
      const target = e.target as Node | null;
      if (!target || editorRef.current?.contains(target) || chipRef.current?.contains(target)) return;
      closeAndSave();
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open, failure, closeAndSave]);

  useEffect(() => {
    if (readOnly && open && !failure) closeAndSave();
  }, [readOnly, open, failure, closeAndSave]);

  const pendingRef = useRef(false);
  pendingRef.current = open && !failure && !invalid;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pendingRef.current) void saveRef.current();
    };
  }, []);

  // 焦點不在編輯區時的 Esc（#1445 F17）；在編輯區裡由下面的 onKeyDown 處理，兩邊不重複存檔。
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // IME 組字中的 Esc 是取消組字，不是關閉；長按的重複 keydown 只處理第一下。
      if (e.isComposing || e.keyCode === 229 || e.repeat) return;
      // 別的浮層在最上層時 Esc 讓給它，與 OperationShell 的 nested guard 同一套判斷。
      if (isAnySheetOpen()) return;
      try { if (document.querySelector(':popover-open')) return; } catch { /* jsdom 不支援 :popover-open */ }
      if (editorRef.current?.contains(e.target as Node)) return;
      // 標成已處理：桌機右欄（OperationShell）也在 document 上聽 Esc，不標的話會連右欄一起關掉。
      e.preventDefault();
      if (closeAndSave()) chipRef.current?.focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, closeAndSave]);

  const timeText = formatTimeRange(savedStart, savedEnd);
  if (readOnly) return timeText ? <span className="tp-rail-time">{timeText}</span> : null;

  const disabled = entryId == null || tripId == null;
  // WCAG 2.5.3：accessible name 以可見文字開頭
  const chipText = timeText || '設定時間';
  const error = failure ?? (invalid ? ORDER_ERROR : null);

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        className={clsx('tp-rail-time-chip', !timeText && 'is-empty')}
        onClick={(e) => { e.stopPropagation(); toggle(); }}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? editorId : undefined}
        aria-label={`${chipText}，編輯起訖時間`}
        data-testid={entryId != null ? `timeline-rail-time-chip-${entryId}` : undefined}
      >
        <span>{chipText}</span>
      </button>
      {open && (
        <div
          ref={editorRef}
          id={editorId}
          className="tp-rail-time-edit"
          role="group"
          aria-label="起訖時間"
          data-no-context-menu
          data-testid={`timeline-rail-time-edit-${entryId}`}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing || e.repeat) return;
            e.preventDefault();
            e.stopPropagation();
            finish();
          }}
        >
          <FormGroup>
            <FormTimeRow label="開始" ariaLabel="開始時間" value={draft.start} onChange={(v) => change('start', v)} clearable />
            <FormTimeRow label="結束" ariaLabel="結束時間" value={draft.end} onChange={(v) => change('end', v)} clearable />
          </FormGroup>
          {error && <InlineError message={error} className="tp-rail-edit-error" testId={`timeline-rail-time-error-${entryId}`} />}
          <div className="tp-rail-edit-actions">
            {error && <button type="button" className="tp-btn tp-btn-inline tp-btn-destructive" onClick={discard}>放棄修改</button>}
            <button type="button" className="tp-btn tp-btn-inline tp-btn-primary" onClick={finish} disabled={invalid}>{failure ? '重試' : '完成'}</button>
          </div>
          {error && <UnsavedEditGuard />}
        </div>
      )}
    </>
  );
}
