import { db } from '../connection';
import { SQL_NOW } from '../schema';
import type { BookingStatus, Gender, Mode, TravelClass } from '../../domain';

export interface PassengerRow {
  name: string;
  age: number;
  gender: Gender;
  seat_no: string;
}

/** A booking joined with its traveller and trip details. */
export interface BookingView {
  id: number;
  user_id: number;
  user_name: string;
  trip_id: number;
  passenger_count: number;
  total_fare_inr: number;
  refund_inr: number;
  status: BookingStatus;
  idempotency_key: string | null;
  hold_expires_at: string | null;
  workflow_run_id: number | null;
  created_at: string;
  updated_at: string;
  departure_at: string;
  arrival_at: string;
  class: TravelClass;
  fare_inr: number;
  mode: Mode;
  operator_name: string;
  from_city: string;
  to_city: string;
  passengers: PassengerRow[];
}

const SELECT_BOOKINGS = `
  SELECT b.*, u.name AS user_name,
         t.departure_at, t.arrival_at, t.class, t.fare_inr,
         r.mode, r.operator_name, fc.name AS from_city, tc.name AS to_city
  FROM bookings b
  JOIN users u   ON u.id = b.user_id
  JOIN trips t   ON t.id = b.trip_id
  JOIN routes r  ON r.id = t.route_id
  JOIN cities fc ON fc.id = r.from_city_id
  JOIN cities tc ON tc.id = r.to_city_id`;

function withPassengers(rows: Omit<BookingView, 'passengers'>[]): BookingView[] {
  const stmt = db.prepare(
    'SELECT name, age, gender, seat_no FROM booking_passengers WHERE booking_id = ? ORDER BY CAST(seat_no AS INTEGER)',
  );
  return rows.map((row) => ({ ...row, passengers: stmt.all(row.id) as PassengerRow[] }));
}

export function getBooking(id: number): BookingView | undefined {
  const row = db.prepare(`${SELECT_BOOKINGS} WHERE b.id = ?`).get(id) as Omit<BookingView, 'passengers'> | undefined;
  return row ? withPassengers([row])[0] : undefined;
}

export function findBookingByIdempotencyKey(key: string): BookingView | undefined {
  const row = db.prepare('SELECT id FROM bookings WHERE idempotency_key = ?').get(key) as { id: number } | undefined;
  return row ? getBooking(row.id) : undefined;
}

export function listBookingsByUser(userId: number): BookingView[] {
  return withPassengers(
    db.prepare(`${SELECT_BOOKINGS} WHERE b.user_id = ? ORDER BY t.departure_at DESC`).all(userId) as Omit<BookingView, 'passengers'>[],
  );
}

export function listAllBookings(): BookingView[] {
  return withPassengers(
    db.prepare(`${SELECT_BOOKINGS} ORDER BY b.created_at DESC LIMIT 500`).all() as Omit<BookingView, 'passengers'>[],
  );
}

export interface NewBooking {
  user_id: number;
  trip_id: number;
  passenger_count: number;
  total_fare_inr: number;
  status: BookingStatus;
  idempotency_key: string;
  hold_expires_at: string | null;
  workflow_run_id: number | null;
}

export function insertBooking(booking: NewBooking): number {
  const info = db
    .prepare(
      `INSERT INTO bookings (user_id, trip_id, passenger_count, total_fare_inr, status, idempotency_key, hold_expires_at, workflow_run_id)
       VALUES (@user_id, @trip_id, @passenger_count, @total_fare_inr, @status, @idempotency_key, @hold_expires_at, @workflow_run_id)`,
    )
    .run(booking);
  return Number(info.lastInsertRowid);
}

export function insertPassengers(bookingId: number, passengers: PassengerRow[]): void {
  const stmt = db.prepare(
    'INSERT INTO booking_passengers (booking_id, name, age, gender, seat_no) VALUES (?, ?, ?, ?, ?)',
  );
  for (const p of passengers) stmt.run(bookingId, p.name, p.age, p.gender, p.seat_no);
}

export function setBookingStatus(id: number, status: BookingStatus, refundInr = 0): void {
  db.prepare(
    `UPDATE bookings SET status = ?, refund_inr = ?, hold_expires_at = NULL, updated_at = ${SQL_NOW} WHERE id = ?`,
  ).run(status, refundInr, id);
}

/**
 * Frees the idempotency key of a booking that is no longer active, so the traveller can
 * make the same request again (the column is UNIQUE).
 */
export function retireIdempotencyKey(id: number): void {
  db.prepare(`UPDATE bookings SET idempotency_key = idempotency_key || ':retired:' || id WHERE id = ?`).run(id);
}

export function listExpiredHoldIds(nowIso: string): number[] {
  return (
    db.prepare(`SELECT id FROM bookings WHERE status = 'held' AND hold_expires_at < ?`).all(nowIso) as { id: number }[]
  ).map((r) => r.id);
}

/** Held + confirmed + pending bookings a user has on one trip. */
export function countActiveBookingsOnTrip(userId: number, tripId: number): number {
  return (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM bookings
         WHERE user_id = ? AND trip_id = ? AND status IN ('held', 'confirmed', 'pending_review')`,
      )
      .get(userId, tripId) as { n: number }
  ).n;
}

export interface BookingStats {
  bookings_today: number;
  seats_sold_today: number;
  revenue_today_inr: number;
  pending_review: number;
  active_holds: number;
  ai_cost_today_inr: number;
}

/** "Today" = since midnight IST, passed in as a UTC ISO string. */
export function bookingStatsSince(sinceUtc: string): BookingStats {
  return db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM bookings WHERE status = 'confirmed' AND created_at >= @since) AS bookings_today,
         (SELECT COALESCE(SUM(passenger_count), 0) FROM bookings WHERE status = 'confirmed' AND created_at >= @since) AS seats_sold_today,
         (SELECT COALESCE(SUM(total_fare_inr), 0) FROM bookings WHERE status = 'confirmed' AND created_at >= @since) AS revenue_today_inr,
         (SELECT COUNT(*) FROM workflow_runs WHERE final_status = 'pending_review') AS pending_review,
         (SELECT COUNT(*) FROM bookings WHERE status = 'held') AS active_holds,
         (SELECT COALESCE(SUM(cost_inr), 0) FROM ai_usage WHERE created_at >= @since) AS ai_cost_today_inr`,
    )
    .get({ since: sinceUtc }) as BookingStats;
}
