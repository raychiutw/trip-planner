export type TripCountdown =
  | { kind: 'upcoming'; days: number }
  | { kind: 'ongoing'; day: number }
  | { kind: 'ended' };

export interface TripDates {
  startDate?: string | null;
  endDate?: string | null;
  timeZone?: string | null;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function dayNumber(iso: string): number | null {
  const m = ISO_DATE.exec(iso);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
}

function dateInZone(now: Date, timeZone: string): string | null {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(now);
  } catch {
    return null;
  }
}

function todayIn(now: Date, timeZone: string | null | undefined): string {
  const zoned = timeZone ? dateInZone(now, timeZone) : null;
  if (zoned) return zoned;
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

export function tripCountdown(trip: TripDates, now: Date): TripCountdown | null {
  const start = trip.startDate ? dayNumber(trip.startDate) : null;
  if (start === null) return null;
  const end = (trip.endDate ? dayNumber(trip.endDate) : null) ?? start;
  const today = dayNumber(todayIn(now, trip.timeZone));
  if (today === null) return null;
  if (today < start) return { kind: 'upcoming', days: start - today };
  if (today > end) return { kind: 'ended' };
  return { kind: 'ongoing', day: today - start + 1 };
}

export function countdownText(c: TripCountdown): { label: string; value: string } {
  switch (c.kind) {
    case 'upcoming': return { label: '出發倒數', value: `${c.days} 天` };
    case 'ongoing': return { label: '行程中', value: `第 ${c.day} 天` };
    case 'ended': return { label: '行程', value: '已結束' };
  }
}
