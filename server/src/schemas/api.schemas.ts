/**
 * Zod schemas for API request bodies / query strings. Routes call .parse(); a failure
 * becomes a 400 with per-field messages (see utils/http.ts).
 * Note: limits like "max 6 passengers" are BUSINESS rules (rules/bookingRules.ts), so the
 * schema allows up to 10 and the rule gives the clear reason.
 */
import { z } from 'zod';
import { GENDERS, MODES, TIME_BUCKETS, TRAVEL_CLASSES, TRIP_STATUSES } from '../domain';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD.');

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const tripSearchSchema = z.object({
  from: z.string().trim().min(1, 'Where are you leaving from?').max(60),
  to: z.string().trim().min(1, 'Where are you going?').max(60),
  date: isoDate,
  passengers: z.coerce.number().int().min(1).max(10).default(1),
  mode: z.enum([...MODES, 'any']).default('any'),
  class: z.enum([...TRAVEL_CLASSES, 'any']).default('any'),
  time: z.enum([...TIME_BUCKETS, 'any']).default('any'),
  max_fare: z.coerce.number().positive().optional(),
});

const passengerSchema = z.object({
  name: z.string().trim().min(2, 'Passenger name is too short.').max(60),
  age: z.number().int().min(0).max(120),
  gender: z.enum(GENDERS),
  seat_no: z.string().trim().regex(/^\d{1,3}$/, 'Invalid seat number.'),
});

/** No fare, status or user_id here on purpose — the backend decides those. */
export const holdSchema = z.object({
  trip_id: z.number().int().positive(),
  passengers: z.array(passengerSchema).min(1, 'Add at least one passenger.').max(10),
  /** Links the booking to the assistant run that found the trip (optional; manual search has none). */
  workflow_run_id: z.number().int().positive().optional(),
});

const overridesSchema = z
  .object({
    from_city: z.string().trim().min(1).max(60),
    to_city: z.string().trim().min(1).max(60),
    travel_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    passenger_count: z.number().int().min(1).max(10),
    mode: z.enum(['bus', 'train', 'any']),
    class_preference: z.enum([...TRAVEL_CLASSES, 'any']),
    time_preference: z.enum(['morning', 'afternoon', 'evening', 'night', 'any']),
  })
  .partial()
  .strict();

/** POST /api/assistant/ask — the browser can send text and choices, never a "simulate" block. */
export const askSchema = z
  .object({
    message: z.string().max(60000, 'Message is too long (max 60,000 characters).').default(''),
    previous_run_id: z.number().int().positive().optional(),
    overrides: overridesSchema.optional(),
  })
  .strict();

export const reviewSchema = z.object({
  decision: z.enum(['approve_a', 'approve_b', 'reject']),
  note: z.string().max(300).optional(),
});

export const createTripSchema = z.object({
  route_id: z.number().int().positive(),
  date: isoDate,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24h).'),
  class: z.enum(TRAVEL_CLASSES),
  fare_inr: z.number().int().min(50).max(20000),
});

export const updateTripSchema = z
  .object({
    fare_inr: z.number().int().min(50).max(20000).optional(),
    status: z.enum(TRIP_STATUSES).optional(),
  })
  .refine((v) => v.fare_inr !== undefined || v.status !== undefined, 'Nothing to update.');

export const adminTripsQuerySchema = z.object({
  date: isoDate,
  route_id: z.coerce.number().int().positive().optional(),
});

export const idParamSchema = z.coerce.number().int().positive();
