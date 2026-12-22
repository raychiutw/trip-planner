import type { ReactNode } from 'react';
import BrandHero, { type BrandHeroStat } from '../shared/BrandHero';
import { tripRangeSubtitle } from '../../lib/tripDateText';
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

export default function NextTripHero({
  title, countries, startDate, endDate, dayCount, memberCount, countdown,
}: NextTripHeroProps) {
  const places = tripCountryCodes(countries).map(countryName);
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
      subtitle={tripRangeSubtitle({ startDate, endDate, memberCount })}
      stats={stats}
      statsLabel="行程摘要"
    />
  );
}
