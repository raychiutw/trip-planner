import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { updateEntryPoi } from '../../lib/entryMutations';
import { cardSaveFailure, type SaveFailure } from '../../lib/cardSaveFailure';
import { saveOverLatest } from '../../lib/saveOverLatest';
import { useJustSaved } from '../../hooks/useJustSaved';
import { useAutosave } from '../../hooks/useAutosave';
import { useKnownVersion } from '../../hooks/useKnownVersion';
import { fetchStop, type StopVersion } from '../../hooks/useStopForm';
import { useUnsavedEdit } from '../../hooks/useUnsavedEdit';
import InlineError from '../shared/InlineError';
import KeepMineModal, { clashNotice } from '../shared/KeepMineModal';
import MarkdownText from '../shared/MarkdownText';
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

const CLASH: SaveFailure = { status: 409, clashes: '備註' };

export function useEntryNoteEdit({ tripId, entryId, dayNum, name, poiId, note: loadedNote, version, onRestore }: NoteTarget) {
  const scopeKey = `${tripId}:${entryId}:${poiId}`;
  const [note, commitNote] = useJustSaved(loadedNote, scopeKey);
  const known = useKnownVersion(version, scopeKey);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [base, setBase] = useState('');
  const [asking, setAsking] = useState(false);
  const clashing = editing && note !== base && note !== draft.trim();
  const live = useRef({ note, base });
  live.current = { note, base };
  const rebase = (next: string) => {
    live.current.base = next;
    setBase(next);
  };
  const failureRef = useRef<SaveFailure>({ status: 0 });
  const goneScopeRef = useRef<string | null>(null);
  const autosave = useAutosave<{ note: string }>({
    scopeKey,
    debounceMs: 800,
    save: async (body) => {
      if (!tripId || entryId == null || poiId == null) throw new Error('Missing tripId / entryId / masterPoiId');
      const refuse = (failure: SaveFailure) => {
        failureRef.current = failure;
        return new Error(failure.clashes ? clashNotice(failure.clashes) : cardSaveFailure('備註', failure));
      };
      const mine = (body.note ?? '').trim();
      const { note: seen, base: started } = live.current;
      if (seen !== started && seen !== mine) throw refuse(CLASH);
      const outcome = await saveOverLatest({ fields: { note: seen }, version: known.current }, { note: mine }, (changes, _all, from) => (
        updateEntryPoi(tripId, entryId, dayNum, poiId, { ...changes, ...(from.version !== undefined && { expectedVersion: from.version }) })
      ), async () => {
        const { master } = await fetchStop<NoteStop>(tripId, entryId);
        if (master?.poiId !== poiId) throw new Error('POI changed');
        return { fields: { note: master.note?.trim() ?? '' }, version: master.version };
      });
      const now = outcome.ok ? outcome.saved : outcome.latest;
      if (now) {
        known.learn(now.version);
        live.current.note = now.fields.note as string;
        commitNote(live.current.note);
      }
      if (outcome.ok) {
        rebase(mine);
        return;
      }
      if (outcome.failure.status === 404) goneScopeRef.current = scopeKey;
      throw refuse(outcome.clashes.length > 0 ? CLASH : outcome.failure);
    },
  });
  const { state, error, patch, restore, flush, cancel, hasUnsaved } = autosave;

  const keepForLater = useUnsavedEdit({ tripId, entryId, field: 'note', poiId, name, ready: poiId != null && !editing }, (edit) => {
    const mine = edit.mine.note as string;
    if (mine.trim() === note) return;
    setDraft(mine);
    rebase(edit.base.note as string);
    setEditing(true);
    restore({ note: mine }, edit.error);
    onRestore?.();
  });

  const begin = () => {
    if (poiId == null) return;
    setDraft(note);
    rebase(note);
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
  const finish = async () => {
    if (!clashing) return close();
    setAsking(true);
    return false;
  };
  const keepMine = () => {
    setAsking(false);
    rebase(note);
    void close();
  };
  const discard = () => {
    cancel();
    setEditing(false);
  };

  const leaveRef = useRef<() => void>(() => {});
  leaveRef.current = () => {
    if (!hasUnsaved()) return;
    if (goneScopeRef.current === scopeKey) {
      keepForLater({ status: 404 }, { base: {}, mine: {} });
      return;
    }
    failureRef.current = { status: 0 };
    const edit = { base: { note: live.current.base }, mine: { note: draft } };
    void flush().then((saved) => {
      if (!saved) keepForLater(failureRef.current, edit);
    });
  };
  useEffect(() => () => leaveRef.current(), []);

  const problem = !editing ? null
    : clashing ? clashNotice('備註')
      : state === 'error' ? error
        : state === 'offline' && hasUnsaved() ? '目前離線，恢復連線後會自動儲存'
          : null;
  return { note, editing, draft, problem, clashing, asking, begin, change, close, finish, keepMine, keepEditing: () => setAsking(false), discard };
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
            {edit.problem && !edit.clashing ? '重試' : '完成'}
          </button>
        </div>
        {edit.problem && <UnsavedEditGuard onDiscard={edit.discard} />}
        <KeepMineModal open={edit.asking} what="備註" onConfirm={edit.keepMine} onCancel={edit.keepEditing} />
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
