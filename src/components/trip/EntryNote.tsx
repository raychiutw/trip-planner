import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { updateEntryPoi } from '../../lib/entryMutations';
import { cardSaveFailure, failureOf, type SaveFailure } from '../../lib/cardSaveFailure';
import { ApiError } from '../../lib/errors';
import { useJustSaved } from '../../hooks/useJustSaved';
import { useAutosave } from '../../hooks/useAutosave';
import { fetchStop, type StopVersion } from '../../hooks/useStopForm';
import { useCardSave } from '../../hooks/useCardSave';
import { unsavedEdits, type UnsavedEdit } from '../../lib/unsavedEdits';
import InlineError from '../shared/InlineError';
import { clashNotice, useKeepMine } from '../shared/KeepMineModal';
import MarkdownText from '../shared/MarkdownText';
import { showToast } from '../shared/Toast';
import UnsavedEditGuard from './UnsavedEditGuard';

interface NoteTarget {
  tripId: string | null;
  entryId: number | null;
  dayNum: number | null;
  name?: string;
  poiId: number | null;
  note: string;
  version?: number;
  onRestore?: () => void;
}

type NoteStop = StopVersion & { master?: { poiId?: number; note?: string | null; version?: number } | null };

const LABELS = { note: '備註' };
const CLASH: SaveFailure = { kind: 'clash', labels: [LABELS.note] };
const POI_CHANGED: SaveFailure = { kind: 'poiChanged' };

export function useEntryNoteEdit({ tripId, entryId, dayNum, name, poiId, note: loadedNote, version, onRestore }: NoteTarget) {
  const scopeOf = (poi: number | null) => `${tripId}:${entryId}:${poi}`;
  const scopeKey = scopeOf(poiId);
  const [note, commitNote] = useJustSaved(loadedNote, scopeKey);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [base, setBase] = useState('');
  const clashing = editing && note !== base && note !== draft.trim();
  const live = useRef({ scopeKey, note, base });
  live.current = { scopeKey, note, base };
  const rebase = (next: string) => {
    if (live.current.scopeKey !== scopeKey) return;
    live.current.base = next;
    setBase(next);
  };
  const failureRef = useRef<SaveFailure>({ kind: 'offline' });
  const turnRef = useRef(0);
  const goneScopeRef = useRef<string | null>(null);
  const writtenForRef = useRef({ poiId, name });
  const autosave = useAutosave<{ note: string }>({
    scopeKey,
    debounceMs: 800,
    save: async (body) => {
      if (!tripId || entryId == null || poiId == null) throw new Error('Missing tripId / entryId / masterPoiId');
      const refuse = (failure: SaveFailure) => {
        failureRef.current = failure;
        return new Error((failure.kind === 'clash' && clashNotice(failure.labels)) || cardSaveFailure('備註', failure));
      };
      const mine = (body.note ?? '').trim();
      const { note: seen, base: started } = live.current;
      if (seen !== started && seen !== mine) throw refuse(CLASH);
      const result = await saveCard({ base: { note: seen }, mine: { note: mine }, turns: { note: turnRef.current } }, async (changes, _all, from) => {
        const sent = await updateEntryPoi(tripId, entryId, dayNum, poiId, { ...changes, ...(from.version !== undefined && { expectedVersion: from.version }) });
        if (sent.ok) return sent;
        if (sent.status !== 404) return { ok: false, failure: failureOf(sent) };
        const failure = await fetchStop<NoteStop>(tripId, entryId).then(
          ({ master }): SaveFailure => (master?.poiId !== poiId ? POI_CHANGED : { kind: 'retry' }),
          (error: unknown) => failureOf({ status: error instanceof ApiError ? error.status : 0 }),
        );
        return { ok: false, failure };
      }, async () => {
        const { master } = await fetchStop<NoteStop>(tripId, entryId);
        if (master?.poiId !== poiId) throw new Error('POI changed');
        return { fields: { note: master.note?.trim() ?? '' }, version: master.version };
      });
      if (result.ok) {
        rebase(mine);
        return;
      }
      if (result.failure.kind === 'gone') goneScopeRef.current = scopeKey;
      throw refuse(result.failure);
    },
  });
  const { state, error, patch, restore, flush, cancel, hasUnsaved } = autosave;

  const { save: saveCard, beginSave, replaced } = useCardSave({
    tripId, entryId, field: 'note', poiId, name, version, labels: LABELS, ready: poiId != null && !editing,
    commit: (now) => {
      const saved = now.note as string;
      if (live.current.scopeKey === scopeKey) live.current.note = saved;
      commitNote(saved);
    },
  }, (edit) => {
    const mine = edit.mine.note as string;
    if (mine.trim() === note) return;
    writtenForRef.current = { poiId, name };
    turnRef.current = edit.turns.note!;
    setDraft(mine);
    rebase(edit.base.note as string);
    setEditing(true);
    restore({ note: mine }, cardSaveFailure('備註', edit.failure));
    onRestore?.();
  });
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;
  useEffect(() => { if (replaced) onRestoreRef.current?.(); }, [replaced]);

  const begin = () => {
    if (poiId == null) return;
    writtenForRef.current = { poiId, name };
    setDraft(note);
    rebase(note);
    setEditing(true);
  };
  const change = (value: string) => {
    turnRef.current = unsavedEdits.nextTurn();
    setDraft(value);
    patch({ note: value });
  };
  const close = useCallback(async () => {
    const done = await flush() && !hasUnsaved();
    if (done) setEditing(false);
    return done;
  }, [flush, hasUnsaved]);
  const keepMine = useKeepMine(clashing ? [LABELS.note] : [], () => {
    rebase(note);
    void close();
  });
  const finish = async () => !keepMine.askFirst() && close();
  const discard = () => {
    cancel();
    setEditing(false);
  };

  const setAsideRef = useRef<() => void>(() => {});
  setAsideRef.current = () => {
    if (!editing || poiId == null || writtenForRef.current.poiId === poiId) return;
    if (draft.trim() !== live.current.base) beginSave({ base: { note: live.current.base }, mine: { note: draft }, turns: { note: turnRef.current } }, writtenForRef.current).reportUnsaved(POI_CHANGED);
    cancel(scopeOf(writtenForRef.current.poiId));
    setEditing(false);
  };
  useLayoutEffect(() => setAsideRef.current(), [poiId]);

  const leaveRef = useRef<() => void>(() => {});
  leaveRef.current = () => {
    if (!hasUnsaved()) return;
    if (goneScopeRef.current === scopeKey) {
      beginSave({ base: {}, mine: {}, turns: {} }).reportUnsaved({ kind: 'gone' });
      return;
    }
    failureRef.current = { kind: 'offline' };
    const attempt = beginSave({ base: { note: live.current.base }, mine: { note: draft }, turns: { note: turnRef.current } });
    void flush().then((saved) => {
      if (!saved) attempt.reportUnsaved(failureRef.current);
    });
  };
  useEffect(() => () => leaveRef.current(), []);

  const problem = !editing ? null
    : keepMine.notice ?? (state === 'error' ? error
      : state === 'offline' && hasUnsaved() ? '目前離線，恢復連線後會自動儲存'
        : null);
  return { note, editing, draft, problem, clashing, begin, change, close, finish, keepMineModal: keepMine.modal, discard, replaced };
}

export type EntryNoteEdit = ReturnType<typeof useEntryNoteEdit>;

function ReplacedPoiNote({ entryId, edit }: { entryId: number; edit: UnsavedEdit }) {
  const written = edit.mine.note as string;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(written);
      showToast('已複製備註', 'success');
    } catch {
      showToast('無法複製，請選取文字自行複製', 'error');
    }
  };
  return (
    <div className="tp-rail-detail-section" data-testid={`timeline-rail-note-replaced-${entryId}`}>
      <InlineError message="景點已更換，這段備註沒有存到。" className="tp-rail-edit-error" />
      <textarea className="tp-rail-note-input" aria-label="沒有存到的備註" value={written} readOnly />
      <div className="tp-rail-edit-actions">
        <button type="button" className="tp-btn tp-btn-inline tp-btn-destructive" onClick={() => unsavedEdits.take(edit)}>放棄修改</button>
        <button type="button" className="tp-btn tp-btn-inline tp-btn-primary" onClick={() => void copy()}>複製備註</button>
      </div>
    </div>
  );
}

export function EntryNote({ entryId, canEdit, edit }: { entryId: number; canEdit: boolean; edit: EntryNoteEdit }) {
  return (
    <>
      {edit.replaced && <ReplacedPoiNote entryId={entryId} edit={edit.replaced} />}
      <NoteField entryId={entryId} canEdit={canEdit} edit={edit} />
    </>
  );
}

function NoteField({ entryId, canEdit, edit }: { entryId: number; canEdit: boolean; edit: EntryNoteEdit }) {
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
    void edit.finish().then((saved) => { if (!saved) refocusRef.current = false; });
  };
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
            if (edit.problem || document.activeElement === e.target || e.target.closest('[hidden]')) return;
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
            {edit.problem && !edit.clashing ? '重試' : '完成'}
          </button>
        </div>
        {edit.problem && <UnsavedEditGuard onDiscard={edit.discard} />}
        {edit.keepMineModal}
      </div>
    );
  }

  if (!note && !canEdit) return null;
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
