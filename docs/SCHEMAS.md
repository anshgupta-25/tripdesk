# Schemas

## 1. LLM extraction schema (Zod) — `server/src/schemas/extraction.schema.ts`

| Field | Type | Notes |
|---|---|---|
| from_city, to_city | string \| null | Copied as written; the DB resolves names and aliases (Bombay → Mumbai) |
| travel_date | `YYYY-MM-DD` \| null | Relative dates are resolved using today's date, which is injected into the prompt |
| time_preference | morning \| afternoon \| evening \| night \| any | |
| mode | bus \| train \| any | |
| class_preference | seater, sleeper, ac_seater, ac_sleeper, sleeper_train, 3ac, 2ac, chair_car, any | |
| passenger_count | int 1–10 \| null | Business rule: at most 6 per booking |
| passengers[] | {name, age \| null, gender M/F/O \| null} | Used to pre-fill the passenger forms |
| max_fare_per_seat_inr | number \| null | Trips above it are marked "over budget" |
| special_requests | string[] | e.g. "window seat" |
| missing_fields | string[] | |
| conflicts | string[] | The deterministic checks run as well |
| unsupported_requests | string[] | Answered with "This information is not available" |
| injection_detected | boolean | |
| confidence | 0–1 | |

Processing order: `parseJsonSafely` (strips ``` fences and prose) → `normalise` ("2" → 2, null arrays → [], never invents values) → `safeParse`. If validation fails, the model gets a repair prompt with the exact errors, at most 2 times, and after that the request fails safely.

- **Critical fields:** from_city, to_city, travel_date, passenger_count. If the two models disagree on any of these, the request goes to `pending_review`.
- **Soft fields:** mode, class, time. If the models disagree on these, the search uses "any".

## 2. API request schemas — `server/src/schemas/api.schemas.ts`

- `askSchema` is `.strict()`: `{ message ≤ 60k chars, previous_run_id?, overrides? }`. It rejects unknown keys, so a client cannot send simulation flags, a fare or a status.
- `holdSchema`: `{ trip_id, passengers[{name, age, gender, seat_no}], workflow_run_id? }`. The fare, status and user id always come from the server.
- `reviewSchema`: `{ decision: approve_a | approve_b | reject, note? }`.
- Other schemas: login, trip search, and admin create/update trip.

## 3. Database (SQLite, 13 tables) — `server/src/db/schema.ts`

| Table | Purpose |
|---|---|
| users | Travellers and admins, with bcrypt hash and wallet balance (₹) |
| cities | 12 cities with aliases |
| routes | from/to city, mode, operator, distance |
| trips | Departure and arrival (UTC), class, fare (₹), status |
| seats | UNIQUE(trip_id, seat_no), is_booked, booking_id; atomic claim |
| bookings | Status held/confirmed/cancelled/pending_review/rejected, idempotency key, hold expiry, workflow_run_id |
| booking_passengers | Name, age, gender, seat |
| workflow_runs | One per assistant request: raw input, final status, tokens, cost |
| workflow_steps | One per pipeline stage: model, provider, selection_reason, validation result, tokens, cost, duration |
| ai_usage | One per LLM attempt, including failures and retries |
| audit_log | Every booking decision, rejection, review and assistant outcome |
| llm_cache | sha256 → cached extraction |
| prompt_versions | Name, version and full text of every prompt |
