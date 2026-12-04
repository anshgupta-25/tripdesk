/**
 * Time helpers. All timestamps are STORED in UTC ISO format ("2026-12-05T16:30:00.000Z")
 * so they compare correctly as strings in SQL. Travellers think in India time (IST, UTC+5:30,
 * no daylight saving), so dates/times coming from users are converted here.
 */
import type { TimeBucket } from '../domain';

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-12-05" + "22:30" (IST) -> UTC ISO string. */
export function istToUtcIso(date: string, hhmm: string): string {
  return new Date(`${date}T${hhmm}:00+05:30`).toISOString();
}

/** The IST calendar date of an instant, e.g. "2026-12-05". */
export function istDateOf(instant: string | number | Date): string {
  return new Date(new Date(instant).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function istHourOf(instant: string | number | Date): number {
  return new Date(new Date(instant).getTime() + IST_OFFSET_MS).getUTCHours();
}

export function todayIst(): string {
  return istDateOf(Date.now());
}

/** "2026-12-05" + 2 -> "2026-12-07" (pure calendar arithmetic). */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from date a to date b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday, for a calendar date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** [start, end) of an IST calendar day, in UTC ISO — used for "trips on this date" queries. */
export function istDayRangeUtc(date: string): [string, string] {
  const start = istToUtcIso(date, '00:00');
  return [start, new Date(Date.parse(start) + DAY_MS).toISOString()];
}

/** Part of day in IST: morning 05–12, afternoon 12–17, evening 17–21, night 21–05. */
export function timeBucketOf(instant: string): TimeBucket {
  const hour = istHourOf(instant);
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

export function minutesBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60000);
}

export function nowIso(): string {
  return new Date().toISOString();
}
