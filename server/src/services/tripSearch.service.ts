/**
 * ROUTE MATCHING — a pure database query, no AI.
 * Cities are matched by name or alias ("Bangalore" -> Bengaluru). If a city or route does not
 * exist we say so plainly; we never invent trips, fares or timings.
 */
import { findTrips, listCities, routeExistsBetween, type City, type TripView } from '../db';
import type { Mode, TimeBucket, TravelClass } from '../domain';
import { istDayRangeUtc, minutesBetween, timeBucketOf } from '../utils/time';

const normalize = (text: string) => text.trim().toLowerCase().replace(/[^a-z]/g, '');

export function resolveCity(text: string): City | undefined {
  const wanted = normalize(text);
  if (!wanted) return undefined;
  return listCities().find((c) => normalize(c.name) === wanted || c.aliases.some((a) => normalize(a) === wanted));
}

export interface TripSearchQuery {
  from: string;
  to: string;
  date: string; // YYYY-MM-DD (IST)
  passengers: number;
  mode?: Mode;
  travelClass?: TravelClass;
  time?: TimeBucket;
  maxFarePerSeat?: number | null;
}

export interface TripOption extends TripView {
  duration_min: number;
  time_bucket: TimeBucket;
  over_budget: boolean;
  best_match: boolean;
}

export type TripSearchResult =
  | { ok: true; from: City; to: City; options: TripOption[] }
  | { ok: false; reason: 'unknown_city' | 'no_route' | 'same_city'; message: string };

export function searchTrips(q: TripSearchQuery, limit = 10): TripSearchResult {
  const from = resolveCity(q.from);
  const to = resolveCity(q.to);
  const unknown = [!from && q.from, !to && q.to].filter(Boolean);
  if (!from || !to) {
    return { ok: false, reason: 'unknown_city', message: `No such route available — we don't serve ${unknown.join(' or ')}.` };
  }
  if (from.id === to.id) return { ok: false, reason: 'same_city', message: 'Departure and destination are the same city.' };
  if (!routeExistsBetween(from.id, to.id)) {
    return { ok: false, reason: 'no_route', message: `No such route available — we don't run ${from.name} → ${to.name}.` };
  }

  const [startUtc, endUtc] = istDayRangeUtc(q.date);
  const trips = findTrips({ fromCityId: from.id, toCityId: to.id, startUtc, endUtc, mode: q.mode, travelClass: q.travelClass });

  const options = trips
    .filter((t) => t.status === 'scheduled' && t.seats_left >= q.passengers && Date.parse(t.departure_at) > Date.now())
    .filter((t) => !q.time || timeBucketOf(t.departure_at) === q.time)
    .map<TripOption>((t) => ({
      ...t,
      duration_min: minutesBetween(t.departure_at, t.arrival_at),
      time_bucket: timeBucketOf(t.departure_at),
      over_budget: q.maxFarePerSeat != null && t.fare_inr > q.maxFarePerSeat,
      best_match: false,
    }))
    // Within budget first, then cheapest, then earliest.
    .sort((a, b) => Number(a.over_budget) - Number(b.over_budget) || a.fare_inr - b.fare_inr || a.departure_at.localeCompare(b.departure_at))
    .slice(0, limit);

  if (options[0] && !options[0].over_budget) options[0].best_match = true;
  return { ok: true, from, to, options };
}
