import type { ReactNode } from 'react';
import BrandHero, { type BrandHeroStat } from '../shared/BrandHero';
import { parseLocalDate } from '../../lib/mapDay';
import { countryName, tripCountryCodes } from '../../lib/tripCountries';
import { countdownText, type TripCountdown } from '../../lib/tripCountdown';

export interface NextTripHeroProps {
  title: ReactNode;
  countries: string | null | undefined;
  startDate: string | null | undefined;
  endDate: string | null | undefined;
  dayCount: number | undefined;
  memberCount: number | undefined;
  countdown: TripCountdown;
}

const WEEKDAYS = '日一二三四五六';

function shortDate(iso: string | null | undefined): string | null {
  const d = parseLocalDate(iso);
  return d ? `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAYS[d.getDay()]}）` : null;
}

export default function NextTripHero({
  title, countries, startDate, endDate, dayCount, memberCount, countdown,
}: NextTripHeroProps) {
  const places = tripCountryCodes(countries).map(countryName);
  const start = shortDate(startDate);
  const end = shortDate(endDate);
  const range = start && end && start !== end ? `${start}– ${end}` : start;
  const members = memberCount ? `${memberCount} 位旅伴` : null;
  const subtitle = range && members ? `${range}· ${members}` : range ?? members;
  const stats: BrandHeroStat[] = [];
  if (dayCount) stats.push({ label: '天數', value: `${dayCount} 天` });
  if (memberCount) stats.push({ label: '旅伴', value: `${memberCount} 人` });
  stats.push({ ...countdownText(countdown), solid: true });
  return (
    <BrandHero
      testId="trips-list-next-hero"
      titleLevel={2}
      eyebrow={['下一趟', ...places].join(' · ')}
      eyebrowIcon="location-pin"
      title={title}
      subtitle={subtitle || undefined}
      stats={stats}
      statsLabel="行程摘要"
    />
  );
}
