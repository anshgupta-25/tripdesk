/** Operator (admin) use-cases: add trips, change fares, cancel trips, dashboard numbers. */
import {
  bookingStatsSince,
  createSeats,
  db,
  getRoute,
  getTripView,
  inTransaction,
  insertTrip,
  updateTripFare,
  updateTripStatus,
  writeAuditLog,
  type TripView,
} from '../db';
import { modeOfClass, SEATS_PER_CLASS, type AuthUser, type TravelClass, type TripStatus } from '../domain';
import { HttpError } from '../utils/http';
import { istToUtcIso, todayIst } from '../utils/time';

const SPEED_KMPH = { bus: 48, train: 62 } as const;

export function createTrip(
  actor: AuthUser,
  input: { route_id: number; date: string; time: string; class: TravelClass; fare_inr: number },
): TripView {
  const route = getRoute(input.route_id);
  if (!route) throw new HttpError(404, `Route #${input.route_id} does not exist.`);
  if (modeOfClass(input.class) !== route.mode) {
    throw new HttpError(422, `Class "${input.class}" is not available on a ${route.mode} route.`);
  }
  const departure = istToUtcIso(input.date, input.time);
  if (Date.parse(departure) <= Date.now()) throw new HttpError(422, 'Departure must be in the future.');

  const durationMin = Math.round(((route.distance_km / SPEED_KMPH[route.mode]) * 60) / 15) * 15;
  const arrival = new Date(Date.parse(departure) + durationMin * 60_000).toISOString();

  const tripId = inTransaction(() => {
    const id = insertTrip({ route_id: route.id, departure_at: departure, arrival_at: arrival, class: input.class, fare_inr: input.fare_inr, total_seats: SEATS_PER_CLASS[input.class] });
    createSeats(id, SEATS_PER_CLASS[input.class]);
    writeAuditLog({ actorId: actor.id, action: 'trip.created', entity: 'trip', entityId: id, details: { ...input } });
    return id;
  });
  return getTripView(tripId)!;
}

export function updateTrip(actor: AuthUser, tripId: number, input: { fare_inr?: number; status?: TripStatus }): TripView {
  const trip = getTripView(tripId);
  if (!trip) throw new HttpError(404, `Trip #${tripId} does not exist.`);

  if (input.status === 'cancelled' && trip.status !== 'cancelled') {
    // Keep it simple and safe: a trip with live bookings cannot be cancelled from here.
    const live = (db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE trip_id = ? AND status IN ('held','confirmed','pending_review')`).get(tripId) as { n: number }).n;
    if (live > 0) throw new HttpError(409, `Trip has ${live} active booking(s) — it cannot be cancelled.`);
  }

  inTransaction(() => {
    if (input.fare_inr !== undefined && input.fare_inr !== trip.fare_inr) updateTripFare(tripId, input.fare_inr);
    if (input.status && input.status !== trip.status) updateTripStatus(tripId, input.status);
    writeAuditLog({ actorId: actor.id, action: 'trip.updated', entity: 'trip', entityId: tripId, details: { before: { fare_inr: trip.fare_inr, status: trip.status }, after: input } });
  });
  return getTripView(tripId)!;
}

export function dashboardStats() {
  return bookingStatsSince(istToUtcIso(todayIst(), '00:00'));
}
