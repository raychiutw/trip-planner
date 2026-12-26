import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { reasonOf, type SaveFailure } from '../../lib/cardSaveFailure';
import { unsavedEdits, type UnsavedEdit } from '../../lib/unsavedEdits';
import ConfirmModal from '../shared/ConfirmModal';
import InlineError from '../shared/InlineError';

interface ReplacedNoteProps {
  entryId: number;
  written: UnsavedEdit<'note'>;
  place?: string;
  note: string;
  save: (written: UnsavedEdit<'note'>) => Promise<SaveFailure | null>;
  refocusRef: RefObject<boolean>;
}

const POI_CHANGED: SaveFailure = { kind: 'poiChanged' };

export default function ReplacedNote({ entryId, written, place, note, save, refocusRef }: ReplacedNoteProps) {
  const [asking, setAsking] = useState<'discard' | 'replace' | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<SaveFailure | null>(null);
  const sendingRef = useRef<Promise<unknown> | null>(null);
  const { tripId, field, poiId, mine: { note: text = '' } } = written;

  useLayoutEffect(() => {
    const end = unsavedEdits.present((edit) => edit.tripId === tripId && edit.entryId === entryId && edit.field === field && edit.poiId === poiId, POI_CHANGED);
    return () => { void Promise.resolve(sendingRef.current).then(() => end()); };
  }, [tripId, entryId, field, poiId]);

  const oldPlace = written.name && written.name !== place ? `「${written.name}」` : '原本景點';
  const newPlace = place ? `「${place}」` : '另一個景點';
  const testId = `timeline-rail-note-replaced-${entryId}`;
  const errorId = `timeline-rail-note-replaced-error-${entryId}`;

  const saveHere = async () => {
    setAsking(null);
    setFailure(null);
    setSaving(true);
    refocusRef.current = true;
    const sending = save(written);
    sendingRef.current = sending;
    const failed = await sending;
    sendingRef.current = null;
    setSaving(false);
    if (failed) refocusRef.current = false;
    if (failed?.kind === 'clash') setAsking('replace');
    else setFailure(failed);
  };
  const discard = () => {
    refocusRef.current = true;
    unsavedEdits.take(written);
  };

  return (
    <div className="tp-rail-detail-section" data-testid={testId}>
      <textarea
        className="tp-rail-note-input"
        aria-label="備註"
        aria-describedby={errorId}
        value={text}
        onChange={(e) => {
          setFailure(null);
          unsavedEdits.rewrite(written, { note: e.target.value });
        }}
      />
      <InlineError
        message={`這個停留點已換成${newPlace}。你寫給${oldPlace}的備註還在，沒有存到。${failure ? reasonOf(failure) : ''}`}
        className="tp-rail-edit-error"
        testId={errorId}
      />
      <div className="tp-rail-edit-actions is-replaced">
        <button type="button" className="tp-btn tp-btn-inline tp-btn-destructive" disabled={saving} onClick={() => setAsking('discard')}>放棄修改</button>
        <button
          type="button"
          className="tp-btn tp-btn-inline tp-btn-primary"
          disabled={saving || !text.trim()}
          onClick={() => (note && note !== text.trim() ? setAsking('replace') : void saveHere())}
        >
          <span className="truncate">存到{place ?? '新景點'}</span>
        </button>
      </div>
      <ConfirmModal
        open={asking === 'discard'}
        title="放棄修改？"
        message={`你寫給${oldPlace}的備註還沒有存到，放棄後就找不回來。`}
        confirmLabel="放棄修改"
        cancelLabel="繼續編輯"
        onConfirm={discard}
        onCancel={() => setAsking(null)}
      />
      <ConfirmModal
        open={asking === 'replace'}
        title={`存到${place ? newPlace : '新景點'}？`}
        message={note ? '這裡原本有備註，存檔會取代下面的內容：' : '旅伴剛清空了這裡的備註，要存入你寫的內容嗎？'}
        confirmLabel={note ? '取代' : '存檔'}
        confirmTone={note ? 'destructive' : 'primary'}
        cancelLabel="繼續編輯"
        onConfirm={() => void saveHere()}
        onCancel={() => setAsking(null)}
      >
        {note && <p className="tp-rail-note-original">{note}</p>}
      </ConfirmModal>
    </div>
  );
}
