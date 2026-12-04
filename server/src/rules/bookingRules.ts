/**
 * DETERMINISTIC business rules — plain code, NO AI.
 * Even if a language model is tricked (prompt injection) or hallucinates, these checks run
 * on the server against the database and have the final say.
 *
 * Each check returns null (OK) or a RuleViolation with a clear, user-facing reason.
 * The booking service turns a violation into an audit-log entry + an HTTP error.
 */
import type { AuthUser } from '../domain';
import type { BookingView, TripView } from '../db';
import { daysBetween, istDateOf, todayIst } from '../utils/time';

export const BOOKING_RULES = {
  MAX_PASSENGERS: 6,
  HOLD_MINUTES: 5,
  MAX_DAYS_AHEAD: 60,
  MIN_MINUTES_BEFORE_DEPARTURE: 60,
  MAX_ACTIVE_BOOKINGS_PER_TRIP: 3,
  IDEMPOTENCY_WINDOW_MINUTES: 10,
  CANCEL_CUTOFF_HOURS: 2, // no cancellation within 2h of departure
  EARLY_CANCEL_HOURS: 24, // > 24h before departure -> 90% refund, otherwise 50%
  EARLY_REFUND_SHARE: 0.9,
  LATE_REFUND_SHARE: 0.5,
} as const;

export interface RuleViolation {
  code: string; // machine-readable, e.g. "PASSENGER_LIMIT"
  message: string; // shown to the user
  httpStatus: number;
}

const violation = (code: string, message: string, httpStatus = 422): RuleViolation => ({ code, message, httpStatus });

/** Trip must be scheduled, in the future (≥ 1h away) and at most 60 days ahead. */
export function checkTripBookable(trip: TripView, now = Date.now()): RuleViolation | null {
  if (trip.status !== 'scheduled') return violation('TRIP_CANCELLED', 'This trip has been cancelled by the operator.');
  const minutesToDeparture = (Date.parse(trip.departure_at) - now) / 60000;
  if (minutesToDeparture < 0) return violation('TRIP_DEPARTED', 'This trip has already departed — please pick a future date.');
  if (minutesToDeparture < BOOKING_RULES.MIN_MINUTES_BEFORE_DEPARTURE) {
    return violation('TOO_CLOSE_TO_DEPARTURE', 'Bookings close 1 hour before departure.');
  }
  if (daysBetween(todayIst(), istDateOf(trip.departure_at)) > BOOKING_RULES.MAX_DAYS_AHEAD) {
    return violation('TOO_FAR_AHEAD', `Bookings open at most ${BOOKING_RULES.MAX_DAYS_AHEAD} days in advance.`);
  }
  return null;
}

export function checkPassengerCount(count: number): RuleViolation | null {
  if (count < 1) return violation('NO_PASSENGERS', 'Add at least one passenger.');
  if (count > BOOKING_RULES.MAX_PASSENGERS) {
    return violation('PASSENGER_LIMIT', `You can book at most ${BOOKING_RULES.MAX_PASSENGERS} seats in one booking (you asked for ${count}).`);
  }
  return null;
}

/** Every passenger needs a distinct seat. */
export function checkSeatsAreDistinct(seatNos: string[]): RuleViolation | null {
  return new Set(seatNos).size === seatNos.length
    ? null
    : violation('DUPLICATE_SEAT', 'Each passenger needs a different seat.');
}

export function checkActiveBookingLimit(activeOnTrip: number): RuleViolation | null {
  return activeOnTrip >= BOOKING_RULES.MAX_ACTIVE_BOOKINGS_PER_TRIP
    ? violation('TOO_MANY_BOOKINGS', `You already have ${activeOnTrip} active bookings on this trip (limit ${BOOKING_RULES.MAX_ACTIVE_BOOKINGS_PER_TRIP}).`)
    : null;
}

/**
 * The ONLY place a price is calculated. Any fare/discount suggested by the AI or sent by
 * the browser is ignored — the price always comes from the trips table.
 */
export function computeFare(trip: TripView, passengers: number) {
  return { fare_per_seat_inr: trip.fare_inr, passengers, total_inr: trip.fare_inr * passengers };
}

export function checkWalletCovers(balanceInr: number, totalInr: number): RuleViolation | null {
  return balanceInr >= totalInr
    ? null
    : violation('INSUFFICIENT_WALLET', `Wallet balance ₹${balanceInr} is not enough for ₹${totalInr}. Add ₹${totalInr - balanceInr} more.`, 402);
}

/** Travellers may only touch their own bookings; admins may view any. */
export function checkCanAccessBooking(actor: AuthUser, booking: BookingView): RuleViolation | null {
  if (actor.role === 'admin' || booking.user_id === actor.id) return null;
  return violation('NOT_YOUR_BOOKING', 'You can only view or change your own bookings.', 403);
}

export interface RefundQuote {
  allowed: boolean;
  refund_inr: number;
  refund_percent: number;
  reason: string;
}

/** Cancellation policy: >24h -> 90%, 2–24h -> 50%, <2h -> not allowed. Held seats cancel free. */
export function quoteRefund(booking: BookingView, now = Date.now()): RefundQuote {
  if (booking.status === 'held') return { allowed: true, refund_inr: 0, refund_percent: 0, reason: 'Seat hold released — nothing was charged.' };
  if (booking.status !== 'confirmed') {
    return { allowed: false, refund_inr: 0, refund_percent: 0, reason: `A ${booking.status.replace('_', ' ')} booking cannot be cancelled.` };
  }
  const hoursLeft = (Date.parse(booking.departure_at) - now) / 3_600_000;
  if (hoursLeft <= BOOKING_RULES.CANCEL_CUTOFF_HOURS) {
    return { allowed: false, refund_inr: 0, refund_percent: 0, reason: 'Cancellation closes 2 hours before departure.' };
  }
  const share = hoursLeft > BOOKING_RULES.EARLY_CANCEL_HOURS ? BOOKING_RULES.EARLY_REFUND_SHARE : BOOKING_RULES.LATE_REFUND_SHARE;
  return {
    allowed: true,
    refund_inr: Math.round(booking.total_fare_inr * share),
    refund_percent: share * 100,
    reason: hoursLeft > BOOKING_RULES.EARLY_CANCEL_HOURS ? 'More than 24h before departure: 90% refund.' : 'Within 24h of departure: 50% refund.',
  };
}
