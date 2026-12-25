/** 停留點卡片裡的備註：正選地點的備註（per-POI note），點了就地編輯，離開欄位就是儲存。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { updateEntryPoi } from '../../lib/entryMutations';
import { useJustSaved } from '../../hooks/useJustSaved';
import { useAutosave } from '../../hooks/useAutosave';
import InlineError from '../shared/InlineError';
import MarkdownText from '../shared/MarkdownText';
import { showToast } from '../shared/Toast';
import UnsavedEditGuard from './UnsavedEditGuard';

interface NoteTarget {
  tripId: string | null;
  entryId: number | null;
  dayNum: number | null;
  /** 正選地點；沒有就不能編輯。 */
  poiId: number | null;
  note: string;
}

export function useEntryNoteEdit({ tripId, entryId, dayNum, poiId, note: loadedNote }: NoteTarget) {
  const scopeKey = `${tripId}:${entryId}:${poiId}`;
  const [note, commitNote] = useJustSaved(loadedNote, scopeKey);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const autosave = useAutosave<{ note: string }>({
    scopeKey,
    debounceMs: 800,
    save: async (body) => {
      if (!tripId || entryId == null || poiId == null) throw new Error('Missing tripId / entryId / masterPoiId');
      const r = await updateEntryPoi(tripId, entryId, dayNum, poiId, body);
      if (!r.ok) throw new Error(r.status === 404 ? '停留點已被刪除，無法儲存' : r.message || '請稍後再試');
      if (body.note !== undefined) commitNote(body.note.trim());
      return r.data;
    },
  });
  const { state, error, patch, flush, cancel, hasUnsaved } = autosave;

  const begin = () => {
    if (poiId == null) return;
    setDraft(note);
    setEditing(true);
  };
  const change = (value: string) => {
    setDraft(value);
    patch({ note: value });
  };
  const close = useCallback(async () => {
    const saved = await flush();
    if (saved) setEditing(false);
    return saved;
  }, [flush]);
  const discard = () => {
    cancel();
    setEditing(false);
  };

  const leaveRef = useRef<() => void>(() => {});
  leaveRef.current = () => {
    if (!hasUnsaved()) return;
    const save = () => void flush().then((saved) => {
      if (!saved) showToast('備註儲存失敗', 'error', 10_000, { label: '重試', onClick: save });
    });
    save();
  };
  useEffect(() => () => leaveRef.current(), []);

  const problem = !editing ? null
    : state === 'error' ? `備註儲存失敗：${error}`
      : state === 'offline' && hasUnsaved() ? '目前離線，恢復連線後會自動儲存'
        : null;
  return { note, editing, draft, problem, begin, change, close, discard };
}

export type EntryNoteEdit = ReturnType<typeof useEntryNoteEdit>;

export function EntryNote({ entryId, canEdit, edit }: { entryId: number; canEdit: boolean; edit: EntryNoteEdit }) {
  const { note } = edit;
  const valueRef = useRef<HTMLDivElement>(null);
  const refocusRef = useRef(false);
  useEffect(() => {
    if (edit.editing || !refocusRef.current) return;
    refocusRef.current = false;
    valueRef.current?.focus();
  }, [edit.editing]);

  const finish = () => {
    refocusRef.current = true;
    void edit.close().then((saved) => { if (!saved) refocusRef.current = false; });
  };
  // 讓按鈕不搶走欄位的焦點，否則還沒按到就先因為離開欄位而存檔關閉。
  const keepFocus = (e: React.MouseEvent) => e.preventDefault();

  if (edit.editing) {
    return (
      <div className="tp-rail-detail-section">
        <textarea
          className="tp-rail-note-input"
          aria-label="備註"
          value={edit.draft}
          onChange={(e) => edit.change(e.target.value)}
          onBlur={(e) => {
            if (edit.problem || document.activeElement === e.target) return;
            void edit.close();
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key !== 'Escape' && !(e.key === 'Enter' && (e.metaKey || e.ctrlKey))) return;
            e.preventDefault();
            finish();
          }}
          autoFocus
          data-testid={`timeline-rail-note-input-${entryId}`}
        />
        {edit.problem && <InlineError message={edit.problem} className="tp-rail-edit-error" testId={`timeline-rail-note-error-${entryId}`} />}
        <div className="tp-rail-edit-actions">
          {!edit.problem && (
            <span className="tp-rail-note-kbd">
              <kbd>⌘</kbd> + <kbd>↩</kbd> 完成 · <kbd>esc</kbd> 關閉
            </span>
          )}
          {edit.problem && (
            <button type="button" className="tp-btn tp-btn-inline tp-btn-destructive" onMouseDown={keepFocus} onClick={edit.discard} data-testid={`timeline-rail-note-discard-${entryId}`}>放棄修改</button>
          )}
          <button type="button" className="tp-btn tp-btn-inline tp-btn-primary" onMouseDown={keepFocus} onClick={finish} data-testid={`timeline-rail-note-close-${entryId}`}>
            {edit.problem ? '重試' : '完成'}
          </button>
        </div>
        {edit.problem && <UnsavedEditGuard />}
      </div>
    );
  }

  if (!note && !canEdit) return null;
  // 有連結的備註不能整塊當按鈕：鍵盤改走「…」的「編輯備註」。
  const asButton = canEdit && !/https?:\/\/|www\.|\]\(/i.test(note);
  return (
    <div
      ref={valueRef}
      className={clsx('tp-rail-note-value', canEdit && 'is-editable', !note && 'is-empty')}
      role={asButton ? 'button' : undefined}
      tabIndex={asButton ? 0 : undefined}
      onClick={canEdit ? (e) => { if (!(e.target as Element).closest('a')) edit.begin(); } : undefined}
      onKeyDown={asButton ? (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        edit.begin();
      } : undefined}
      data-testid={`timeline-rail-note-value-${entryId}`}
    >
      {note ? (
        <>
          <span className="tp-rail-detail-label">備註</span>
          <MarkdownText text={note} as="div" inline />
        </>
      ) : '加上備註'}
    </div>
  );
}
