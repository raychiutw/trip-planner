import type { components } from '../api/schema';
import type { NoteFields, NoteSection } from './noteMutations';

type Schemas = components['schemas'];
export type NotesAggregate = Schemas['Notes_Aggregate'];

export interface NoteRow {
  id: number;
  version: number;
  sortOrder?: number;
  origin?: 'human' | 'ai';
  managedBy?: 'human' | 'ai';
  aiGenerated?: number;
  botName?: string | null;
  botWrittenAt?: string | null;
  [field: string]: unknown;
}

export interface NoteField {
  key: string;
  label: string;
  type: 'text' | 'tel' | 'email' | 'count' | 'area' | 'dateTime' | 'select';
  required?: boolean;
  placeholder?: string;
  options?: readonly { value: string; label: string }[];
}

export interface NoteSectionSpec {
  key: NoteSection;
  dataKey: keyof NotesAggregate;
  title: string;
  icon: string;
  tone: 'accent' | 'caramel' | 'cocoa' | 'urgent';
  defaults?: NoteFields;
  requiredAny?: readonly string[];
  groups: readonly { title?: string; fields: readonly NoteField[] }[];
  rowTitle: (row: NoteRow) => string;
  rowDetail: (row: NoteRow) => string;
}

const text = (row: NoteRow, key: string): string => {
  const value = row[key];
  return value == null ? '' : String(value).trim();
};
const join = (...parts: (string | false)[]) => parts.filter(Boolean).join(' · ');

export function splitDateTime(value: string): { date: string; time: string } {
  if (!value) return { date: '', time: '' };
  const [head = '', tail] = value.split(/[T ]/);
  if (tail !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(head)) return { date: head, time: tail.slice(0, 5) };
  if (/^\d{1,2}:\d{2}/.test(value)) return { date: '', time: value.slice(0, 5) };
  return { date: value, time: '' };
}

export function combineDateTime(date: string, time: string): string {
  return date && time ? `${date}T${time}` : date || time;
}

function shortDate(date: string): string {
  const [, m, d] = /^\d{4}-(\d{2})-(\d{2})$/.exec(date) ?? [];
  return m && d ? `${Number(m)}/${Number(d)}` : date;
}

export function shortDateTime(value: string): string {
  const { date, time } = splitDateTime(value);
  return [shortDate(date), time].filter(Boolean).join(' ');
}

function nights(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

function stayText(row: NoteRow): string {
  const from = splitDateTime(text(row, 'checkInAt')).date;
  const to = splitDateTime(text(row, 'checkOutAt')).date;
  if (!from || !to) return from ? `${shortDate(from)} 入住` : to ? `${shortDate(to)} 退房` : '';
  const count = nights(from, to);
  return join(`${shortDate(from)} – ${shortDate(to)}`, count > 0 && `${count} 晚`);
}

const RESERVATION_KINDS = [
  { value: 'restaurant', label: '餐廳' },
  { value: 'experience', label: '體驗' },
  { value: 'ticket', label: '票券' },
  { value: 'transport', label: '交通' },
  { value: 'other', label: '其他' },
] as const;

const CONTACT_KINDS = [
  { value: 'personal', label: '親友' },
  { value: 'embassy', label: '駐外館處' },
  { value: 'police', label: '警察' },
  { value: 'medical', label: '醫療' },
  { value: 'insurance', label: '保險' },
  { value: 'hotel', label: '飯店' },
  { value: 'other', label: '其他' },
] as const;

const kindLabel = (kinds: readonly { value: string; label: string }[], row: NoteRow) =>
  kinds.find((kind) => kind.value === row.kind)?.label ?? '';

const REMARK: NoteField = { key: 'note', label: '備註', type: 'area', placeholder: '想記下的事' };

export const NOTE_SECTIONS: readonly NoteSectionSpec[] = [
  {
    key: 'flights', dataKey: 'flights', title: '航班', icon: 'plane', tone: 'caramel', requiredAny: ['airline', 'flightNo'],
    groups: [
      { fields: [
        { key: 'airline', label: '航空公司', type: 'text', placeholder: '和編號至少填一個' },
        { key: 'flightNo', label: '航班編號', type: 'text', placeholder: '例如 NH1863' },
        { key: 'cabinClass', label: '艙等', type: 'text' },
      ] },
      { title: '出發', fields: [{ key: 'departAirport', label: '機場', type: 'text' }, { key: 'departAt', label: '起飛', type: 'dateTime' }] },
      { title: '抵達', fields: [{ key: 'arriveAirport', label: '機場', type: 'text' }, { key: 'arriveAt', label: '降落', type: 'dateTime' }] },
      { title: '備註', fields: [REMARK] },
    ],
    rowTitle: (row) => text(row, 'flightNo') || text(row, 'airline'),
    rowDetail: (row) => join(!!text(row, 'departAt') && `${shortDateTime(text(row, 'departAt'))} 出發`, text(row, 'cabinClass')),
  },
  {
    key: 'lodgings', dataKey: 'lodgings', title: '住宿', icon: 'hotel', tone: 'caramel',
    groups: [
      { fields: [
        { key: 'name', label: '名稱', type: 'text', required: true },
        { key: 'address', label: '地址', type: 'text' },
      ] },
      { title: '入住', fields: [{ key: 'checkInAt', label: '入住', type: 'dateTime' }] },
      { title: '退房', fields: [{ key: 'checkOutAt', label: '退房', type: 'dateTime' }] },
      { title: '聯絡', fields: [{ key: 'bookingNo', label: '訂房編號', type: 'text' }, { key: 'phone', label: '電話', type: 'tel' }] },
      { title: '備註', fields: [REMARK] },
    ],
    rowTitle: (row) => text(row, 'name'),
    rowDetail: stayText,
  },
  {
    key: 'reservations', dataKey: 'reservations', title: '預訂', icon: 'ticket', tone: 'cocoa',
    defaults: { kind: 'restaurant', partySize: 0 },
    groups: [
      { fields: [
        { key: 'kind', label: '類型', type: 'select', options: RESERVATION_KINDS },
        { key: 'title', label: '名稱', type: 'text', required: true },
      ] },
      { title: '時間', fields: [{ key: 'reservedAt', label: '預訂', type: 'dateTime' }] },
      { title: '細節', fields: [
        { key: 'partySize', label: '人數', type: 'count' },
        { key: 'reservationNo', label: '預約編號', type: 'text' },
        { key: 'phone', label: '電話', type: 'tel' },
      ] },
      { title: '備註', fields: [REMARK] },
    ],
    rowTitle: (row) => text(row, 'title'),
    rowDetail: (row) => join(
      shortDateTime(text(row, 'reservedAt')) || kindLabel(RESERVATION_KINDS, row),
      Number(row.partySize) > 0 && `${Number(row.partySize)} 人`,
      text(row, 'note'),
    ),
  },
  {
    key: 'pretrip', dataKey: 'pretripNotes', title: '行前須知', icon: 'file-text', tone: 'accent',
    groups: [
      { fields: [{ key: 'title', label: '標題', type: 'text', required: true }] },
      { title: '內容', fields: [{ key: 'content', label: '內容', type: 'area', placeholder: '寫下要準備的事' }] },
    ],
    rowTitle: (row) => text(row, 'title'),
    rowDetail: (row) => text(row, 'content'),
  },
  {
    key: 'emergency', dataKey: 'emergencyContacts', title: '緊急聯絡', icon: 'phone', tone: 'urgent',
    defaults: { kind: 'other' },
    groups: [
      { fields: [
        { key: 'kind', label: '類型', type: 'select', options: CONTACT_KINDS },
        { key: 'name', label: '名稱', type: 'text', required: true },
        { key: 'relationship', label: '關係', type: 'text' },
      ] },
      { title: '聯絡方式', fields: [{ key: 'phone', label: '電話', type: 'tel' }, { key: 'email', label: 'Email', type: 'email' }] },
    ],
    rowTitle: (row) => text(row, 'name'),
    rowDetail: (row) => join(kindLabel(CONTACT_KINDS, row), text(row, 'phone')),
  },
];

export const NOTE_SECTION_TITLES = Object.fromEntries(NOTE_SECTIONS.map(({ key, title }) => [key, title])) as Record<NoteSection, string>;

export const rowName = (spec: NoteSectionSpec, row: NoteRow): string => spec.rowTitle(row) || `未命名${spec.title}`;

const fieldsOf = (spec: NoteSectionSpec) => spec.groups.flatMap((group) => group.fields);

export function draftOf(spec: NoteSectionSpec, row: NoteRow | null): NoteFields {
  const source = row ?? spec.defaults ?? {};
  return Object.fromEntries(fieldsOf(spec).map(({ key, type }) => {
    const value = (source as Record<string, unknown>)[key];
    return [key, type === 'count' ? Number(value) || 0 : value == null ? '' : String(value)];
  }));
}

const toSnake = (field: string) => field.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
const toCamel = (field: string) => field.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const renamed = <T>(fields: Record<string, T>, rename: (field: string) => string): Record<string, T> =>
  Object.fromEntries(Object.entries(fields).map(([field, value]) => [rename(field), value]));

export const snakeNoteFields = <T>(fields: Record<string, T>): Record<string, T> => renamed(fields, toSnake);
export const camelNoteFields = <T>(fields: Record<string, T>): Record<string, T> => renamed(fields, toCamel);

export function noteBase(section: NoteSection, row: object): NoteFields {
  return snakeNoteFields(draftOf(NOTE_SECTIONS.find((s) => s.key === section)!, row as NoteRow));
}

export function noteFieldText(section: NoteSection, snakeField: string, value: unknown): { label: string; text: string } {
  const key = toCamel(snakeField);
  const groups = NOTE_SECTIONS.find((s) => s.key === section)?.groups ?? [];
  const group = groups.find((g) => g.fields.some((f) => f.key === key));
  const field = group?.fields.find((f) => f.key === key);
  if (!group || !field) return { label: snakeField, text: value == null ? '' : String(value) };
  const raw = value == null ? '' : String(value);
  const text = field.type === 'dateTime' ? raw.replace('T', ' ')
    : field.type === 'count' && raw === '0' ? ''
      : field.options?.find((o) => o.value === raw)?.label ?? raw;
  return { label: `${isAirport(key) ? group.title : ''}${field.label}`, text };
}

export function changedFields(before: NoteFields, after: NoteFields): NoteFields {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => value !== before[key]));
}

export function missingRequired(spec: NoteSectionSpec, draft: NoteFields): boolean {
  const blank = (key: string) => !String(draft[key]).trim();
  return fieldsOf(spec).some(({ key, required }) => required && blank(key))
    || (spec.requiredAny !== undefined && spec.requiredAny.every(blank));
}

const isAirport = (key: string) => key === 'departAirport' || key === 'arriveAirport';

export const isBotManaged = (row: NoteRow): boolean => row.managedBy === 'ai' || (!row.managedBy && row.aiGenerated === 1);

export function filledLines(spec: NoteSectionSpec, row: NoteRow): string[] {
  const title = spec.rowTitle(row);
  return spec.groups.flatMap((group) => group.fields.flatMap(({ key, label, type, options }) => {
    const value = text(row, key);
    if (!value || value === title || (type === 'count' && value === '0')) return [];
    const shown = type === 'dateTime' ? shortDateTime(value) : type === 'select' ? options?.find((o) => o.value === value)?.label ?? value : value;
    const name = isAirport(key) ? `${group.title}${label}` : label;
    return [`${name}：${shown}`];
  }));
}
