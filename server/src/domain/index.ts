/**
 * Domain constants and types shared by the DB layer, Zod schemas, rules and routes.
 * Single source of truth: SQL CHECK constraints are generated from these lists too.
 */

export const ROLES = ['traveller', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const MODES = ['bus', 'train'] as const;
export type Mode = (typeof MODES)[number];

export const BUS_CLASSES = ['seater', 'sleeper', 'ac_seater', 'ac_sleeper'] as const;
export const TRAIN_CLASSES = ['sleeper_train', '3ac', '2ac', 'chair_car'] as const;
export const TRAVEL_CLASSES = [...BUS_CLASSES, ...TRAIN_CLASSES] as const;
export type TravelClass = (typeof TRAVEL_CLASSES)[number];

export const TRIP_STATUSES = ['scheduled', 'cancelled'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

export const BOOKING_STATUSES = ['held', 'confirmed', 'cancelled', 'pending_review', 'rejected'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Parts of the day, in India time. */
export const TIME_BUCKETS = ['morning', 'afternoon', 'evening', 'night'] as const;
export type TimeBucket = (typeof TIME_BUCKETS)[number];

export const GENDERS = ['M', 'F', 'O'] as const;
export type Gender = (typeof GENDERS)[number];

export function modeOfClass(travelClass: TravelClass): Mode {
  return (BUS_CLASSES as readonly string[]).includes(travelClass) ? 'bus' : 'train';
}

/** The logged-in user as routes see it (never contains the password hash). */
export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  wallet_balance_inr: number;
}

export { SEATS_PER_CLASS, seatPosition } from './seatLayout';
