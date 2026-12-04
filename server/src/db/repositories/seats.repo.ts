import { db } from '../connection';

export interface SeatRow {
  seat_no: string;
  is_booked: 0 | 1;
}

export function listSeats(tripId: number): SeatRow[] {
  return db
    .prepare('SELECT seat_no, is_booked FROM seats WHERE trip_id = ? ORDER BY CAST(seat_no AS INTEGER)')
    .all(tripId) as SeatRow[];
}

/** Creates seats "1".."count" for a new trip. */
export function createSeats(tripId: number, count: number): void {
  const insert = db.prepare('INSERT INTO seats (trip_id, seat_no) VALUES (?, ?)');
  for (let n = 1; n <= count; n++) insert.run(tripId, String(n));
}

/**
 * Claims ONE seat for a booking. The "AND is_booked = 0" makes this atomic: if two people
 * click the same seat, only the first UPDATE changes a row. Returns false if already taken
 * (or the seat does not exist). Must be called inside a transaction.
 */
export function claimSeat(tripId: number, seatNo: string, bookingId: number): boolean {
  return (
    db
      .prepare('UPDATE seats SET is_booked = 1, booking_id = ? WHERE trip_id = ? AND seat_no = ? AND is_booked = 0')
      .run(bookingId, tripId, seatNo).changes === 1
  );
}

export function seatExists(tripId: number, seatNo: string): boolean {
  return db.prepare('SELECT 1 FROM seats WHERE trip_id = ? AND seat_no = ?').get(tripId, seatNo) !== undefined;
}

/** Frees every seat held by a booking (on cancel or hold expiry). */
export function releaseSeatsOfBooking(bookingId: number): void {
  db.prepare('UPDATE seats SET is_booked = 0, booking_id = NULL WHERE booking_id = ?').run(bookingId);
}

export function findSeats(tripId: number, booked: boolean, limit: number): string[] {
  return (db.prepare('SELECT seat_no FROM seats WHERE trip_id = ? AND is_booked = ? ORDER BY id LIMIT ?').all(tripId, booked ? 1 : 0, limit) as { seat_no: string }[]).map((r) => r.seat_no);
}
