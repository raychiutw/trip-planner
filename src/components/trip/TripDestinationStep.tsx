import { useRef, useState } from 'react';
import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FormGroup } from '../form/FormRows';
import Icon from '../shared/Icon';
import { usePoiSearch } from '../../hooks/usePoiSearch';
import { TP_DRAG_ACCESSIBILITY } from '../../lib/drag-announcements';
import { loadRecentDestinations, rememberDestination } from '../../lib/recentDestinations';
import { handleSearchOptionKeys } from '../../lib/searchOptionKeys';
import type { PoiSearchResult } from '../../types/poi';

const POPULAR_DESTINATIONS = [
  { key: 'okinawa', label: '沖繩' },
  { key: 'tokyo', label: '東京' },
  { key: 'kyoto', label: '京都' },
  { key: 'seoul', label: '首爾' },
  { key: 'bangkok', label: '曼谷' },
  { key: 'taipei', label: '台北' },
] as const;

const STYLES = `
.tp-dest-selected { touch-action: manipulation; }
.tp-dest-selected.is-dragging { z-index: 1; background: var(--color-accent-bg); box-shadow: var(--shadow-md); }
.tp-dest-tool {
  display: grid; place-items: center; flex: none;
  width: 44px; height: 44px; margin: -4px 0;
  border: 0; border-radius: var(--radius-full);
  background: transparent; color: var(--color-muted); cursor: pointer;
}
.tp-dest-tool.is-grip { margin-left: -12px; margin-right: -8px; cursor: grab; touch-action: none; }
.tp-dest-tool.is-remove { margin-right: -10px; }
.tp-dest-tool:hover { color: var(--color-foreground); }
.tp-dest-tool:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-dest-tool .svg-icon { width: 18px; height: 18px; }
.tp-dest-search {
  display: flex; align-items: center; gap: 8px;
  min-height: 44px; margin-bottom: 22px; padding: 0 16px;
  border-radius: var(--radius-full);
  background: var(--color-tertiary); color: var(--color-muted);
}
.tp-dest-search .svg-icon { width: 18px; height: 18px; flex: none; }
.tp-dest-search:focus-within { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-dest-search input {
  flex: 1; min-width: 0; height: 44px;
  border: 0; background: transparent; color: var(--color-foreground);
  font: inherit; font-size: var(--font-size-body); outline: none;
}
.tp-dest-search input::placeholder { color: var(--color-muted); opacity: 1; }
.tp-dest-chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 22px; }
.tp-dest-status { margin: 0; padding: 16px; font-size: var(--font-size-body); color: var(--color-muted); }
.tp-dest-status .tp-btn { margin-left: 8px; }
.tp-dest-result[aria-selected="true"] .tp-form-check-mark { border-color: var(--color-accent-fill); background: var(--color-accent-fill); }
.tp-dest-result[aria-selected="true"] .tp-form-check-mark .svg-icon { visibility: visible; }
`;

export interface SelectedDestination {
  id: string;
  name: string;
  detail?: string;
}

interface TripDestinationStepProps {
  selected: readonly SelectedDestination[];
  onAdd: (poi: PoiSearchResult) => void;
  onRemove: (id: string) => void;
  onReorder: (from: number, to: number) => void;
}

function SelectedRow({ destination, onRemove }: { destination: SelectedDestination; onRemove: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: destination.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`tp-form-line tp-dest-selected${isDragging ? ' is-dragging' : ''}`}
      data-testid={`destination-selected-${destination.id}`}
    >
      <button type="button" className="tp-dest-tool is-grip" aria-label={`拖移目的地：${destination.name}`} data-no-swipe {...attributes} {...listeners}>
        <Icon name="arrows-vertical" />
      </button>
      <span className="tp-form-line-label">{destination.name}{destination.detail && <small>{destination.detail}</small>}</span>
      <button type="button" className="tp-dest-tool is-remove" aria-label={`移除目的地：${destination.name}`} onClick={() => onRemove(destination.id)}>
        <Icon name="x-mark" />
      </button>
    </div>
  );
}

/** 選目的地的那一步：已選（可排序）、搜尋、最近搜尋與常用地區。新增與編輯行程共用。 */
export default function TripDestinationStep({ selected, onAdd, onRemove, onReorder }: TripDestinationStepProps) {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState(loadRecentDestinations);
  const inputRef = useRef<HTMLInputElement>(null);
  const { state: search, retry } = usePoiSearch({ query, limit: 10 });
  const searching = search.status !== 'idle';
  const isSelected = (id: string) => selected.some((d) => d.id === id);

  const pick = (poi: PoiSearchResult) => {
    if (isSelected(poi.place_id)) {
      onRemove(poi.place_id);
      return;
    }
    onAdd(poi);
    rememberDestination(poi.name);
    setRecent(loadRecentDestinations());
    setQuery('');
    inputRef.current?.focus();
  };
  const handleDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = selected.findIndex((d) => d.id === e.active.id);
    const to = selected.findIndex((d) => d.id === e.over!.id);
    if (from >= 0 && to >= 0) onReorder(from, to);
  };
  const clear = () => setQuery('');

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !query) return;
        if (e.key === 'Escape') e.preventDefault();
        handleSearchOptionKeys(e, clear);
      }}
    >
      <style>{STYLES}</style>
      {selected.length > 0 && (
        <FormGroup title="已選" note={selected.length > 1 ? '拖移可以調整順序，地圖會照這個順序連線。' : undefined} testId="destination-selected">
          <DndContext collisionDetection={closestCenter} accessibility={TP_DRAG_ACCESSIBILITY} onDragEnd={handleDragEnd}>
            <SortableContext items={selected.map((d) => d.id)} strategy={verticalListSortingStrategy}>
              {selected.map((d) => <SelectedRow key={d.id} destination={d} onRemove={onRemove} />)}
            </SortableContext>
          </DndContext>
        </FormGroup>
      )}
      <div className="tp-dest-search">
        <Icon name="search" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="搜尋目的地"
          aria-autocomplete="list"
          aria-expanded={searching}
          aria-controls={searching ? 'destination-results' : undefined}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜尋城市或景點"
          autoComplete="off"
          data-testid="destination-search-input"
        />
      </div>
      {searching ? (
        <FormGroup title="搜尋結果">
          <div id="destination-results" role={search.status === 'success' && search.results.length > 0 ? 'listbox' : undefined} aria-multiselectable={search.status === 'success' && search.results.length > 0 ? true : undefined} aria-label="搜尋結果" data-testid="destination-results">
            {search.status === 'loading' && <p className="tp-dest-status" role="status">搜尋中⋯</p>}
            {search.status === 'error' && (
              <p className="tp-dest-status" role="alert">
                {search.error?.message ?? (search.error?.kind === 'http-error' ? '搜尋失敗，請稍後再試' : '網路連線失敗')}
                <button type="button" className="tp-btn tp-btn-inline" onClick={retry}>重試搜尋</button>
              </p>
            )}
            {search.status === 'success' && search.results.length === 0 && <p className="tp-dest-status">找不到符合的地點</p>}
            {search.status === 'success' && search.results.map((poi) => (
              <button
                key={poi.place_id}
                type="button"
                role="option"
                aria-selected={isSelected(poi.place_id)}
                className="tp-form-line tp-dest-result"
                onClick={() => pick(poi)}
                data-testid={`destination-result-${poi.place_id}`}
              >
                <span className="tp-form-check-mark" aria-hidden="true"><Icon name="check" /></span>
                <span className="tp-form-line-label">{poi.name}<small>{poi.address}</small></span>
              </button>
            ))}
          </div>
        </FormGroup>
      ) : (
        <>
          {recent.length > 0 && (
            <>
              <h3 className="tp-form-group-title">最近搜尋</h3>
              <div className="tp-dest-chips" data-testid="destination-recent">
                {recent.map((name) => <button key={name} type="button" className="tp-btn tp-btn-inline" onClick={() => setQuery(name)}>{name}</button>)}
              </div>
            </>
          )}
          <h3 className="tp-form-group-title">常用地區</h3>
          <div className="tp-dest-chips" data-testid="destination-popular">
            {POPULAR_DESTINATIONS.map((d) => <button key={d.key} type="button" className="tp-btn tp-btn-inline" onClick={() => setQuery(d.label)}>{d.label}</button>)}
          </div>
        </>
      )}
    </div>
  );
}
