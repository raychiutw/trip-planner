import { tripCountdown, type TripCountdown } from './tripCountdown';
import { resolveTripTimeZone } from './tripTimeZone';

export interface CountdownTrip {
  tripId: string;
  startDate?: string | null;
  endDate?: string | null;
  countries?: string | null;
  archivedAt?: string | null;
}

export function tripStatus<T extends CountdownTrip>(trip: T, now: Date): TripCountdown | null {
  return tripCountdown(
    { startDate: trip.startDate, endDate: trip.endDate, timeZone: resolveTripTimeZone(trip.tripId, trip.countries) },
    now,
  );
}

export function pickNextTrip<T extends CountdownTrip>(trips: readonly T[], now: Date): { trip: T; countdown: TripCountdown } | null {
  let best: { trip: T; countdown: TripCountdown; rank: number } | null = null;
  for (const trip of trips) {
    if (trip.archivedAt != null) continue;
    const countdown = tripStatus(trip, now);
    if (!countdown || countdown.kind === 'ended') continue;
    const rank = countdown.kind === 'ongoing' ? -countdown.day : countdown.days;
    if (!best || rank < best.rank) best = { trip, countdown, rank };
  }
  return best && { trip: best.trip, countdown: best.countdown };
}
