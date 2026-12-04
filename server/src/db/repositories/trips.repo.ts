import { db } from '../connection';
import type { Mode, TravelClass, TripStatus } from '../../domain';

/** A trip joined with its route and cities, plus live seat availability. */
export interface TripView {
  id: number;
  route_id: number;
  departure_at: string;
  arrival_at: string;
  class: TravelClass;
  fare_inr: number;
  total_seats: number;
  status: TripStatus;
  mode: Mode;
  operator_name: string;
  distance_km: number;
  from_city_id: number;
  to_city_id: number;
  from_city: string;
  to_city: string;
  seats_left: number;
}

export interface RouteView {
  id: number;
  mode: Mode;
  operator_name: string;
  distance_km: number;
  from_city_id: number;
  to_city_id: number;
  from_city: string;
  to_city: string;
}

const SELECT_TRIPS = `
  SELECT t.*, r.mode, r.operator_name, r.distance_km, r.from_city_id, r.to_city_id,
         fc.name AS from_city, tc.name AS to_city,
         (SELECT COUNT(*) FROM seats s WHERE s.trip_id = t.id AND s.is_booked = 0) AS seats_left
  FROM trips t
  JOIN routes r  ON r.id = t.route_id
  JOIN cities fc ON fc.id = r.from_city_id
  JOIN cities tc ON tc.id = r.to_city_id`;

export interface TripFilter {
  fromCityId: number;
  toCityId: number;
  startUtc: string; // inclusive
  endUtc: string; // exclusive
  mode?: Mode;
  travelClass?: TravelClass;
}

/** Trips on one route within a time window. Optional filters are skipped when undefined. */
export function findTrips(filter: TripFilter): TripView[] {
  return db
    .prepare(
      `${SELECT_TRIPS}
       WHERE r.from_city_id = @fromCityId AND r.to_city_id = @toCityId
         AND t.departure_at >= @startUtc AND t.departure_at < @endUtc
         AND (@mode IS NULL OR r.mode = @mode)
         AND (@travelClass IS NULL OR t.class = @travelClass)
       ORDER BY t.departure_at`,
    )
    .all({ ...filter, mode: filter.mode ?? null, travelClass: filter.travelClass ?? null }) as TripView[];
}

export function routeExistsBetween(fromCityId: number, toCityId: number): boolean {
  return (
    db.prepare('SELECT 1 FROM routes WHERE from_city_id = ? AND to_city_id = ? LIMIT 1').get(fromCityId, toCityId) !==
    undefined
  );
}

export function getTripView(id: number): TripView | undefined {
  return db.prepare(`${SELECT_TRIPS} WHERE t.id = ?`).get(id) as TripView | undefined;
}

export function listTripsForAdmin(startUtc: string, endUtc: string, routeId: number | null): TripView[] {
  return db
    .prepare(
      `${SELECT_TRIPS}
       WHERE t.departure_at >= ? AND t.departure_at < ? AND (? IS NULL OR t.route_id = ?)
       ORDER BY t.departure_at, fc.name`,
    )
    .all(startUtc, endUtc, routeId, routeId) as TripView[];
}

export function listRoutes(): RouteView[] {
  return db
    .prepare(
      `SELECT r.*, fc.name AS from_city, tc.name AS to_city
       FROM routes r JOIN cities fc ON fc.id = r.from_city_id JOIN cities tc ON tc.id = r.to_city_id
       ORDER BY fc.name, tc.name, r.mode`,
    )
    .all() as RouteView[];
}

export function getRoute(id: number): RouteView | undefined {
  return listRoutes().find((r) => r.id === id);
}

export interface NewTrip {
  route_id: number;
  departure_at: string;
  arrival_at: string;
  class: TravelClass;
  fare_inr: number;
  total_seats: number;
}

export function insertTrip(trip: NewTrip): number {
  const info = db
    .prepare(
      `INSERT INTO trips (route_id, departure_at, arrival_at, class, fare_inr, total_seats)
       VALUES (@route_id, @departure_at, @arrival_at, @class, @fare_inr, @total_seats)`,
    )
    .run(trip);
  return Number(info.lastInsertRowid);
}

export function updateTripFare(id: number, fareInr: number): void {
  db.prepare('UPDATE trips SET fare_inr = ? WHERE id = ?').run(fareInr, id);
}

export function updateTripStatus(id: number, status: TripStatus): void {
  db.prepare('UPDATE trips SET status = ? WHERE id = ?').run(status, id);
}

/** Evaluation helpers: a scheduled trip departing in the future (min hours ahead) or one that already left. */
export function findTripForEval(kind: 'future' | 'past', minFare = 0): TripView | undefined {
  const sql =
    kind === 'future'
      ? `SELECT id FROM trips WHERE status = 'scheduled' AND departure_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 hours') AND fare_inr >= ? ORDER BY departure_at, fare_inr DESC LIMIT 1`
      : `SELECT id FROM trips WHERE status = 'scheduled' AND departure_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AND fare_inr >= ? ORDER BY departure_at DESC LIMIT 1`;
  const row = db.prepare(sql).get(minFare) as { id: number } | undefined;
  return row ? getTripView(row.id) : undefined;
}
