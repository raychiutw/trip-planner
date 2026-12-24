import { useState } from 'react';
import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import Icon from '../shared/Icon';
import ErrorBanner from '../shared/ErrorBanner';
import { useDragDrop } from '../../hooks/useDragDrop';
import { reorderNotes } from '../../lib/noteMutations';
import { filledLines, isBotManaged, rowName, type NoteRow, type NoteSectionSpec } from '../../lib/noteForms';
import NoteBotSource, { NOTE_BOT_SOURCE_STYLES } from './NoteBotSource';

const STYLES = `
.tp-note-row { position: relative; display: flex; align-items: center; background: var(--color-secondary); border-radius: var(--radius-grouped); }
.tp-note-row.is-dragging { z-index: 1; box-shadow: var(--shadow-lg); }
.tp-note-row > .tp-form-line { flex: 1; min-width: 0; }
.tp-note-row.is-sortable .tp-form-line-label { padding-right: 36px; }
.tp-note-title { display: block; font-weight: 600; }
.tp-note-row .tp-form-line-label small { overflow-wrap: anywhere; }
.tp-note-detail { white-space: pre-line; }
.tp-note-row small.tp-note-detail.is-clamped { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.tp-note-tag { display: inline-block; margin-top: 4px; padding: 1px 8px; border-radius: var(--radius-full); background: var(--color-accent-bg); color: var(--color-selected-fg); font-size: var(--font-size-caption); font-weight: 600; }
.tp-note-call, .tp-note-grip {
  flex: none; display: inline-grid; place-items: center; width: 44px; height: 44px;
  border: 0; border-radius: 50%; background: transparent; color: var(--color-muted);
}
.tp-note-call { margin-right: 4px; color: var(--color-destructive); }
.tp-note-call .svg-icon { width: 20px; height: 20px; }
.tp-note-grip { position: absolute; right: 36px; top: calc(50% - 22px); cursor: grab; touch-action: none; opacity: 0; }
.tp-note-call + .tp-note-grip { right: 48px; }
.tp-note-grip .svg-icon { width: 18px; height: 18px; }
.tp-note-grip:active { cursor: grabbing; }
.tp-note-row:hover .tp-note-grip, .tp-note-row:focus-within .tp-note-grip { opacity: 1; }
@media (hover: none) { .tp-note-grip { opacity: 1; } }
.tp-note-order-error { margin-bottom: 12px; }
.tp-note-add .svg-icon { width: 18px; height: 18px; }
${NOTE_BOT_SOURCE_STYLES}
`;

interface RowProps {
  spec: NoteSectionSpec;
  row: NoteRow;
  readOnly: boolean;
  sortable: boolean;
  onOpen: () => void;
}

function NoteListRow({ spec, row, readOnly, sortable, onOpen }: RowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.id, disabled: !sortable });
  const name = rowName(spec, row);
  const phone = spec.key === 'emergency' && typeof row.phone === 'string' ? row.phone.replace(/\s/g, '') : '';
  const detail = readOnly ? filledLines(spec, row).join('\n') : spec.rowDetail(row);
  const content = (
    <span className="tp-form-line-label">
      <span className="tp-note-title">{name}</span>
      {detail && <small className={`tp-note-detail${readOnly ? '' : ' is-clamped'}`}>{detail}</small>}
      {isBotManaged(row) && <span className="tp-note-tag">Bot 維護</span>}
      <NoteBotSource botName={row.botName} botWrittenAt={row.botWrittenAt} />
    </span>
  );
  return (
    <div
      ref={setNodeRef}
      className={`tp-note-row${sortable ? ' is-sortable' : ''}${isDragging ? ' is-dragging' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      data-testid={`note-row-${row.id}`}
    >
      {readOnly ? <div className="tp-form-line">{content}</div> : (
        <button type="button" className="tp-form-line" onClick={onOpen} data-testid={`note-open-${row.id}`}>
          {content}
          {!phone && <span className="tp-form-line-chevron" aria-hidden="true"><Icon name="chevron-right" /></span>}
        </button>
      )}
      {phone && (
        <a className="tp-note-call" href={`tel:${phone}`} aria-label={`撥打 ${name}`} title={`撥打 ${name}`}><Icon name="phone" /></a>
      )}
      {sortable && (
        <button ref={setActivatorNodeRef} type="button" className="tp-note-grip" {...attributes} {...listeners} aria-label={`拖移排序：${name}`}><Icon name="grip" /></button>
      )}
    </div>
  );
}

export default function NoteList({ tripId, spec, items, readOnly, onChange, onReordered, onOpen, onAdd }: {
  tripId: string;
  spec: NoteSectionSpec;
  items: NoteRow[];
  readOnly: boolean;
  onChange: (next: NoteRow[]) => void;
  /** 伺服器排序後每一列的 version 都會加 1，要重讀才能繼續編輯。 */
  onReordered: () => void;
  onOpen: (row: NoteRow) => void;
  onAdd: () => void;
}) {
  const { sensors } = useDragDrop({ sortable: true });
  const [failed, setFailed] = useState<{ order: number[]; reason: string } | null>(null);
  const saveOrder = async (next: NoteRow[]) => {
    const order = next.map((row) => row.id);
    setFailed(null);
    onChange(next);
    try {
      await reorderNotes(tripId, spec.key, order);
      onReordered();
    } catch (err) {
      onChange(items);
      setFailed({ order, reason: err instanceof Error ? err.message : '' });
    }
  };
  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((row) => row.id === active.id);
    const to = items.findIndex((row) => row.id === over.id);
    if (from < 0 || to < 0) return;
    await saveOrder(arrayMove(items, from, to));
  };
  const retry = ({ order }: { order: number[] }) => {
    const place = (row: NoteRow) => (order.includes(row.id) ? order.indexOf(row.id) : order.length);
    void saveOrder([...items].sort((a, b) => place(a) - place(b)));
  };
  return (
    <>
      <style>{STYLES}</style>
      {failed && <ErrorBanner className="tp-note-order-error" message={`順序沒有存到，已還原。${failed.reason}`} testId="note-order-error" action={{ label: '重試', onClick: () => retry(failed) }} />}
      <div className="tp-form-group-card" data-testid="note-list">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void handleDragEnd(e)}>
          <SortableContext items={items.map((row) => row.id)} strategy={verticalListSortingStrategy}>
            {items.map((row) => (
              <NoteListRow key={row.id} spec={spec} row={row} readOnly={readOnly} sortable={!readOnly && items.length > 1} onOpen={() => onOpen(row)} />
            ))}
          </SortableContext>
        </DndContext>
        {!readOnly && (
          <button type="button" className="tp-form-line is-action tp-note-add" onClick={onAdd} data-testid="note-add-row">
            <Icon name="plus" />
            <span className="tp-form-line-label">新增{spec.title}</span>
          </button>
        )}
      </div>
    </>
  );
}
