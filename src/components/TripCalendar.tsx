import { useMemo } from 'react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';

import { TRIP_CALENDAR_STYLES } from './TripCalendar.styles';

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];
const MONTH_LABELS = [
  '1 月', '2 月', '3 月', '4 月', '5 月', '6 月',
  '7 月', '8 月', '9 月', '10 月', '11 月', '12 月',
];

const monthLabel = (date: Date) => `${date.getFullYear()} 年 ${MONTH_LABELS[date.getMonth()] ?? ''}`;

function parseISO(s: string): Date | undefined {
  if (!s) return undefined;
  const parts = s.split('-');
  if (parts.length !== 3) return undefined;
  const y = Number.parseInt(parts[0]!, 10);
  const m = Number.parseInt(parts[1]!, 10);
  const d = Number.parseInt(parts[2]!, 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return undefined;
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return undefined;
  return dt;
}

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export interface TripCalendarProps {
  value: string;
  onSelect: (value: string) => void;
  min?: string;
  max?: string;
  month?: string;
}

export default function TripCalendar({ value, onSelect, min, max, month }: TripCalendarProps) {
  const selected = useMemo(() => parseISO(value), [value]);
  const fromDate = useMemo(() => parseISO(min ?? ''), [min]);
  const toDate = useMemo(() => parseISO(max ?? ''), [max]);
  return (
    <div className="tp-calendar">
      <style>{TRIP_CALENDAR_STYLES}</style>
      <DayPicker
        mode="single"
        selected={selected}
        defaultMonth={selected ?? parseISO(month ?? '') ?? fromDate ?? new Date()}
        onSelect={(day) => { if (day) onSelect(toISO(day)); }}
        startMonth={fromDate}
        endMonth={toDate}
        disabled={[
          ...(fromDate ? [{ before: fromDate }] : []),
          ...(toDate ? [{ after: toDate }] : []),
        ]}
        showOutsideDays
        weekStartsOn={0}
        formatters={{
          formatWeekdayName: (date: Date) => WEEKDAY_LABELS[date.getDay()] ?? '',
          formatCaption: monthLabel,
        }}
        labels={{
          labelNext: () => '下個月',
          labelPrevious: () => '上個月',
          labelGrid: monthLabel,
          labelWeekday: (date: Date) => `星期${WEEKDAY_LABELS[date.getDay()]}`,
          labelDayButton: (date: Date, { today, selected: picked }) =>
            `${monthLabel(date)} ${date.getDate()} 日 星期${WEEKDAY_LABELS[date.getDay()]}${today ? '，今天' : ''}${picked ? '，已選取' : ''}`,
        }}
      />
    </div>
  );
}
