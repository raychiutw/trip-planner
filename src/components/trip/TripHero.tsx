import BrandHero, { type BrandHeroStat } from '../shared/BrandHero';
import { parseLocalDate } from '../../lib/mapDay';
import { countryName } from '../../lib/tripCountries';
import { tripCountdown, countdownText } from '../../lib/tripCountdown';

export interface TripHeroProps {
  title: string;
  destinations: readonly string[];
  countries: string | null | undefined;
  startDate: string | null | undefined;
  endDate: string | null | undefined;
  memberCount: number | undefined;
  stopCount: number;
  spent: string | null;
  timeZone: string | undefined;
  now: Date;
}

const WEEKDAYS = '日一二三四五六';

function shortDate(iso: string | null | undefined): string | null {
  const d = parseLocalDate(iso);
  return d ? `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAYS[d.getDay()]}）` : null;
}

function countryCodes(value: string | null | undefined): string[] {
  if (!value) return [];
  const codes = value.replace(/[[\]"\s]/g, '').split(',').map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c));
  return [...new Set(codes)];
}

export default function TripHero({
  title, destinations, countries, startDate, endDate, memberCount, stopCount, spent, timeZone, now,
}: TripHeroProps) {
  const eyebrow = [...destinations.slice(0, 2), ...countryCodes(countries).map(countryName)].join(' · ');
  const start = shortDate(startDate);
  const end = shortDate(endDate);
  const range = start && end && start !== end ? `${start}– ${end}` : start;
  const members = memberCount ? `${memberCount} 位旅伴` : null;
  const subtitle = range && members ? `${range}· ${members}` : range ?? members;
  const countdown = tripCountdown({ startDate, endDate, timeZone }, now);
  const stats: BrandHeroStat[] = [
    { label: '停留點', value: String(stopCount) },
    { label: '已記帳', value: spent ?? '—' },
  ];
  if (countdown) stats.push({ ...countdownText(countdown), solid: true });
  return (
    <BrandHero
      testId="trip-hero"
      eyebrow={eyebrow || undefined}
      eyebrowIcon="location-pin"
      title={title}
      subtitle={subtitle || undefined}
      stats={stats}
      statsLabel="行程摘要"
    />
  );
}
