/**
 * entryAction — types + helpers shared between TimelineRail (caller) and
 * EntryActionPage (route component, /trip/:id/stop/:eid/copy or /move).
 *
 * 2026-05-03 modal-to-fullpage migration: 取代 EntryActionPopover 內 export。
 * shortenDateLabel 為純字串轉換 (無 React)，DayOption 為純 type。
 */
import { parseClockToMinutes } from './drag-strategy';

export interface DayOption {
  dayNum: number;
  dayId: number;
  label: string;
  stopCount: number;
  /** Tailwind -500 hex used as the day's accent swatch. */
  swatchColor?: string;
}

/**
 * dayId → dayNum lookup（2026-07-06 車程重算：day-scoped recompute 的 scope
 * 解析，TimelineRail ×3 與 EntryActionPage ×2 共用）。找不到 → null（caller
 * fallback 全 trip recompute）。
 */
export function dayNumFromId(
  days: ReadonlyArray<Pick<DayOption, 'dayId' | 'dayNum'>> | null | undefined,
  dayId: number | null | undefined,
): number | null {
  if (dayId == null || days == null) return null;
  return days.find((d) => d.dayId === dayId)?.dayNum ?? null;
}

/**
 * Caller 餵 label 格式為「YYYY-MM-DD（週）」(TripPage.tsx dayOptions，
 * 經 mapDay.parseLocalDate 確保 zero-padded `\d{2}-\d{2}` 形態)。
 * 行動裝置 picker 內擠不下，shorten 為「M/D（週）」。Fallback 原 label 若 parse 失敗
 * （防呆，理論不會 hit — caller contract 已固定 zero-padded）。
 */
export function shortenDateLabel(label: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})(.*)$/.exec(label);
  if (!m) return label;
  const month = parseInt(m[1]!, 10);
  const dom = parseInt(m[2]!, 10);
  const rest = m[3] ?? '';
  return `${month}/${dom}${rest}`;
}

/** 依開始時間排進目標日的位置；沒有時間的排最後。 */
export function entrySlot(
  timeline: ReadonlyArray<{ id: number; startTime?: string | null }>,
  startTime: string | null | undefined,
): { before: number[]; after: number[] } {
  const start = parseClockToMinutes(startTime ?? '');
  const later = start == null ? -1 : timeline.findIndex((e) => (parseClockToMinutes(e.startTime ?? '') ?? -1) > start);
  const ids = timeline.map((e) => e.id);
  return later < 0 ? { before: ids, after: [] } : { before: ids.slice(0, later), after: ids.slice(later) };
}

export const ENTRY_ACTION_TIME_SLOTS = [
  { key: 'same', label: '同原時段' },
  { key: 'morning', label: '09:00–11:30 早上第一站', time: { start: '09:00', end: '11:30' } },
  { key: 'noon', label: '12:00–13:30 午餐', time: { start: '12:00', end: '13:30' } },
  { key: 'afternoon', label: '14:00–16:30 午後', time: { start: '14:00', end: '16:30' } },
  { key: 'evening', label: '18:00–20:00 晚餐', time: { start: '18:00', end: '20:00' } },
  { key: 'custom', label: '自訂時間' },
] as const;

export type EntryActionTimeSlot = (typeof ENTRY_ACTION_TIME_SLOTS)[number]['key'];
