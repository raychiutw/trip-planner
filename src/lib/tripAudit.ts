import type { components } from '../api/schema';
import { formatDateWithWeekday } from './formDate';
import { parseUtcDate } from './parseUtcDate';

export type TripAuditEntry = components['schemas']['Trips_AuditEntry'];

/** 一次讀取的筆數，和 App 相同。 */
export const AUDIT_LIMIT = 50;

const ACTIONS: Record<string, string> = { insert: '新增', update: '更新', delete: '刪除', error: '錯誤' };

const TABLES: Record<string, string> = {
  trips: '行程',
  trip_days: '日期',
  trip_entries: '停留點',
  pois: 'POI',
  poi_relations: 'POI 關聯',
  trip_docs: '文件',
  trip_doc_entries: '文件項目',
  trip_permissions: '權限',
};

const FIELDS: Record<string, string> = {
  title: '標題',
  name: '名稱',
  start_time: '開始時間',
  end_time: '結束時間',
  time: '時間',
  note: '備註',
  notes: '備註',
  description: '說明',
  desc: '說明',
  location: '地點',
  sort_order: '排序',
  day_num: '第幾天',
  date: '日期',
  start_date: '開始日期',
  end_date: '結束日期',
  category: '類別',
  type: '類別',
  reservation: '訂位資訊',
  reservation_url: '訂位連結',
  price: '價格',
  hours: '營業時間',
  rating: '評分',
  published: '公開狀態',
  role: '角色',
  status: '狀態',
};

/** 「更新 · 停留點」；沒收錄的資料表維持原名。 */
export function auditTitle(entry: TripAuditEntry): string {
  return `${ACTIONS[entry.action] ?? '未知'} · ${TABLES[entry.tableName] ?? entry.tableName}`;
}

function fieldLabel(key: string): string {
  const name = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  return FIELDS[name] ?? name.replace(/_/g, ' ');
}

function parseFields(text: string | null): [string, unknown][] {
  if (!text) return [];
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : [];
  } catch {
    return [];
  }
}

function compact(value: unknown): string {
  const text = value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? null);
  return text.length > 48 ? `${text.slice(0, 48)}…` : text;
}

function change(value: unknown): string {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return compact(value);
  const { old: before, new: after } = value as { old?: unknown; new?: unknown };
  return `${compact(before)} → ${compact(after)}`;
}

/** 差異；沒有差異就寫快照，再沒有就寫失敗原因。 */
export function auditLines(entry: TripAuditEntry): string[] {
  const diff = parseFields(entry.diffJson);
  if (diff.length > 0) return diff.slice(0, 4).map(([key, value]) => `${fieldLabel(key)}: ${change(value)}`);
  const snapshot = parseFields(entry.snapshot);
  if (snapshot.length > 0) return ['快照：', ...snapshot.slice(0, 3).map(([key, value]) => `${fieldLabel(key)}: ${compact(value)}`)];
  return entry.companionFailureReason ? [`原因：${entry.companionFailureReason}`] : [];
}

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function dayTitle(key: string): string {
  const now = new Date();
  if (key === dayKey(now)) return '今天';
  if (key === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return '昨天';
  return formatDateWithWeekday(key);
}

export interface AuditDay {
  title: string;
  rows: { entry: TripAuditEntry; time: string }[];
}

/** 依當地日期分組，順序照 api（最新在前）。 */
export function groupAuditByDay(entries: TripAuditEntry[]): AuditDay[] {
  const days: AuditDay[] = [];
  for (const entry of entries) {
    const date = parseUtcDate(entry.createdAt);
    const title = date ? dayTitle(dayKey(date)) : entry.createdAt;
    const time = date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : '';
    const last = days[days.length - 1];
    if (last?.title === title) last.rows.push({ entry, time });
    else days.push({ title, rows: [{ entry, time }] });
  }
  return days;
}
