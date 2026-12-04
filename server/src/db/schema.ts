/**
 * Database schema (SQLite). Kept as a TS string so it ships inside the compiled build.
 * Portable SQL where possible: moving to Postgres is mostly AUTOINCREMENT -> SERIAL
 * and the timestamp default. Money is stored in whole rupees (INTEGER) to avoid float errors;
 * AI costs are fractions of a rupee, so those are REAL.
 */
import { BOOKING_STATUSES, GENDERS, MODES, ROLES, TRAVEL_CLASSES, TRIP_STATUSES } from '../domain';

const list = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');

/** ISO-8601 UTC timestamp, e.g. 2026-12-03T10:15:00.123Z (same format as JS toISOString()). */
export const SQL_NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  name                TEXT NOT NULL,
  email               TEXT NOT NULL UNIQUE,
  password_hash       TEXT NOT NULL,
  role                TEXT NOT NULL CHECK (role IN (${list(ROLES)})),
  wallet_balance_inr  INTEGER NOT NULL DEFAULT 0 CHECK (wallet_balance_inr >= 0)
);

CREATE TABLE IF NOT EXISTS cities (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL UNIQUE,
  state         TEXT NOT NULL,
  aliases_json  TEXT NOT NULL DEFAULT '[]'   -- e.g. ["Bangalore"] for Bengaluru
);

CREATE TABLE IF NOT EXISTS routes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  from_city_id   INTEGER NOT NULL REFERENCES cities(id),
  to_city_id     INTEGER NOT NULL REFERENCES cities(id),
  mode           TEXT NOT NULL CHECK (mode IN (${list(MODES)})),
  operator_name  TEXT NOT NULL,
  distance_km    INTEGER NOT NULL,
  UNIQUE (from_city_id, to_city_id, mode, operator_name)
);

CREATE TABLE IF NOT EXISTS trips (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id      INTEGER NOT NULL REFERENCES routes(id),
  departure_at  TEXT NOT NULL,
  arrival_at    TEXT NOT NULL,
  class         TEXT NOT NULL CHECK (class IN (${list(TRAVEL_CLASSES)})),
  fare_inr      INTEGER NOT NULL CHECK (fare_inr > 0),
  total_seats   INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN (${list(TRIP_STATUSES)}))
);
CREATE INDEX IF NOT EXISTS idx_trips_route_departure ON trips(route_id, departure_at);

CREATE TABLE IF NOT EXISTS workflow_runs (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id),
  raw_input       TEXT NOT NULL,
  final_status    TEXT,
  total_tokens    INTEGER NOT NULL DEFAULT 0,
  total_cost_inr  REAL NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (${SQL_NOW})
);

CREATE TABLE IF NOT EXISTS bookings (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  trip_id          INTEGER NOT NULL REFERENCES trips(id),
  passenger_count  INTEGER NOT NULL,
  total_fare_inr   INTEGER NOT NULL,
  refund_inr       INTEGER NOT NULL DEFAULT 0,
  status           TEXT NOT NULL CHECK (status IN (${list(BOOKING_STATUSES)})),
  idempotency_key  TEXT UNIQUE,
  hold_expires_at  TEXT,
  workflow_run_id  INTEGER REFERENCES workflow_runs(id),
  created_at       TEXT NOT NULL DEFAULT (${SQL_NOW}),
  updated_at       TEXT NOT NULL DEFAULT (${SQL_NOW})
);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status, hold_expires_at);

CREATE TABLE IF NOT EXISTS seats (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id     INTEGER NOT NULL REFERENCES trips(id),
  seat_no     TEXT NOT NULL,
  is_booked   INTEGER NOT NULL DEFAULT 0,               -- 1 = held or sold
  booking_id  INTEGER REFERENCES bookings(id),          -- who holds it (NULL = sold offline / free)
  UNIQUE (trip_id, seat_no)
);

CREATE TABLE IF NOT EXISTS booking_passengers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id  INTEGER NOT NULL REFERENCES bookings(id),
  name        TEXT NOT NULL,
  age         INTEGER NOT NULL CHECK (age BETWEEN 0 AND 120),
  gender      TEXT NOT NULL CHECK (gender IN (${list(GENDERS)})),
  seat_no     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_steps (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id             INTEGER NOT NULL REFERENCES workflow_runs(id),
  step_order         INTEGER NOT NULL,
  stage              TEXT NOT NULL,
  status             TEXT NOT NULL,
  model              TEXT,
  provider           TEXT,
  selection_reason   TEXT,           -- why the router picked this model
  input_summary      TEXT,
  output_json        TEXT,
  validation_result  TEXT,
  error              TEXT,
  tokens_in          INTEGER NOT NULL DEFAULT 0,
  tokens_out         INTEGER NOT NULL DEFAULT 0,
  cost_inr           REAL NOT NULL DEFAULT 0,
  duration_ms        INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL DEFAULT (${SQL_NOW})
);

CREATE TABLE IF NOT EXISTS ai_usage (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER REFERENCES users(id),
  provider    TEXT NOT NULL,
  model       TEXT NOT NULL,
  task        TEXT,
  attempt     INTEGER NOT NULL DEFAULT 1,
  success     INTEGER NOT NULL DEFAULT 1,
  error       TEXT,
  tokens_in   INTEGER NOT NULL DEFAULT 0,
  tokens_out  INTEGER NOT NULL DEFAULT 0,
  cost_inr    REAL NOT NULL DEFAULT 0,
  latency_ms  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (${SQL_NOW})
);

CREATE TABLE IF NOT EXISTS audit_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id      INTEGER REFERENCES users(id),   -- NULL = system (e.g. hold expiry, failed login)
  action        TEXT NOT NULL,
  entity        TEXT NOT NULL,
  entity_id     INTEGER,
  details_json  TEXT,
  created_at    TEXT NOT NULL DEFAULT (${SQL_NOW})
);

CREATE TABLE IF NOT EXISTS llm_cache (
  hash           TEXT PRIMARY KEY,
  response_json  TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (${SQL_NOW})
);

CREATE TABLE IF NOT EXISTS prompt_versions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  version     TEXT NOT NULL,
  content     TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (${SQL_NOW}),
  UNIQUE (name, version)
);
`;
