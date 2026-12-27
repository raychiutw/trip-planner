import { Fragment, useState } from 'react';
import FormSheet from '../form/FormSheet';
import { FormDateRow, FormGroup, FormInputRow, FormRow, FormTextAreaRow, FormTimeRow } from '../form/FormRows';
import { TripSelect } from '../TripSelect';
import ConfirmModal from '../shared/ConfirmModal';
import { showToast } from '../shared/Toast';
import { ApiError } from '../../lib/errors';
import { createNote, deleteNote, setNoteMaintenance, updateNote, type NoteFields } from '../../lib/noteMutations';
import { changedFields, combineDateTime, draftOf, missingRequired, rowName, splitDateTime, type NoteField, type NoteRow, type NoteSectionSpec } from '../../lib/noteForms';

export interface NoteSheetProps {
  tripId: string;
  spec: NoteSectionSpec;
  row: NoteRow | null;
  month?: string;
  onSaved: (row: NoteRow) => void;
  onDeleted: () => void;
  onStale: () => Promise<NoteRow | null>;
  onClose: () => void;
}

export default function NoteSheet({ tripId, spec, row, month, onSaved, onDeleted, onStale, onClose }: NoteSheetProps) {
  const [initial] = useState(() => draftOf(spec, row));
  const [seen, setSeen] = useState(row);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const changes = changedFields(initial, draft);
  const dirty = Object.keys(changes).length > 0;
  const set = (patch: NoteFields) => setDraft((prev) => ({ ...prev, ...patch }));

  const run = async (work: () => Promise<void>, fallback: string, again = '。你輸入的內容還在，再按一次就會存成你的版本。') => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.code === 'STALE_ENTRY') {
        const latest = await onStale();
        if (latest) setSeen(latest);
        setError(latest
          ? `旅伴剛改過這一則${again}`
          : '旅伴剛改過或刪掉這一則，現在讀不到最新內容。你輸入的內容還在，請稍後再試。');
      } else {
        setError(`${fallback}，輸入的內容還在。${err instanceof Error ? err.message : ''}`);
      }
    }
  };

  const sameIn = (fields: NoteFields, a: NoteRow, b: NoteRow) => {
    const [one, other] = [draftOf(spec, a), draftOf(spec, b)];
    return Object.keys(fields).every((key) => one[key] === other[key]);
  };

  const save = () => run(async () => {
    if (row && !dirty) { onClose(); return; }
    const saved = row && seen
      ? await updateNote<NoteRow>(tripId, spec.key, sameIn(changes, row, seen) ? row : seen, changes)
      : await createNote<NoteRow>(tripId, spec.key, { ...spec.defaults, ...changes });
    if (row?.managedBy === 'ai' && saved.managedBy === 'human') showToast('已改為人工維護，Bot 不會覆蓋此項目', 'info', 4000);
    onSaved(saved);
  }, '沒有存到');

  const remove = () => {
    if (!row || !seen) return;
    setConfirmingDelete(false);
    void run(async () => {
      await deleteNote(tripId, spec.key, sameIn(initial, row, seen) ? row : seen);
      showToast('已刪除', 'info', 4000);
      onDeleted();
    }, '沒有刪除', '，還沒有刪除。仍要刪除請再按一次。');
  };

  const returnToBot = () => {
    if (!row || (spec.key !== 'pretrip' && spec.key !== 'emergency')) return;
    const section = spec.key;
    void run(async () => {
      const saved = await setNoteMaintenance<NoteRow>(tripId, section, row, 'ai');
      showToast('已交還 Bot 維護，Bot 之後可以更新此項目', 'success', 4000);
      onSaved(saved);
    }, '沒有交還');
  };
  const canReturn = !!row && row.origin === 'ai' && row.managedBy === 'human' && (spec.key === 'pretrip' || spec.key === 'emergency');

  const field = (f: NoteField, group: string | undefined) => {
    const value = String(draft[f.key]);
    const onChange = (next: string) => set({ [f.key]: next });
    const testId = `note-field-${f.key}`;
    switch (f.type) {
      case 'area':
        return <FormTextAreaRow label={f.label} placeholder={f.placeholder} value={value} onChange={onChange} testId={testId} />;
      case 'select':
        return (
          <FormRow label={f.label} testId={testId} accessory={
            <TripSelect variant="menu" ariaLabel={f.label} value={value} options={[...(f.options ?? [])]} onChange={onChange} />
          } />
        );
      case 'dateTime': {
        const { date, time } = splitDateTime(value);
        return (
          <>
            <FormDateRow label="日期" ariaLabel={`${f.label}日期`} value={date} month={month} clearable onChange={(next) => onChange(combineDateTime(next, time))} testId={`${testId}-date`} />
            <FormTimeRow label="時間" ariaLabel={`${f.label}時間`} value={time} clearable onChange={(next) => onChange(combineDateTime(date, next))} testId={`${testId}-time`} />
          </>
        );
      }
      case 'count':
        return (
          <FormInputRow label={f.label} inputMode="numeric" placeholder="選填" value={value === '0' ? '' : value}
            onChange={(next) => set({ [f.key]: Number(next.replace(/\D/g, '').slice(0, 4)) })} testId={testId} />
        );
      default:
        return (
          <FormInputRow label={f.label} ariaLabel={group ? `${group}${f.label}` : f.label} type={f.type} required={f.required}
            placeholder={f.placeholder ?? (f.required ? '必填' : '選填')} value={value} onChange={onChange} testId={testId} />
        );
    }
  };

  return (
    <>
      <FormSheet
        title={`${row ? '編輯' : '新增'}${spec.title}`}
        testId="note-sheet"
        onClose={onClose}
        submit={{ label: row ? '儲存' : '加入', onSubmit: () => void save(), disabled: missingRequired(spec, draft), busy, testId: 'note-submit' }}
        dirty={dirty}
        error={error}
        errorTestId="note-sheet-error"
      >
        {spec.groups.map((group, i) => (
          <FormGroup key={group.title ?? i} title={group.title}>
            {group.fields.map((f) => <Fragment key={f.key}>{field(f, group.title)}</Fragment>)}
          </FormGroup>
        ))}
        {canReturn && (
          <FormGroup note={dirty ? '先儲存或捨棄變更，才能交還。' : '這一則原本由 Bot 寫入，你改過後就由你維護。'}>
            <FormRow label="交還 Bot 維護" action onPress={returnToBot} disabled={dirty || busy} testId="note-return-to-bot" />
          </FormGroup>
        )}
        {row && (
          <FormGroup>
            <FormRow label={`刪除${spec.title}`} action danger onPress={() => setConfirmingDelete(true)} disabled={busy} testId="note-delete" />
          </FormGroup>
        )}
      </FormSheet>
      <ConfirmModal
        open={confirmingDelete}
        title={row ? `刪除「${rowName(spec, row)}」？` : ''}
        message={`這則${spec.title}會永久刪除，無法復原。`}
        confirmLabel={`刪除${spec.title}`}
        onConfirm={remove}
        onCancel={() => setConfirmingDelete(false)}
      />
    </>
  );
}
