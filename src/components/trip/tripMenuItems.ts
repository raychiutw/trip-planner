import type { TripDownloadFormat } from '../print/downloadTrip';
import { joinMenuGroups, type RailMenuItem } from './RailRowMenu';

/** 行程選單的動作。沒有權限的不要傳，選單就不會出現那一項。 */
export interface TripMenuActions {
  onShare?: (tripId: string) => void;
  onCollab?: (tripId: string) => void;
  onHealthCheck?: (tripId: string) => void;
  onEdit?: (tripId: string) => void;
  onSort?: (tripId: string) => void;
  onNotes?: (tripId: string) => void;
  onPrint?: (tripId: string) => void;
  onDownload?: (tripId: string, format: TripDownloadFormat) => void;
  onHistory?: (tripId: string) => void;
  onArchive?: (tripId: string) => void;
  archived?: boolean;
  /** 只有行程卡提供刪除。 */
  onDelete?: (tripId: string) => void;
}

type Item = Extract<RailMenuItem, { kind: 'item' }>;
type Icon = NonNullable<Item['icon']>;

/** 行程詳情與行程卡共用的選單內容；`context` 是右鍵與長按用的精簡版。 */
export function tripMenuItems(tripId: string, a: TripMenuActions, testIdPrefix: string): { full: RailMenuItem[]; context: RailMenuItem[] } {
  const item = (label: string, icon: Icon, key: string, run?: (tripId: string) => void): (Item & { icon: Icon })[] =>
    run ? [{ kind: 'item', label, icon, testid: `${testIdPrefix}-${key}-${tripId}`, onSelect: () => run(tripId) }] : [];
  const download = (format: TripDownloadFormat) => a.onDownload && ((id: string) => a.onDownload!(id, format));

  const quickItems = [
    ...item('分享', 'share', 'share', a.onShare),
    ...item('共編', 'group', 'collab', a.onCollab),
    ...item('健檢', 'pulse', 'health', a.onHealthCheck),
  ];
  const quick: RailMenuItem[] = quickItems.length > 0 ? [{ kind: 'quick', items: quickItems }] : [];
  const edit = item('編輯行程', 'edit', 'edit', a.onEdit);
  const notes = item('行程筆記', 'file-text', 'notes', a.onNotes);
  const remove = item('刪除行程', 'trash', 'delete', a.onDelete).map((it) => ({ ...it, danger: true }));

  return {
    full: joinMenuGroups([
      quick,
      [...edit, ...item('調整順序', 'grip', 'sort', a.onSort), ...notes],
      [
        ...item('列印', 'printer', 'print', a.onPrint),
        ...item('下載 PDF', 'download', 'pdf', download('pdf')),
        ...item('匯出 JSON', 'code', 'json', download('json')),
        ...item('異動紀錄', 'clock', 'history', a.onHistory),
      ],
      item(a.archived ? '取消歸檔' : '歸檔', 'archive', 'archive', a.onArchive),
      remove,
    ]),
    context: joinMenuGroups([quick, [...edit, ...notes], remove]),
  };
}
