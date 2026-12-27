/** 時間軸的一列（#1262 自 TimelineRail 拆出）：render + ⋯ menu + 展開明細；資料變更走 entry 變更 module。 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTripId } from '../../contexts/TripIdContext';
import { useTripDays } from '../../contexts/TripDaysContext';
import { deleteEntry } from '../../lib/entryMutations';
import { noticeRecompute, STOP_DELETED_RECOMPUTE_FAILED } from '../../lib/recomputeNotice';
import { EVENT } from '../../lib/events';
import { poiCategoryLabel } from '../../lib/poiCategory';
import Icon from '../shared/Icon';
import ConfirmModal from '../shared/ConfirmModal';
import MarkdownText from '../shared/MarkdownText';
import { useCanEditEntries, useIsViewOnly } from '../../contexts/EntryEditAccessContext';
import { useNavigate } from 'react-router-dom';
import MapLinks from './MapLinks';
import type { StopPoiOptionData, TimelineEntryData } from './TimelineEvent';
import { parseEntryTime, formatDurationCompact, deriveTypeMeta } from '../../lib/timelineUtils';
import { dayNumFromId } from '../../lib/entryAction';
import { getTimelineEntryDisplayTitle } from '../../lib/stopDisplay';
import { condenseHours } from '../../lib/poiHours';
import { joinMenuGroups, RailRowMenu, type RailMenuAction, type RailMenuItem } from './RailRowMenu';
import { StopPoiChoiceCard } from './StopPoiChoiceCard';
import { EntryTimeChip } from './EntryTimeChip';
import { EntryNote, useEntryNoteEdit } from './EntryNote';

export interface RailRowProps {
  entry: TimelineEntryData;
  index: number;
  expanded: boolean;
  onToggle: () => void;
  isPast: boolean;
  isNow: boolean;
  isLast: boolean;
  dayId?: number | null;
  /** rev2 Section 02：排序模式（由 ⋯ menu「調整順序」開啟）— true 時所有 row 顯 grip。 */
  sortMode: boolean;
  /** ⋯ menu「調整順序」→ 進排序模式（整趟行程顯 grip，標題列「完成」退出）。 */
  onEnterSortMode: () => void;
  /** 當日所有停留點共用的連續序號。 */
  stopNumber: number;
  /** W13 拖拉 a11y：⋯ menu「上移一格/下移一格」的鍵盤/觸控替代排序（不靠拖曳，給 VoiceOver/TalkBack）。 */
  onMoveStep?: (entryId: number, dir: 'up' | 'down') => void;
}

export const RailRow = memo(function RailRow({ entry, index, expanded, onToggle, isPast, isNow, isLast, dayId, sortMode, onEnterSortMode, stopNumber, onMoveStep }: RailRowProps) {
  const tripId = useTripId();
  const allDays = useTripDays();
  const parsed = parseEntryTime(entry);
  const meta = deriveTypeMeta(entry);
  const entryDisplayTitle = getTimelineEntryDisplayTitle(entry);

  // QA 2026-04-26 PR-K：dnd-kit sortable wiring。entry.id null 時 disabled
  // (避免拖到還沒儲存的 row)。drag handle 用 grip icon button (only-source)
  // 避免跟 row click 衝突 toggle expand。
  const sortableId = entry.id ?? `idx-${index}`;
  // 2026-07-07 跨天拖拉：data 帶 dayId — TripPage 層 DndContext 據此分流
  // 同日（rail monitor reorder）vs 跨天（TripPage move）。
  // rev2 Section 02：拖曳只在排序模式（⋯「調整順序」）啟用 — resting 列不可拖（grip 亦 display:none）。
  const sortable = useSortable({ id: sortableId, disabled: entry.id == null || !sortMode, data: { dayId } });
  const sortableStyle: React.CSSProperties = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
    opacity: sortable.isDragging ? 0.6 : undefined,
    zIndex: sortable.isDragging ? 20 : undefined,
  };
  const entryIdNum = entry.id ?? null;

  // 備註存在正選地點（sortOrder=1）的 per-POI note；沒有正選或正選還沒存檔就不能編輯。
  const masterPoi = useMemo(() => entry.stopPois?.find((p) => p.sortOrder === 1), [entry.stopPois]);
  const masterPoiId = masterPoi?.poiId ?? null;
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const navigate = useNavigate();
  // Section 4.5 (terracotta-ui-parity-polish): 取代 window.confirm 為 ConfirmModal pattern
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const headRef = useRef<HTMLDivElement>(null);
  // #1695：沒有編輯權限（viewer / 匿名）不提供編輯與刪除；選單項與 Delete 鍵共用這一份判斷。
  const canEdit = useCanEditEntries();
  const viewOnly = useIsViewOnly();
  const canDelete = canEdit && entryIdNum != null;
  const [deleting, setDeleting] = useState(false);

  const canEditNote = canEdit && masterPoiId != null;
  const dayNum = dayNumFromId(allDays, dayId);
  const open = expanded && !sortMode;
  const note = entry.note?.trim() ?? '';
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const expand = () => {
    if (expandedRef.current) return;
    expandedRef.current = true;
    onToggle();
  };
  const noteEdit = useEntryNoteEdit({
    tripId: tripId ?? null, entryId: entryIdNum, dayNum, name: entry.displayTitle?.trim() || undefined,
    poiId: masterPoiId, canEdit, viewOnly, note, version: masterPoi?.version,
    onRestore: expand,
  });
  const { editing: editingNote, problem: noteProblem, close: closeNote, replaced: replacedNote } = noteEdit;
  // 收合或進入排序就是存檔；存不了時留在卡片上，讓使用者重試或放棄。
  useEffect(() => {
    if (!open && editingNote && !noteProblem) void closeNote();
  }, [open, editingNote, noteProblem, closeNote]);

  // QA 2026-04-26 BUG-012：mockup .iconbtn.sm.danger trash delete handler。
  // Section 4.5 (terracotta-ui-parity-polish): mockup 規定不用 window.confirm。
  // 改 ConfirmModal pattern — trash button 開 modal，modal 內 confirm 才 fire DELETE。
  // 成功後 dispatch event 觸發 refetch。
  const handleDeleteConfirm = useCallback(async () => {
    if (!tripId || entryIdNum == null) return;
    setDeleting(true);
    try {
      // #1260：刪除後新相鄰 pair 缺 segment 的 day-scoped recompute 由 module 保證。
      const r = await deleteEntry(tripId, entryIdNum, dayNumFromId(allDays, dayId));
      if (!r.ok) throw new Error('刪除失敗');
      noticeRecompute(r.recompute, STOP_DELETED_RECOMPUTE_FAILED);
      setShowDeleteConfirm(false);
    } catch (err) {
      // 顯示錯誤但保留 modal 開啟讓 user 重試
      setDeleteError(err instanceof Error ? err.message : '刪除失敗');
    } finally {
      setDeleting(false);
    }
  }, [tripId, entryIdNum, dayId, allDays]);

  // v2.10 Wave 1 → 2026-05-03 modal-to-fullpage: copy / move 改 navigate
  // 到 /trip/:id/stop/:eid/(copy|move) page，page 自己處理 fetch days +
  // 確認 + dispatch tp-entry-updated event。TimelineRail 只需 navigate。
  const goCopyOrMove = useCallback((action: 'copy' | 'move') => {
    if (!tripId || entryIdNum == null) return;
    navigate(`/trip/${encodeURIComponent(tripId)}/stop/${entryIdNum}/${action}`);
  }, [tripId, entryIdNum, navigate]);

  const stopPois: StopPoiOptionData[] = useMemo(() => {
    const items = entry.stopPois ?? [];
    return [...items]
      .filter((p) => !!p.name?.trim())
      .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
  }, [entry.stopPois]);

  const master = stopPois[0] ?? null;
  const alternates = stopPois.slice(1);
  const typeLabel = poiCategoryLabel(master?.category) ?? meta.label;
  const durationLabel = formatDurationCompact(parsed.duration);
  const rating = master?.rating ?? entry.googleRating;
  const facts = [master?.price, condenseHours(master?.hours)].filter(Boolean).join(' · ');

  // MapLinks 來源優先 master.location → fallback entry.locations[0]（舊資料相容）
  const mapLocation = master?.location ?? entry.locations?.[0] ?? null;
  const entryDesc = entry.description?.trim() ?? '';
  const masterDesc = master?.description?.trim() ?? '';

  // 整個卡片頭可點，鍵盤與螢幕閱讀器用名稱那顆按鈕；時間等子互動元素自行 stopPropagation。
  const canToggle = entry.id != null && !sortMode;
  const handleHeadActivate = () => {
    if (!canToggle) return;
    // v2.31.81 #5：row click → dispatch entryFocused 讓 TripMapRail pan 到該 pin。
    // v2.31.87 #5+#6：isExpanding = !expanded（點後 next state）→ flyTo zoom 15 / 11。
    if (entry.id != null) {
      window.dispatchEvent(new CustomEvent(EVENT.entryFocused, {
        detail: { entryId: entry.id, isExpanding: !expanded },
      }));
    }
    onToggle();
  };

  // ⋯ menu「編輯備註」：展開 row（若收合）+ 進 inline 編輯（sibling textarea 在 detail 內）。
  const openNoteEditor = () => {
    if (!canEditNote) return;
    if (!expanded) onToggle();
    noteEdit.begin();
  };

  // rev2 Section 02：停留卡動作收進 ⋯ menu，依 Apple 慣例分組（destructive 獨立末組）。
  // 沿用舊 toolbar testid（timeline-rail-edit/-delete/-copy-open/-move-open）→ 只換容器不換語意。
  const stopPath = tripId && entryIdNum != null ? `/trip/${encodeURIComponent(tripId)}/stop/${entryIdNum}` : null;
  const goStop = (page: string) => () => { if (stopPath) navigate(`${stopPath}/${page}`); };
  const canChangeDay = dayId != null && allDays.length > 1;
  const openMap: RailMenuAction = { kind: 'item', label: '在地圖開啟', icon: 'map', testid: `timeline-rail-menu-map-${entry.id}`, disabled: !mapLocation || !stopPath, onSelect: goStop('map') };
  const edit: RailMenuAction = { kind: 'item', label: '編輯停留點', icon: 'edit', testid: `timeline-rail-edit-${entry.id}`, onSelect: goStop('edit') };
  const moveDay: RailMenuAction = { kind: 'item', label: '移到其他天', testid: `timeline-rail-move-open-${entry.id}`, disabled: !canChangeDay, onSelect: () => goCopyOrMove('move') };
  const remove: RailMenuAction = { kind: 'item', label: '刪除停留點', icon: 'trash', danger: true, testid: `timeline-rail-delete-${entry.id}`, onSelect: () => setShowDeleteConfirm(true) };
  const menuItems: RailMenuItem[] = joinMenuGroups(canDelete ? [
    [openMap],
    [
      edit,
      { kind: 'item', label: '編輯備註', icon: 'file-text', testid: `timeline-rail-menu-note-${entry.id}`, disabled: !canEditNote, onSelect: openNoteEditor },
      { kind: 'item', label: '換景點', icon: 'swap-horizontal', testid: `timeline-rail-menu-change-${entry.id}`, onSelect: goStop('change-poi') },
    ],
    [
      { kind: 'item', label: '調整順序', testid: `timeline-rail-menu-sort-${entry.id}`, onSelect: onEnterSortMode },
      // W13：⋯ menu 上移/下移一格 —— 不靠拖曳的鍵盤/VoiceOver 替代排序路徑（首列不能上移、末列不能下移）。
      { kind: 'item', label: '上移一格', testid: `timeline-rail-move-up-${entry.id}`, disabled: index === 0, onSelect: () => onMoveStep?.(entryIdNum, 'up') },
      { kind: 'item', label: '下移一格', testid: `timeline-rail-move-down-${entry.id}`, disabled: isLast, onSelect: () => onMoveStep?.(entryIdNum, 'down') },
      moveDay,
      { kind: 'item', label: '複製到其他天', testid: `timeline-rail-copy-open-${entry.id}`, disabled: !canChangeDay, onSelect: () => goCopyOrMove('copy') },
    ],
    [remove],
  ] : [[openMap]]);
  const contextItems = joinMenuGroups(canDelete ? [[openMap], [edit, { ...moveDay, icon: 'folder' }], [remove]] : [[openMap]]);

  return (
    <>
      <div
        ref={sortable.setNodeRef}
        style={sortableStyle}
        className="tp-rail-item"
        data-now={isNow || undefined}
        data-past={isPast || undefined}
        data-tone={meta.tone}
        data-last={isLast || undefined}
        data-expanded={open || undefined}
        data-scroll-anchor={entry.id != null ? `entry-${entry.id}` : undefined}
      >
        <span className="tp-rail-dot" aria-hidden="true">{stopNumber}</span>
        <div className="tp-rail-card" data-testid={entry.id != null ? `timeline-rail-card-${entry.id}` : undefined}>
          <div
            ref={headRef}
            className="tp-rail-head"
            onClick={handleHeadActivate}
            data-testid={entry.id != null ? `timeline-rail-row-${entry.id}` : undefined}
          >
            <button
              type="button"
              className="tp-rail-toggle"
              onClick={(e) => { e.stopPropagation(); handleHeadActivate(); }}
              disabled={!canToggle}
              aria-expanded={canToggle ? open : undefined}
              aria-label={canToggle ? `${open ? '收合' : '展開'}停留點：${entryDisplayTitle}` : undefined}
              data-testid={entry.id != null ? `timeline-rail-toggle-${entry.id}` : undefined}
            >
              <span className="tp-rail-name">{entryDisplayTitle}</span>
            </button>
            <div className="tp-rail-head-actions">
              {!sortMode && entry.id != null && (
                <RailRowMenu
                  menuId={`rail-menu-${entry.id}`}
                  label={entryDisplayTitle}
                  items={menuItems}
                  contextItems={contextItems}
                  contextTargetRef={headRef}
                  onDeleteKey={canDelete ? () => setShowDeleteConfirm(true) : undefined}
                  testid={`timeline-rail-menu-${entry.id}`}
                />
              )}
              <button
                type="button"
                className="tp-rail-grip"
                {...sortable.listeners}
                {...sortable.attributes}
                onClick={(e) => e.stopPropagation()}
                aria-label={`拖拉排序：${entryDisplayTitle}`}
                data-testid={entry.id != null ? `timeline-rail-grip-${entry.id}` : undefined}
              >
                <Icon name="grip" />
              </button>
            </div>
            <div className="tp-rail-sub">
              <EntryTimeChip
                tripId={tripId ?? null}
                entryId={entryIdNum}
                dayNum={dayNum}
                name={entryDisplayTitle}
                start={parsed.start}
                end={parsed.end}
                version={entry.version}
                canEdit={canEdit}
                viewOnly={viewOnly}
                readOnly={!canEdit || entryIdNum == null || sortMode}
              />
              <span className="tp-rail-sub-type">{typeLabel}</span>
              {durationLabel && <span>{durationLabel}</span>}
              {typeof rating === 'number' && (
                <span className="tp-rail-sub-rating" aria-label={`評分 ${rating.toFixed(1)}`} role="img">
                  <span className="tp-rail-sub-star">★</span>
                  {rating.toFixed(1)}
                </span>
              )}
            </div>
          </div>

          {(open || editingNote || replacedNote) && entry.id != null && (
            <div className="tp-rail-detail" hidden={!open && !noteProblem && !replacedNote} data-testid={`timeline-rail-detail-${entry.id}`}>
              {open && (entryDesc || masterDesc || facts) && (
                <div className="tp-rail-detail-section" data-testid={`timeline-rail-description-${entry.id}`}>
                  {entryDesc && <MarkdownText text={entryDesc} as="div" className="tp-rail-detail-desc" />}
                  {masterDesc && masterDesc !== entryDesc && (
                    <MarkdownText text={masterDesc} as="div" className="tp-rail-detail-desc is-secondary" />
                  )}
                  {facts && <p className="tp-rail-detail-facts">{facts}</p>}
                </div>
              )}

              <EntryNote entryId={entry.id} canEdit={canEditNote} edit={noteEdit} />

              {open && mapLocation && <MapLinks location={mapLocation} inline />}

              {open && master?.reservation && (
                <div className="tp-rail-detail-section" data-testid={`timeline-rail-reservation-${entry.id}`}>
                  <h4 className="tp-rail-detail-label">訂位</h4>
                  <MarkdownText text={master.reservation} as="div" className="tp-rail-detail-desc" inline />
                </div>
              )}

              {open && alternates.length > 0 && (
                <div className="tp-rail-alternates">
                  <h4 className="tp-rail-detail-label">備選景點</h4>
                  <div
                    className="tp-rail-poi-list"
                    data-testid={`timeline-rail-alternates-${entry.id}`}
                  >
                    {alternates.map((poi, i) => (
                      <StopPoiChoiceCard
                        key={`${poi.poiId ?? poi.name}-${i}`}
                        poi={poi}
                        tripId={tripId ?? null}
                        entryId={entryIdNum}
                        dayNum={dayNum}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2026-07-07 stacking-context bug fix：原 inline modal（fixed inset:0
       * z:1000）在 desktop 2-col 下被祖先 transform/contain 困在左欄 stacking
       * context — backdrop 蓋不到右側 sticky 地圖、dialog 被地圖 panel 切掉。
       * 改用 shared ConfirmModal（createPortal 到 body + --z-modal 9000），
       * 與全站其他刪除 confirm（trip-notes / favorites / trips-list）同 pattern。 */}
      <ConfirmModal
        open={showDeleteConfirm}
        title={`刪除「${entryDisplayTitle}」？`}
        message="這個停留點會從行程中永久刪除，無法復原。"
        warning={deleteError ?? undefined}
        confirmLabel="刪除停留點"
        busy={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        // deleting 中不可關（Escape/backdrop 也擋）— DELETE 失敗的 error 要留在
        // modal 裡顯示（對齊原 inline 版 !deleting guard；codex review P1）
        onCancel={() => { if (!deleting) setShowDeleteConfirm(false); }}
      />
    </>
  );
});
