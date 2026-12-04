/** Mirrors server/src/domain and the API response shapes. */

export type Role = 'traveller' | 'admin';
export type Mode = 'bus' | 'train';

export const BUS_CLASSES = ['seater', 'sleeper', 'ac_seater', 'ac_sleeper'] as const;
export const TRAIN_CLASSES = ['sleeper_train', '3ac', '2ac', 'chair_car'] as const;
export const TRAVEL_CLASSES = [...BUS_CLASSES, ...TRAIN_CLASSES] as const;
export type TravelClass = (typeof TRAVEL_CLASSES)[number];

export const TIME_BUCKETS = ['morning', 'afternoon', 'evening', 'night'] as const;
export type TimeBucket = (typeof TIME_BUCKETS)[number];

export const BOOKING_STATUSES = ['held', 'confirmed', 'cancelled', 'pending_review', 'rejected'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type Gender = 'M' | 'F' | 'O';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  wallet_balance_inr: number;
}

export interface City {
  id: number;
  name: string;
  state: string;
  aliases: string[];
}

export interface Trip {
  id: number;
  route_id: number;
  departure_at: string;
  arrival_at: string;
  class: TravelClass;
  fare_inr: number;
  total_seats: number;
  status: 'scheduled' | 'cancelled';
  mode: Mode;
  operator_name: string;
  distance_km: number;
  from_city: string;
  to_city: string;
  seats_left: number;
}

export interface TripOption extends Trip {
  duration_min: number;
  time_bucket: TimeBucket;
  over_budget: boolean;
  best_match: boolean;
}

export type SearchResult =
  | { ok: true; from: City; to: City; options: TripOption[] }
  | { ok: false; reason: string; message: string };

export interface Seat {
  seat_no: string;
  is_booked: boolean;
  position: string;
}

export interface Passenger {
  name: string;
  age: number;
  gender: Gender;
  seat_no: string;
}

export interface RefundQuote {
  allowed: boolean;
  refund_inr: number;
  refund_percent: number;
  reason: string;
}

export interface Booking {
  id: number;
  user_id: number;
  user_name: string;
  trip_id: number;
  passenger_count: number;
  total_fare_inr: number;
  refund_inr: number;
  status: BookingStatus;
  hold_expires_at: string | null;
  created_at: string;
  departure_at: string;
  arrival_at: string;
  class: TravelClass;
  fare_inr: number;
  mode: Mode;
  operator_name: string;
  from_city: string;
  to_city: string;
  passengers: Passenger[];
  refund_quote?: RefundQuote;
}

export interface RouteInfo {
  id: number;
  mode: Mode;
  operator_name: string;
  distance_km: number;
  from_city: string;
  to_city: string;
}

export interface AdminStats {
  bookings_today: number;
  seats_sold_today: number;
  revenue_today_inr: number;
  pending_review: number;
  active_holds: number;
  ai_cost_today_inr: number;
}
