import type { ReactNode } from 'react';
import BrandHero, { type BrandHeroStat } from '../shared/BrandHero';
import { tripRangeSubtitle } from '../../lib/tripDateText';
import { countryName, tripCountryCodes } from '../../lib/tripCountries';
import { tripCountdown, countdownText } from '../../lib/tripCountdown';

export interface TripHeroProps {
  title: ReactNode;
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

export default function TripHero({
  title, destinations, countries, startDate, endDate, memberCount, stopCount, spent, timeZone, now,
}: TripHeroProps) {
  const eyebrow = [...destinations.slice(0, 2), ...tripCountryCodes(countries).map(countryName)].join(' · ');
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
      subtitle={tripRangeSubtitle({ startDate, endDate, memberCount })}
      stats={stats}
      statsLabel="行程摘要"
    />
  );
}
