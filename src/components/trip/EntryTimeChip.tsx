/** 停留點卡片上的起訖時間：點了就在同一張卡片裡編輯，關閉就是儲存。改時間走 entry 變更 module 的 updateEntry。 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import clsx from 'clsx';
import { updateEntry } from '../../lib/entryMutations';
import { cardSaveFailure, type SaveFailure } from '../../lib/cardSaveFailure';
import { dirtyFields, pick, type Fields } from '../../lib/offline/fieldMerge';
import { saveOverLatest } from '../../lib/saveOverLatest';
import { stopBase } from '../../lib/offline/tripOfflineOps';
import { noticeRecompute } from '../../lib/recomputeNotice';
import { useJustSaved } from '../../hooks/useJustSaved';
import { useKnownVersion } from '../../hooks/useKnownVersion';
import { fetchStop, type StopVersion } from '../../hooks/useStopForm';
import { useUnsavedEdit } from '../../hooks/useUnsavedEdit';
import { isAnySheetOpen } from '../../hooks/useSheetBehavior';
import { showToast } from '../shared/Toast';
import InlineError from '../shared/InlineError';
import { useKeepMine } from '../shared/KeepMineModal';
import { FormGroup, FormTimeRow } from '../form/FormRows';
import { formatTimeRange } from '../../lib/timelineUtils';
import UnsavedEditGuard from './UnsavedEditGuard';

const ORDER_ERROR = '結束時間要晚於開始時間。';
const ORDER: SaveFailure = { status: 400, code: 'ORDER', message: ORDER_ERROR };

interface Times { start: string; end: string }
const LABELS: Times = { start: '開始時間', end: '結束時間' };
const FIELDS = Object.keys(LABELS) as (keyof Times)[];
const outOfOrder = ({ start, end }: Times) => !!start && !!end && start >= end;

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
  const known = useKnownVersion(version, `${tripId}:${entryId}`);
  const [edits, setEdits] = useState<Partial<Times>>({});
  const [base, setBase] = useState<Partial<Times>>({});
  const saved: Times = { start: savedStart, end: savedEnd };
  const draft: Times = { ...saved, ...edits };
  const clashes = FIELDS.filter((f) => f in edits && f in base && base[f] !== saved[f] && edits[f] !== saved[f]);
  const clashLabels = clashes.map((f) => LABELS[f]).join('、');
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const editorId = useId();
  const chipRef = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const discardedRef = useRef(false);

  const invalid = outOfOrder(draft);
  const change = (field: keyof Times, value: string) => {
    setEdits(({ [field]: _before, ...rest }) => (value === saved[field] ? rest : { ...rest, [field]: value }));
    if (value === saved[field] || !(field in edits)) setBase((now) => ({ ...now, [field]: saved[field] }));
    setFailure(null);
  };

  const { beginSave } = useUnsavedEdit({ tripId, entryId, field: 'time', name, ready: !readOnly && !open && !saving }, (edit) => {
    const mine = pick(edit.mine, dirtyFields({ ...saved }, edit.mine)) as Partial<Times>;
    if (Object.keys(mine).length === 0) return;
    discardedRef.current = false;
    setEdits(mine);
    setBase(edit.base as Partial<Times>);
    const reason = outOfOrder({ ...saved, ...mine }) ? ORDER : edit.failure.code === ORDER.code ? { status: 400 } : edit.failure;
    setFailure(cardSaveFailure('時間', reason));
    setOpen(true);
  });

  const save = async () => {
    if (!tripId || entryId == null || dirtyFields({ ...saved }, { ...draft }).length === 0) return;
    const attempt = beginSave({ base: { ...saved }, mine: { ...edits } });
    setSaving(true);
    const outcome = await saveOverLatest({ fields: { ...saved }, version: known.current }, { ...draft }, async (changes, all, seen) => {
      if (outOfOrder(all as unknown as Times)) return { ok: false, status: 400, message: ORDER_ERROR };
      const from = seen.fields as unknown as Times;
      const body: Fields = Object.fromEntries(Object.entries(changes).map(([f, value]) => [`${f}_time`, value || null]));
      return updateEntry(tripId, entryId, dayNum, { ...body, ...(seen.version !== undefined && { expectedVersion: seen.version }) }, { queueWhenOffline: true, base: stopBase({ title: name, startTime: from.start, endTime: from.end }) });
    }, async () => {
      const stop = await fetchStop<StopVersion>(tripId, entryId);
      return { fields: { start: stop.startTime ?? '', end: stop.endTime ?? '' }, version: stop.version };
    });
    setSaving(false);
    const now = outcome.ok ? outcome.saved : outcome.latest;
    if (now) {
      known.learn(now.version);
      commitStart(now.fields.start as string);
      commitEnd(now.fields.end as string);
    }
    if (outcome.ok) {
      attempt.saved();
      setEdits({});
      setBase({});
      noticeRecompute(outcome.recompute, '時間已儲存，車程更新失敗，重新整理後再試');
      return;
    }
    const failure = {
      ...outcome.failure,
      ...(outcome.failure.status === 400 && ORDER),
      clashes: outcome.clashes.map((f) => LABELS[f as keyof Times]).join('、'),
    };
    if (!mountedRef.current) {
      attempt.left(failure);
      return;
    }
    if (failure.status === 404) {
      showToast(cardSaveFailure('時間', failure), 'error', 5000);
      return;
    }
    if (!failure.clashes) setFailure(cardSaveFailure('時間', failure));
    setOpen(true);
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  const clashing = clashes.length > 0;
  const keepMine = useKeepMine(clashLabels, () => {
    setBase((before) => ({ ...before, ...pick({ ...saved }, clashes) }));
    setOpen(false);
    setFailure(null);
    chipRef.current?.focus();
    void saveRef.current();
  });
  const { askFirst } = keepMine;
  const closeAndSave = useCallback(() => {
    if (invalid || askFirst()) return false;
    setOpen(false);
    setFailure(null);
    void saveRef.current();
    return true;
  }, [invalid, askFirst]);

  const finish = () => { if (closeAndSave()) chipRef.current?.focus(); };
  const discard = () => {
    discardedRef.current = true;
    setOpen(false);
    setFailure(null);
    setEdits({});
    setBase({});
    chipRef.current?.focus();
  };
  const toggle = () => {
    if (open) { closeAndSave(); return; }
    if (saving) return;
    discardedRef.current = false;
    setEdits({});
    setBase({});
    setOpen(true);
  };

  // 點到或移到編輯區外面就關閉並存檔；已經存失敗的留著等使用者決定。
  useEffect(() => {
    if (!open || failure || clashing) return;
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
  }, [open, failure, clashing, closeAndSave]);

  useEffect(() => {
    if (readOnly && open && !failure && !clashing) closeAndSave();
  }, [readOnly, open, failure, clashing, closeAndSave]);

  const leaveRef = useRef<() => void>(() => {});
  leaveRef.current = () => {
    if (!open || discardedRef.current || Object.keys(edits).length === 0) return;
    const blocked = clashing ? { status: 409, clashes: clashLabels } : invalid ? ORDER : null;
    if (blocked) beginSave({ base: { ...saved, ...base }, mine: { ...edits } }).left(blocked);
    else void save();
  };
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      leaveRef.current();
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
  const error = keepMine.notice ?? failure ?? (invalid ? ORDER_ERROR : null);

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
            <button type="button" className="tp-btn tp-btn-inline tp-btn-primary" onClick={finish} disabled={invalid}>{failure && !clashing ? '重試' : '完成'}</button>
          </div>
          {error && <UnsavedEditGuard onDiscard={discard} />}
          {keepMine.modal}
        </div>
      )}
    </>
  );
}
