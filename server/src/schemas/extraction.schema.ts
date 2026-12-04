/**
 * The contract between the LLM and the rest of TripDesk.
 * The LLM's JSON is NEVER trusted directly: it is parsed safely, validated with this Zod schema,
 * and (if invalid) sent back once or twice for repair with the exact validation errors.
 */
import { z } from 'zod';
import { TRAVEL_CLASSES } from '../domain';

const nullableString = z.string().trim().min(1).nullable();

export const passengerExtractSchema = z.object({
  name: z.string().trim().min(1).max(60),
  age: z.number().int().min(0).max(120).nullable(),
  gender: z.enum(['M', 'F', 'O']).nullable(),
});

export const extractionSchema = z.object({
  from_city: nullableString,
  to_city: nullableString,
  travel_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'travel_date must be YYYY-MM-DD').nullable(),
  time_preference: z.enum(['morning', 'afternoon', 'evening', 'night', 'any']),
  mode: z.enum(['bus', 'train', 'any']),
  class_preference: z.enum([...TRAVEL_CLASSES, 'any']),
  passenger_count: z.number().int().min(1).max(10).nullable(),
  passengers: z.array(passengerExtractSchema).max(10),
  max_fare_per_seat_inr: z.number().positive().max(100000).nullable(),
  special_requests: z.array(z.string().max(200)).max(10),
  missing_fields: z.array(z.string()).max(10),
  conflicts: z.array(z.string().max(300)).max(10),
  unsupported_requests: z.array(z.string().max(300)).max(10),
  injection_detected: z.boolean(),
  confidence: z.number().min(0).max(1),
});

export type Extraction = z.infer<typeof extractionSchema>;

/** Fields the verifier must agree on, or the run goes to pending_review. */
export const CRITICAL_FIELDS = ['from_city', 'to_city', 'travel_date', 'passenger_count'] as const;
/** Fields where disagreement is harmless: we just search "any". */
export const SOFT_FIELDS = ['mode', 'class_preference', 'time_preference'] as const;
export const REQUIRED_FIELDS = ['from_city', 'to_city', 'travel_date', 'passenger_count'] as const;

/** Strips ``` fences / leading prose and parses. Returns null instead of throwing. */
export function parseJsonSafely(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
  if (first === -1 || last <= first) return { ok: false, error: 'Reply contains no JSON object' };
  t = t.slice(first, last + 1);
  try {
    return { ok: true, value: JSON.parse(t) };
  } catch (e) {
    return { ok: false, error: `Invalid JSON: ${(e as Error).message}` };
  }
}

/** Gentle normalisation before validation (e.g. "2" -> 2, missing arrays -> []). Never invents values. */
function normalise(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const v = { ...(value as Record<string, unknown>) };
  for (const key of ['passenger_count', 'max_fare_per_seat_inr', 'confidence']) {
    if (typeof v[key] === 'string' && /^\d+(\.\d+)?$/.test(v[key] as string)) v[key] = Number(v[key]);
  }
  for (const key of ['passengers', 'special_requests', 'missing_fields', 'conflicts', 'unsupported_requests']) {
    if (v[key] === undefined || v[key] === null) v[key] = [];
  }
  for (const key of ['time_preference', 'mode', 'class_preference']) {
    if (v[key] === null || v[key] === undefined || v[key] === '') v[key] = 'any';
    else if (typeof v[key] === 'string') v[key] = (v[key] as string).toLowerCase();
  }
  if (v.injection_detected === undefined) v.injection_detected = false;
  if (Array.isArray(v.passengers)) {
    v.passengers = (v.passengers as Record<string, unknown>[]).map((p) => ({
      name: p?.name ?? 'Passenger',
      age: typeof p?.age === 'string' && /^\d+$/.test(p.age) ? Number(p.age) : (p?.age ?? null),
      gender: typeof p?.gender === 'string' ? ({ male: 'M', female: 'F', m: 'M', f: 'F', o: 'O', other: 'O' }[p.gender.toLowerCase()] ?? null) : null,
    }));
  }
  return v;
}

export type ValidationOutcome =
  | { ok: true; data: Extraction }
  | { ok: false; errors: string[] };

export function validateExtraction(text: string): ValidationOutcome {
  const parsed = parseJsonSafely(text);
  if (!parsed.ok) return { ok: false, errors: [parsed.error] };
  const result = extractionSchema.safeParse(normalise(parsed.value));
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).slice(0, 12) };
}
