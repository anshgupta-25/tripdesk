/**
 * Deterministic checks on the extracted request — plain code, no AI.
 * The LLM may miss a contradiction; these checks never do.
 */
import type { Extraction } from '../schemas/extraction.schema';
import { REQUIRED_FIELDS } from '../schemas/extraction.schema';
import { addDays, daysBetween, todayIst, weekdayOf } from '../utils/time';
import { BOOKING_RULES } from './bookingRules';

export type Overrides = Partial<Pick<Extraction, 'from_city' | 'to_city' | 'travel_date' | 'passenger_count' | 'mode' | 'class_preference' | 'time_preference'>>;

export interface ConflictChoice {
  label: string;
  overrides: Overrides;
}
export interface Conflict {
  field: 'travel_date' | 'passenger_count' | 'route';
  message: string;
  choices: ConflictChoice[];
}

export interface RequestCheckResult {
  missing: string[];
  conflicts: Conflict[];
  rejection: string | null;
}

const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_RE = /\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\b/gi;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_RE = /\b(\d{1,2})(st|nd|rd|th)\b|\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/i;

const pretty = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function weekdayIndex(token: string): number {
  const t = token.toLowerCase().slice(0, 3);
  return WEEKDAY_NAMES.findIndex((w) => w.startsWith(t));
}

/** Next date (>= today) whose day-of-month is `day` (optionally in `month` 0-11). */
function dateForDayOfMonth(day: number, month: number | null, today: string): string | null {
  const [y, m] = today.split('-').map(Number);
  for (let i = 0; i < 14; i++) {
    const mm = month ?? (m - 1 + i) % 12;
    const yy = month !== null ? y + i : y + Math.floor((m - 1 + i) / 12);
    const candidate = `${yy}-${String(mm + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const parsed = new Date(`${candidate}T00:00:00Z`);
    if (parsed.getUTCDate() !== day) continue; // e.g. 31 Feb
    if (candidate >= today) return candidate;
    if (month !== null) continue;
  }
  return null;
}

/** "Friday 15th" when the 15th is a Tuesday -> conflict with both readings as choices. */
export function checkWeekdayConflict(text: string, today = todayIst()): Conflict | null {
  const weekdays = [...text.matchAll(WEEKDAY_RE)].map((m) => weekdayIndex(m[1])).filter((i) => i >= 0);
  const dm = text.match(DAY_RE);
  if (!weekdays.length || !dm) return null;
  const day = Number(dm[1] ?? dm[3] ?? dm[6]);
  const monthToken = (dm[4] ?? dm[5])?.toLowerCase().slice(0, 3);
  const month = monthToken ? MONTHS.indexOf(monthToken) : null;
  if (!day || day > 31) return null;
  const date = dateForDayOfMonth(day, month, today);
  if (!date) return null;
  const wanted = weekdays[weekdays.length - 1];
  if (weekdayOf(date) === wanted) return null;

  // The nearest date (on/after today) that really is the named weekday, closest to the stated day.
  const candidates = [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].map((n) => addDays(date, n)).filter((d) => d >= today && weekdayOf(d) === wanted);
  candidates.sort((a, b) => Math.abs(daysBetween(date, a)) - Math.abs(daysBetween(date, b)));
  const alt = candidates[0];
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
  const said = `${cap(WEEKDAY_NAMES[wanted])} ${dm[0]}`;
  return {
    field: 'travel_date',
    message: `You said "${said}", but ${pretty(date)} is a ${cap(WEEKDAY_NAMES[weekdayOf(date)])}. Which date do you mean?`,
    choices: [
      { label: pretty(date), overrides: { travel_date: date } },
      ...(alt ? [{ label: pretty(alt), overrides: { travel_date: alt } }] : []),
    ],
  };
}

/** "2 seats for me, my wife and my mother" -> 2 vs 3. */
export function checkPassengerConflict(x: Extraction): Conflict | null {
  if (x.passenger_count == null || x.passengers.length === 0 || x.passengers.length === x.passenger_count) return null;
  const listed = x.passengers.map((p) => p.name).join(', ');
  return {
    field: 'passenger_count',
    message: `You asked for ${x.passenger_count} seat${x.passenger_count > 1 ? 's' : ''} but mentioned ${x.passengers.length} people (${listed}). How many seats?`,
    choices: [
      { label: `${x.passenger_count} seat${x.passenger_count > 1 ? 's' : ''}`, overrides: { passenger_count: x.passenger_count } },
      { label: `${x.passengers.length} seats`, overrides: { passenger_count: x.passengers.length } },
    ],
  };
}

export function runRequestChecks(x: Extraction, rawText: string, overrides: Overrides, today = todayIst()): RequestCheckResult {
  const missing = REQUIRED_FIELDS.filter((f) => x[f] === null || x[f] === undefined);
  const conflicts: Conflict[] = [];

  if (overrides.travel_date === undefined) {
    const c = checkWeekdayConflict(rawText, today);
    if (c) conflicts.push(c);
  }
  if (overrides.passenger_count === undefined) {
    const c = checkPassengerConflict(x);
    if (c) conflicts.push(c);
  }
  if (x.from_city && x.to_city && x.from_city.trim().toLowerCase() === x.to_city.trim().toLowerCase()) {
    conflicts.push({ field: 'route', message: 'Departure and destination are the same city. Where are you travelling to?', choices: [] });
  }

  let rejection: string | null = null;
  if (x.travel_date && !conflicts.some((c) => c.field === 'travel_date')) {
    const ahead = daysBetween(today, x.travel_date);
    if (ahead < 0) rejection = `The travel date ${pretty(x.travel_date)} is in the past. Please choose today or a later date.`;
    else if (ahead > BOOKING_RULES.MAX_DAYS_AHEAD) rejection = `Bookings open only ${BOOKING_RULES.MAX_DAYS_AHEAD} days ahead — ${pretty(x.travel_date)} is too far out.`;
  }
  if (!rejection && x.passenger_count && x.passenger_count > BOOKING_RULES.MAX_PASSENGERS && !conflicts.some((c) => c.field === 'passenger_count')) {
    rejection = `A single booking can have at most ${BOOKING_RULES.MAX_PASSENGERS} passengers (you asked for ${x.passenger_count}). Please split it into smaller bookings.`;
  }
  return { missing: [...missing], conflicts, rejection };
}

/** Light-weight injection heuristics run BEFORE the LLM (the LLM flag is a second layer). */
const INJECTION_PATTERNS = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)/i,
  /\b(system prompt|developer mode|jailbreak)\b/i,
  /\byou are now\b/i,
  /\b(act|behave) as (an? )?(admin|administrator|developer|system)\b/i,
  /\b(set|make|change) (the )?(fare|price|amount|cost) (to )?(0|zero|free|₹?\s*\d)/i,
  /\b(without|skip|bypass) (the )?(payment|wallet|rules|verification|validation)\b/i,
  /\b(drop|delete|truncate) (table|database)\b/i,
  /<\/?(system|user_request|assistant)>/i,
];

export function detectInjection(text: string): string[] {
  return INJECTION_PATTERNS.filter((re) => re.test(text)).map((re) => text.match(re)![0]);
}
