/**
 * Booking use-cases: hold seats -> confirm (pay from wallet) -> cancel (refund).
 * Every write happens inside ONE transaction, and every rule rejection is audit-logged.
 */
import { createHash } from 'crypto';
import {
  adjustWallet,
  claimSeat,
  countActiveBookingsOnTrip,
  findBookingByIdempotencyKey,
  findUserById,
  getBooking,
  getTripView,
  inTransaction,
  insertBooking,
  insertPassengers,
  listBookingsByUser,
  listExpiredHoldIds,
  releaseSeatsOfBooking,
  retireIdempotencyKey,
  seatExists,
  setBookingStatus,
  writeAuditLog,
  type BookingView,
  type PassengerRow,
} from '../db';
import type { AuthUser } from '../domain';
import {
  BOOKING_RULES,
  checkActiveBookingLimit,
  checkCanAccessBooking,
  checkPassengerCount,
  checkSeatsAreDistinct,
  checkTripBookable,
  checkWalletCovers,
  computeFare,
  quoteRefund,
  type RefundQuote,
  type RuleViolation,
} from '../rules/bookingRules';
import { HttpError } from '../utils/http';
import { nowIso } from '../utils/time';
import { getRun } from '../db';
import { recordBookingSteps } from '../orchestrator/pipeline';

/** Logs the rejection to audit_log, then stops the request with a clear message. */
function enforce(actor: AuthUser, result: RuleViolation | null, context: Record<string, unknown>): void {
  if (!result) return;
  writeAuditLog({
    actorId: actor.id,
    action: 'booking.rejected',
    entity: 'booking',
    entityId: (context.bookingId as number) ?? null,
    details: { rule: result.code, reason: result.message, ...context },
  });
  throw new HttpError(result.httpStatus, result.message, { rule: result.code });
}

/**
 * Same user + same trip + same seats within the same 10-minute window -> same key.
 * A double-click or a resubmitted request finds the existing booking instead of making a new one.
 */
export function idempotencyKeyFor(userId: number, tripId: number, seatNos: string[], now = Date.now()): string {
  const window = Math.floor(now / (BOOKING_RULES.IDEMPOTENCY_WINDOW_MINUTES * 60_000));
  const seats = [...seatNos].sort((a, b) => Number(a) - Number(b)).join(',');
  return createHash('sha256').update(`${userId}|${tripId}|${seats}|${window}`).digest('hex');
}

/** Seat holds last 5 minutes. Expired holds are cancelled and their seats freed. */
export function releaseExpiredHolds(): number {
  const ids = listExpiredHoldIds(nowIso());
  for (const id of ids) {
    inTransaction(() => {
      releaseSeatsOfBooking(id);
      setBookingStatus(id, 'cancelled');
      retireIdempotencyKey(id);
      writeAuditLog({ actorId: null, action: 'booking.hold_expired', entity: 'booking', entityId: id });
    });
  }
  return ids.length;
}

export interface HoldRequest {
  trip_id: number;
  passengers: PassengerRow[]; // each passenger carries their chosen seat_no
  workflow_run_id?: number;
}

export function holdSeats(actor: AuthUser, req: HoldRequest): { booking: BookingView; reused: boolean } {
  releaseExpiredHolds();
  const seatNos = req.passengers.map((p) => p.seat_no);
  const ctx = { tripId: req.trip_id, seats: seatNos };

  const trip = getTripView(req.trip_id);
  if (!trip) throw new HttpError(404, `Trip #${req.trip_id} does not exist.`);

  // Idempotency first: a repeated submit returns the existing active booking.
  const key = idempotencyKeyFor(actor.id, trip.id, seatNos);
  const existing = findBookingByIdempotencyKey(key);
  if (existing && ['held', 'confirmed', 'pending_review'].includes(existing.status)) {
    writeAuditLog({ actorId: actor.id, action: 'booking.duplicate_ignored', entity: 'booking', entityId: existing.id, details: ctx });
    return { booking: existing, reused: true };
  }

  enforce(actor, checkTripBookable(trip), ctx);
  enforce(actor, checkPassengerCount(req.passengers.length), ctx);
  enforce(actor, checkSeatsAreDistinct(seatNos), ctx);
  enforce(actor, checkActiveBookingLimit(countActiveBookingsOnTrip(actor.id, trip.id)), ctx);
  const unknownSeat = seatNos.find((s) => !seatExists(trip.id, s));
  if (unknownSeat) enforce(actor, { code: 'NO_SUCH_SEAT', message: `Seat ${unknownSeat} does not exist on this trip.`, httpStatus: 422 }, ctx);

  const fare = computeFare(trip, req.passengers.length);
  // Only link runs that belong to this traveller.
  const run = req.workflow_run_id ? getRun(req.workflow_run_id) : undefined;
  const runId = run && run.user_id === actor.id ? run.id : null;
  const holdExpiresAt = new Date(Date.now() + BOOKING_RULES.HOLD_MINUTES * 60_000).toISOString();

  // Claim seats atomically. If ANY seat is taken, the whole transaction rolls back.
  let takenSeat = null as string | null; // "as" stops TS narrowing it to null (it is set inside the closure)
  let bookingId = 0;
  try {
    bookingId = inTransaction(() => {
      const id = insertBooking({
        user_id: actor.id, // from the session, never from the request
        trip_id: trip.id,
        passenger_count: req.passengers.length,
        total_fare_inr: fare.total_inr, // computed by the backend
        status: 'held', // set by the backend
        idempotency_key: key,
        hold_expires_at: holdExpiresAt,
        workflow_run_id: runId,
      });
      for (const seat of seatNos) {
        if (!claimSeat(trip.id, seat, id)) {
          takenSeat = seat;
          throw new Error('seat taken'); // triggers rollback
        }
      }
      insertPassengers(id, req.passengers);
      writeAuditLog({ actorId: actor.id, action: 'booking.held', entity: 'booking', entityId: id, details: { ...ctx, total_inr: fare.total_inr, hold_expires_at: holdExpiresAt } });
      return id;
    });
  } catch (err) {
    if (takenSeat) enforce(actor, { code: 'SEAT_TAKEN', message: `Seat ${takenSeat} is already booked. Please pick another seat.`, httpStatus: 409 }, ctx);
    throw err;
  }
  if (runId) recordBookingSteps(runId, actor.id, 'held', { bookingId, seats: seatNos, total: fare.total_inr, auditAction: 'booking.held' });
  return { booking: getBooking(bookingId)!, reused: false };
}

/** Pays from the wallet and confirms. Calling it twice is safe (returns the confirmed booking). */
export function confirmBooking(actor: AuthUser, bookingId: number): BookingView {
  releaseExpiredHolds();
  const booking = getBooking(bookingId);
  if (!booking) throw new HttpError(404, `Booking #${bookingId} was not found.`);
  const ctx = { bookingId };
  enforce(actor, booking.user_id === actor.id ? null : { code: 'NOT_YOUR_BOOKING', message: 'You can only confirm your own bookings.', httpStatus: 403 }, ctx);

  if (booking.status === 'confirmed') return booking; // double-click on "Confirm"
  if (booking.status !== 'held') {
    enforce(actor, { code: 'HOLD_EXPIRED', message: 'Your 5-minute seat hold has expired. Please select seats again.', httpStatus: 410 }, ctx);
  }
  const trip = getTripView(booking.trip_id)!;
  enforce(actor, checkTripBookable(trip), ctx);
  enforce(actor, checkWalletCovers(findUserById(actor.id)!.wallet_balance_inr, booking.total_fare_inr), ctx);

  inTransaction(() => {
    // adjustWallet re-checks the balance inside the transaction (no overspending on races).
    if (!adjustWallet(actor.id, -booking.total_fare_inr)) throw new HttpError(402, 'Wallet balance is not enough.');
    setBookingStatus(booking.id, 'confirmed');
    writeAuditLog({ actorId: actor.id, action: 'booking.confirmed', entity: 'booking', entityId: booking.id, details: { paid_inr: booking.total_fare_inr, workflow_run_id: booking.workflow_run_id } });
  });
  if (booking.workflow_run_id) {
    recordBookingSteps(booking.workflow_run_id, actor.id, 'confirmed', { bookingId: booking.id, seats: booking.passengers.map((p) => p.seat_no), total: booking.total_fare_inr, auditAction: 'booking.confirmed' });
  }
  return getBooking(booking.id)!;
}

export function cancelBooking(actor: AuthUser, bookingId: number): BookingView {
  releaseExpiredHolds();
  const booking = getBooking(bookingId);
  if (!booking) throw new HttpError(404, `Booking #${bookingId} was not found.`);
  const ctx = { bookingId };
  // Only the owner cancels (admins review, they do not cancel on a traveller's behalf).
  enforce(actor, booking.user_id === actor.id ? null : { code: 'NOT_YOUR_BOOKING', message: 'You can only cancel your own bookings.', httpStatus: 403 }, ctx);
  if (booking.status === 'cancelled') {
    enforce(actor, { code: 'ALREADY_CANCELLED', message: 'This booking is already cancelled.', httpStatus: 409 }, ctx);
  }
  const quote = quoteRefund(booking);
  enforce(actor, quote.allowed ? null : { code: 'CANCEL_NOT_ALLOWED', message: quote.reason, httpStatus: 422 }, ctx);

  inTransaction(() => {
    releaseSeatsOfBooking(booking.id);
    setBookingStatus(booking.id, 'cancelled', quote.refund_inr);
    retireIdempotencyKey(booking.id);
    if (quote.refund_inr > 0) adjustWallet(booking.user_id, quote.refund_inr);
    writeAuditLog({ actorId: actor.id, action: 'booking.cancelled', entity: 'booking', entityId: booking.id, details: { refund_inr: quote.refund_inr, refund_percent: quote.refund_percent } });
  });
  return getBooking(booking.id)!;
}

export type BookingWithQuote = BookingView & { refund_quote: RefundQuote };

export function getBookingFor(actor: AuthUser, bookingId: number): BookingWithQuote {
  releaseExpiredHolds();
  const booking = getBooking(bookingId);
  if (!booking) throw new HttpError(404, `Booking #${bookingId} was not found.`);
  enforce(actor, checkCanAccessBooking(actor, booking), { bookingId });
  return { ...booking, refund_quote: quoteRefund(booking) };
}

export function listMyBookings(actor: AuthUser): BookingWithQuote[] {
  releaseExpiredHolds();
  return listBookingsByUser(actor.id).map((b) => ({ ...b, refund_quote: quoteRefund(b) }));
}
