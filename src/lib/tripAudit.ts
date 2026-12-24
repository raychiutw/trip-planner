import type { components } from '../api/schema';
import { formatDateWithWeekday } from './formDate';
import { parseUtcDate } from './parseUtcDate';
import { POI_TYPE_LABELS } from './poiCategory';

export type TripAuditEntry = components['schemas']['Trips_AuditEntry'];

/** 一次讀取的筆數，和 App 相同。 */
export const AUDIT_LIMIT = 50;

const ACTIONS: Record<string, string> = { insert: '新增', update: '更新', delete: '刪除', error: '錯誤' };

const TABLES: Record<string, string> = {
  trips: '行程',
  trip_days: '日期',
  trip_entries: '停留點',
  trip_entry_pois: '停留點的地點',
  trip_segments: '交通',
  trip_shares: '分享連結',
  trip_permissions: '成員',
  trip_invitations: '共編邀請',
  trip_requests: '修改請求',
  trip_expense_settings: '分帳設定',
  trip_expenses: '支出',
  trip_expense_members: '分帳成員',
  trip_expense_repayments: '還款',
  trip_flights: '航班',
  trip_lodgings: '住宿',
  trip_reservations: '預訂',
  trip_pretrip_notes: '行前須知',
  trip_emergency_contacts: '緊急聯絡',
  trip_docs: '文件',
  trip_doc_entries: '文件項目',
  pois: '地點',
  poi_relations: '地點關聯',
  poi_favorites: '收藏',
  app_settings: '系統設定',
  user: '帳號',
  email: '電子郵件',
};

const FIELDS: Record<string, string> = {
  id: '編號',
  trip_id: '行程編號',
  title: '標題',
  name: '名稱',
  label: '名稱',
  display_name: '顯示名稱',
  email: '信箱',
  start_time: '開始時間',
  end_time: '結束時間',
  time: '時間',
  note: '備註',
  notes: '備註',
  description: '說明',
  desc: '說明',
  location: '地點',
  address: '地址',
  phone: '電話',
  lat: '緯度',
  lng: '經度',
  country: '國家',
  countries: '國家',
  destinations: '目的地',
  sort_order: '排序',
  order_in_day: '排序',
  day_num: '第幾天',
  day_id: '日期編號',
  target_day_id: '目標日期編號',
  day: '日期',
  days: '日期',
  date: '日期',
  day_of_week: '星期',
  start_date: '開始日期',
  end_date: '結束日期',
  old_start_date: '原本的開始日期',
  new_start_date: '新的開始日期',
  new_end_date: '新的結束日期',
  delta_days: '移動天數',
  days_shifted: '移動的日期數',
  category: '類別',
  type: '類別',
  reservation: '訂位資訊',
  reservation_url: '訂位連結',
  price: '價格',
  hours: '營業時間',
  rating: '評分',
  published: '公開狀態',
  archived_at: '歸檔時間',
  role: '角色',
  status: '狀態',
  status_reason: '狀態原因',
  owner: '擁有者',
  owner_user_id: '擁有者編號',
  default_travel_mode: '預設交通方式',
  mode: '交通方式',
  submode: '交通工具',
  min: '分鐘',
  distance_m: '距離（公尺）',
  no_travel: '不需要交通',
  poi_id: '地點編號',
  master_poi_id: '主要地點編號',
  place_id: '地圖編號',
  entry_id: '停留點編號',
  copied_from_entry_id: '複製自停留點編號',
  alt_added: '新增備選地點編號',
  alt_removed: '移除備選地點編號',
  reordered: '備選順序',
  master_swap: '主要地點',
  entries: '停留點',
  entry_pois: '停留點的地點',
  segments: '交通',
  overwrite: '整天覆寫',
  visible_sections: '公開區塊',
  expires_at: '到期時間',
  anonymous: '匿名',
  fields: '修改的欄位',
  action: '動作',
  op: '動作',
  event: '事件',
  invited_email: '受邀信箱',
  recipient: '收件人',
  template: '信件',
  latency_ms: '花費時間（毫秒）',
  source: '來源',
  via: '來源',
  data_source: '來源',
  home_currency: '本國幣別',
  travel_currencies: '旅行幣別',
  settlement_currency: '結算幣別',
  rates: '匯率',
  days_processed: '處理的日期數',
  pairs_computed: '算出的路段數',
  pairs_skipped_transit: '略過的大眾運輸路段數',
  pairs_skipped_missing_coords: '沒有座標的路段數',
  segments_pruned: '清掉的舊路段數',
  source_breakdown: '各來源數量',
  mode_breakdown: '各交通方式數量',
  has_rating: '有評分',
  has_coords: '有座標',
  old: '原本',
  new: '改成',
  error: '錯誤',
  message: '訊息',
  reason: '原因',
  version: '版本',
  created_at: '建立時間',
  updated_at: '更新時間',
  key: '設定',
};

const FLAGS = new Set(['published', 'anonymous', 'overwrite', 'no_travel', 'has_rating', 'has_coords']);

const MODES = { driving: '開車', walking: '步行', transit: '大眾運輸' };
const STATUSES = { sent: '已寄出', failed: '失敗', 'config-missing': '未設定', 'trigger-failed': '啟動失敗', active: '正常', closed: '已歇業', missing: '找不到', pending: '待處理' };
const SOURCES = { ai: 'AI', google: 'Google 地圖', favorite: '收藏', custom: '自訂', search: '搜尋', manual: '手動', import: '匯入', direct_add: '直接加入' };
const OPS = { rotate: '重新產生', revoke: '撤銷', update: '編輯', shift: '移動日期', enrich: '更新地點資料', 'recompute-travel': '重算交通' };
const SECTIONS = { flights: '航班', lodgings: '住宿', reservations: '預訂', pretrip: '行前須知', emergency: '緊急聯絡' };
const VALUES: Record<string, Record<string, string>> = {
  role: { owner: '擁有者', member: '共編成員', viewer: '檢視成員' },
  mode: MODES,
  default_travel_mode: MODES,
  type: POI_TYPE_LABELS,
  category: POI_TYPE_LABELS,
  status: STATUSES,
  source: SOURCES,
  via: SOURCES,
  data_source: SOURCES,
  action: OPS,
  op: OPS,
  event: { accepted: '已接受', revoked: '已撤銷' },
  visible_sections: SECTIONS,
  template: { verification: '驗證信', 'forgot-password': '重設密碼信', 'reset-password-confirm': '密碼已重設通知', invitation: '共編邀請信', trigger: '背景工作' },
};

/** 「更新 · 停留點」；沒收錄的資料表寫「其他資料」。 */
export function auditTitle(entry: TripAuditEntry): string {
  return `${ACTIONS[entry.action] ?? '未知'} · ${TABLES[entry.tableName] ?? '其他資料'}`;
}

/** 「system」是系統；`pat:`、`mcp:` 是第三方工具的憑證代號。 */
export function auditActor(changedBy: string | null): string {
  if (!changedBy || changedBy === 'system') return '系統';
  return /^(pat|mcp):/.test(changedBy) ? '第三方工具' : changedBy;
}

const snakeCase = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const fieldLabel = (field: string) => FIELDS[field] ?? '其他欄位';

function parseFields(text: string | null): [string, unknown][] {
  if (!text) return [];
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).filter(([key]) => key !== '_encoding_warning') : [];
  } catch {
    return [];
  }
}

function plain(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '空白';
  if (typeof value === 'boolean' || (FLAGS.has(field) && (value === 0 || value === 1))) return value ? '是' : '否';
  if (field === 'expires_at' && typeof value === 'number') {
    const date = new Date(value);
    return `${formatDateWithWeekday(dayKey(date))} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '空白';
    if (value.some((item) => item !== null && typeof item === 'object')) return `${value.length} 項`;
    return value.map((item) => (field === 'fields' ? fieldLabel(snakeCase(String(item))) : plain(field, item))).join('、');
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value);
    return entries.length ? entries.map(([key, item]) => (field === 'rates' ? `${key} ${plain('', item)}` : `${VALUES.mode![key] ?? VALUES.source![key] ?? fieldLabel(snakeCase(key))} ${plain(snakeCase(key), item)}`)).join('、') : '空白';
  }
  return VALUES[field]?.[String(value)] ?? String(value);
}

function compact(field: string, value: unknown): string {
  const text = plain(field, value);
  return text.length > 48 ? `${text.slice(0, 48)}…` : text;
}

function change(field: string, value: unknown): string {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return compact(field, value);
  const pair = value as Record<string, unknown>;
  if ('from' in pair || 'to' in pair) return `${compact(field, pair.from)} → ${compact(field, pair.to)}`;
  if ('old' in pair || 'new' in pair) return `${compact(field, pair.old)} → ${compact(field, pair.new)}`;
  return compact(field, value);
}

const line = (format: typeof change) => ([key, value]: [string, unknown]) => {
  const field = snakeCase(key);
  return `${fieldLabel(field)}: ${format(field, value)}`;
};

/** 差異；沒有差異就寫快照，再沒有就寫失敗原因。 */
export function auditLines(entry: TripAuditEntry): string[] {
  const diff = parseFields(entry.diffJson);
  if (diff.length > 0) return diff.slice(0, 4).map(line(change));
  const snapshot = parseFields(entry.snapshot);
  if (snapshot.length > 0) return ['快照：', ...snapshot.slice(0, 3).map(line(compact))];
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
