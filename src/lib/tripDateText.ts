import { WEEKDAYS } from './formDate';
import { parseLocalDate } from './mapDay';


export function shortDateLabel(iso: string | null | undefined): string | null {
  const d = parseLocalDate(iso);
  return d ? `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAYS[d.getDay()]}）` : null;
}

export function tripDateRange(startDate: string | null | undefined, endDate: string | null | undefined): string | null {
  const start = shortDateLabel(startDate);
  const end = shortDateLabel(endDate);
  return start && end && start !== end ? `${start}– ${end}` : start;
}

export function tripRangeSubtitle({ startDate, endDate, memberCount }: {
  startDate: string | null | undefined;
  endDate: string | null | undefined;
  memberCount: number | undefined;
}): string | undefined {
  const range = tripDateRange(startDate, endDate);
  const members = memberCount ? `${memberCount} 位旅伴` : null;
  return (range && members ? `${range}· ${members}` : range ?? members) || undefined;
}
