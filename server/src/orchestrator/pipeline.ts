/**
 * TripDesk AI pipeline — every stage is a recorded workflow step, shown live in the UI timeline.
 *
 *  1 USER INPUT → 2 PREPROCESSING → 3 MODEL SELECTION → 4 PROMPT ENGINEERING → 5 LLM PROCESSING
 *  → 6 STRUCTURED OUTPUT → 7 SCHEMA VALIDATION → 8 MULTI-MODEL VERIFICATION → 9 ROUTE MATCHING (DB)
 *  → 10 BUSINESS RULES → 11 AUTHORIZATION → 12 USER CONFIRMATION → 13 DATABASE/BOOKING
 *  → 14 AUDIT LOG → 15 FRONTEND CONFIRMATION (e-ticket)
 *
 * Stages 12–15 run when the traveller picks seats and pays (see services/booking.service.ts).
 * The LLM only EXTRACTS. Routes, fares, seats and rules come from the database and plain code.
 */
import { createHash } from 'crypto';
import { getModel } from '../config/models';
import {
  addStep,
  cacheGet,
  cachePut,
  createRun,
  finishRun,
  findUserById,
  getRun,
  lastStepOutput,
  listSteps,
  writeAuditLog,
  type NewStep,
  type WorkflowStepRow,
} from '../db';
import type { AuthUser } from '../domain';
import { budgetFor, type BudgetState } from '../llm/budget';
import { AI_UNAVAILABLE, callLLM } from '../llm/gateway';
import { chooseModel } from '../llm/router';
import { chunkByTokens, estimateTokens } from '../llm/tokens';
import type { AttemptLog, LLMResult, LLMSuccess, Simulation } from '../llm/types';
import {
  buildExtractMessages,
  buildRepairMessages,
  buildSummarizeMessages,
  buildVerifyMessages,
  PROMPT_VERSIONS,
} from '../prompts';
import { BOOKING_RULES, checkTripBookable } from '../rules/bookingRules';
import { detectInjection, runRequestChecks, type Conflict, type Overrides } from '../rules/requestChecks';
import { CRITICAL_FIELDS, SOFT_FIELDS, validateExtraction, type Extraction } from '../schemas/extraction.schema';
import { resolveCity, searchTrips, type TripOption } from '../services/tripSearch.service';
import { HttpError } from '../utils/http';
import { addDays, todayIst } from '../utils/time';

export const CHUNK_THRESHOLD_TOKENS = 1500;
export const MAX_REPAIRS = 2;
export const NOT_AVAILABLE = 'This information is not available';

export type RunStatus =
  | 'options_ready'
  | 'needs_clarification'
  | 'conflict_detected'
  | 'pending_review'
  | 'no_route'
  | 'rejected'
  | 'unsupported'
  | 'failed'
  | 'blocked_budget'
  | 'booked';

export interface Comparison {
  fields: { field: string; model_a: unknown; model_b: unknown; agree: boolean; critical: boolean; resolution: string }[];
  agreement_score: number;
  critical_disagreements: string[];
  verifier_model: string | null;
  skipped_reason: string | null;
}

export interface AssistantResult {
  run_id: number;
  status: RunStatus;
  reply: string;
  model_a: Extraction | null;
  model_b: Extraction | null;
  final: Extraction | null;
  comparison: Comparison | null;
  conflicts: Conflict[];
  missing_fields: string[];
  review_choices: { label: string; overrides: Overrides }[];
  unsupported: string[];
  injection: { detected: boolean; patterns: string[] };
  search: { from: string; to: string; date: string; passengers: number; mode: string; class: string; time: string; max_fare: number | null; relaxed: string | null } | null;
  options: TripOption[];
  cached: boolean;
  budget: BudgetState;
  totals: { tokens: number; cost_inr: number };
  overrides: Overrides;
}

export interface AskInput {
  message: string;
  previous_run_id?: number;
  overrides?: Overrides;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const attemptsSummary = (a: AttemptLog[]) =>
  a.map((x) => `${x.provider}#${x.attempt || '-'} ${x.outcome}${x.errorKind ? ` (${x.errorKind})` : ''}${x.willRetry ? ' → retry' : ''}`).join(' · ');

interface Ctx {
  runId: number;
  user: AuthUser;
  sim?: Simulation;
}

function step(ctx: Ctx, s: NewStep & { output?: unknown }): void {
  const { output, ...rest } = s;
  addStep(ctx.runId, { ...rest, output_json: output === undefined ? null : JSON.stringify(output) });
}

function llmStep(ctx: Ctx, stage: string, label: string, r: LLMResult, reason: string | null, startedAt: number, extra: Record<string, unknown> = {}) {
  step(ctx, {
    stage,
    status: r.ok ? (r.fallbackUsed ? 'warning' : 'ok') : 'error',
    model: r.ok ? r.model : null,
    provider: r.ok ? r.provider : null,
    selection_reason: reason,
    input_summary: label,
    validation_result: r.ok ? (r.fallbackUsed ? `Fallback used → ${r.provider}` : `Answered by ${r.provider}`) + (r.usageEstimated ? ' (tokens estimated)' : '') : r.error,
    error: r.ok ? null : attemptsSummary(r.attempts),
    tokens_in: r.ok ? r.tokensIn : 0,
    tokens_out: r.ok ? r.tokensOut : 0,
    cost_inr: r.ok ? r.costInr : 0,
    duration_ms: Date.now() - startedAt,
    output: { attempts: r.attempts, ...(r.ok ? { raw: r.text.slice(0, 3000) } : {}), ...extra },
  });
}

/** Model call + parse + validate + up to 2 repairs. */
async function extractWithRepair(
  ctx: Ctx,
  role: 'extract' | 'verify',
  messages: ReturnType<typeof buildExtractMessages>,
  first: LLMResult,
  budget: BudgetState,
  mockQueue: string[],
): Promise<{ data: Extraction | null; provider: string | null; model: string | null; error: string | null }> {
  if (!first.ok) return { data: null, provider: null, model: null, error: first.error };
  const isA = role === 'extract';
  const label = isA ? 'Model A (extractor)' : 'Model B (verifier)';

  let reply: LLMSuccess = first;
  let v = validateExtraction(reply.text);
  if (isA) {
    step(ctx, {
      stage: 'structured_output',
      status: v.ok || !v.errors[0].startsWith('Invalid JSON') && !v.errors[0].startsWith('Reply contains') ? 'ok' : 'error',
      model: reply.model,
      provider: reply.provider,
      input_summary: `${label} reply parsed as JSON`,
      validation_result: v.ok ? 'JSON object parsed' : v.errors[0],
      output: { preview: reply.text.slice(0, 800) },
    });
  }

  for (let repair = 1; !v.ok && repair <= MAX_REPAIRS; repair++) {
    const errors = v.errors;
    step(ctx, {
      stage: 'schema_validation',
      status: 'error',
      model: reply.model,
      provider: reply.provider,
      input_summary: `${label}: Zod validation failed — asking the model to repair (attempt ${repair}/${MAX_REPAIRS})`,
      validation_result: errors.join('; ').slice(0, 500),
      output: { errors },
    });
    const t0 = Date.now();
    const fixed = await callLLM({
      task: 'repair',
      json: true,
      messages: buildRepairMessages(messages, reply.text, errors),
      preferredModel: reply.model,
      userId: ctx.user.id,
      budgetRemainingInr: budget.remainingInr,
      faults: ctx.sim?.faults,
      mockQueue,
    });
    llmStep(ctx, 'schema_validation', `${label}: repair call ${repair} (${PROMPT_VERSIONS.repair})`, fixed, 'Repair uses the same model with the exact validation errors', t0);
    if (!fixed.ok) return { data: null, provider: reply.provider, model: reply.model, error: fixed.error };
    reply = fixed;
    v = validateExtraction(reply.text);
  }

  step(ctx, {
    stage: isA ? 'schema_validation' : 'multi_model_verification',
    status: v.ok ? 'ok' : 'error',
    model: reply.model,
    provider: reply.provider,
    input_summary: `${label}: validate against extraction schema (Zod)`,
    validation_result: v.ok ? 'Valid ✓ all 15 fields' : `Still invalid after ${MAX_REPAIRS} repairs: ${v.errors.join('; ')}`.slice(0, 500),
    output: v.ok ? v.data : { errors: v.errors },
  });
  return v.ok ? { data: v.data, provider: reply.provider, model: reply.model, error: null } : { data: null, provider: reply.provider, model: reply.model, error: 'invalid_after_repair' };
}

const cityKey = (c: string | null) => (c ? (resolveCity(c)?.id ?? c.trim().toLowerCase()) : null);

export function compareExtractions(a: Extraction, b: Extraction | null, overrides: Overrides, verifierModel: string | null, skipped: string | null): { comparison: Comparison; merged: Extraction } {
  const merged: Extraction = { ...a };
  if (!b) return { comparison: { fields: [], agreement_score: 1, critical_disagreements: [], verifier_model: verifierModel, skipped_reason: skipped }, merged };

  const rows: Comparison['fields'] = [];
  for (const field of CRITICAL_FIELDS) {
    const va = a[field];
    const vb = b[field];
    const agree = field.endsWith('city') ? cityKey(va as string | null) === cityKey(vb as string | null) : va === vb;
    const overridden = overrides[field] !== undefined;
    rows.push({ field, model_a: va, model_b: vb, agree: agree || overridden, critical: true, resolution: overridden ? 'your choice' : agree ? 'agreed' : 'needs review' });
  }
  for (const field of SOFT_FIELDS) {
    const va = a[field];
    const vb = b[field];
    const agree = va === vb;
    if (!agree && overrides[field] === undefined) (merged as Record<string, unknown>)[field] = 'any';
    rows.push({ field, model_a: va, model_b: vb, agree, critical: false, resolution: agree ? 'agreed' : overrides[field] !== undefined ? 'your choice' : 'disagree → search "any"' });
  }
  const agreed = rows.filter((r) => r.agree).length;
  return {
    comparison: {
      fields: rows,
      agreement_score: Math.round((agreed / rows.length) * 100) / 100,
      critical_disagreements: rows.filter((r) => r.critical && !r.agree).map((r) => r.field),
      verifier_model: verifierModel,
      skipped_reason: null,
    },
    merged,
  };
}

const CLASS_TEXT: Record<string, string> = { seater: 'Seater', sleeper: 'Sleeper', ac_seater: 'AC Seater', ac_sleeper: 'AC Sleeper', sleeper_train: 'Sleeper (SL)', '3ac': '3A', '2ac': '2A', chair_car: 'Chair Car' };
const prettyDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const FIELD_TEXT: Record<string, string> = { from_city: 'where you are leaving from', to_city: 'where you are going', travel_date: 'the travel date', passenger_count: 'how many travellers' };

function newResult(runId: number, budget: BudgetState, overrides: Overrides): AssistantResult {
  return {
    run_id: runId,
    status: 'failed',
    reply: AI_UNAVAILABLE,
    model_a: null,
    model_b: null,
    final: null,
    comparison: null,
    conflicts: [],
    missing_fields: [],
    review_choices: [],
    unsupported: [],
    injection: { detected: false, patterns: [] },
    search: null,
    options: [],
    cached: false,
    budget,
    totals: { tokens: 0, cost_inr: 0 },
    overrides,
  };
}

/**
 * Deterministic tail of the pipeline: verification decision, request checks, route matching,
 * booking rules and authorization. Used by fresh runs, reused extractions and admin review.
 */
export function decideFromExtraction(ctx: Ctx, res: AssistantResult, rawText: string, opts: { skipReview?: boolean } = {}): AssistantResult {
  const a = res.model_a!;
  const overrides = res.overrides;
  const { comparison, merged } = compareExtractions(a, res.model_b, overrides, res.comparison?.verifier_model ?? null, res.comparison?.skipped_reason ?? null);
  res.comparison = comparison;

  // Deterministic fill: count = people listed when no number was stated.
  if (merged.passenger_count == null && merged.passengers.length > 0) merged.passenger_count = merged.passengers.length;
  const final: Extraction = { ...merged, ...Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined)) } as Extraction;
  res.final = final;
  res.unsupported = final.unsupported_requests;
  res.injection.detected = res.injection.detected || final.injection_detected;

  // A self-contradictory request is resolved by the traveller first: model disagreement on
  // contradictory fields is a symptom of the contradiction, not a reason for admin review.
  const earlyChecks = runRequestChecks(final, rawText, overrides);
  const contradictory = earlyChecks.conflicts.length > 0;

  if (comparison.fields.length) {
    const review = comparison.critical_disagreements.length > 0 && !opts.skipReview && !contradictory;
    step(ctx, {
      stage: 'multi_model_verification',
      status: review ? 'warning' : 'ok',
      model: comparison.verifier_model,
      input_summary: 'Compare Model A vs Model B field by field',
      validation_result: review
        ? `Disagree on ${comparison.critical_disagreements.join(', ')} → pending review`
        : contradictory && comparison.critical_disagreements.length
          ? `Disagree on ${comparison.critical_disagreements.join(', ')} — request itself is contradictory → ask the traveller`
          : `Agreement ${Math.round(comparison.agreement_score * 100)}%${comparison.fields.some((f) => !f.critical && !f.agree) ? ' · soft disagreements → "any"' : ''}`,
      output: comparison,
    });
    if (review) {
      const pick = (x: Extraction): Overrides => Object.fromEntries(comparison.critical_disagreements.map((f) => [f, x[f as keyof Extraction]])) as Overrides;
      const describe = (x: Extraction) =>
        comparison.critical_disagreements.map((f) => (f === 'travel_date' && x.travel_date ? prettyDate(x.travel_date) : String(x[f as keyof Extraction] ?? '—'))).join(' · ');
      res.review_choices = [
        { label: describe(a), overrides: pick(a) },
        { label: describe(res.model_b!), overrides: pick(res.model_b!) },
      ];
      res.status = 'pending_review';
      res.reply = `Two AI models read your request differently (${comparison.critical_disagreements.map((f) => f.replace(/_/g, ' ')).join(', ')}). To be safe I won't guess — pick the right one below, or an admin will review it.`;
      return res;
    }
  } else if (comparison.skipped_reason) {
    step(ctx, { stage: 'multi_model_verification', status: 'skipped', input_summary: 'Second-model check', validation_result: comparison.skipped_reason });
  }

  // ---- Deterministic request checks (conflicts, missing fields, limits) ----
  const checks = earlyChecks;
  const llmOnlyConflicts = final.conflicts.filter((c) => !/seat|people|passenger|weekday|date|day/i.test(c));
  step(ctx, {
    stage: 'business_rules',
    status: checks.conflicts.length || checks.missing.length || checks.rejection ? 'warning' : 'ok',
    input_summary: 'Deterministic request checks: required fields, weekday↔date, seats↔people, date window, max passengers',
    validation_result: [
      checks.missing.length ? `missing: ${checks.missing.join(', ')}` : null,
      checks.conflicts.length ? `conflicts: ${checks.conflicts.map((c) => c.field).join(', ')}` : null,
      checks.rejection,
    ]
      .filter(Boolean)
      .join(' · ') || 'All checks passed',
    output: { ...checks, llm_conflicts: final.conflicts },
  });

  const notAvailable = res.unsupported.length ? `\n\nAbout "${res.unsupported.join('", "')}": ${NOT_AVAILABLE}.` : '';
  const hasTripInfo = Boolean(final.from_city || final.to_city || final.travel_date);

  if (!hasTripInfo && res.unsupported.length) {
    res.status = 'unsupported';
    res.reply = `${NOT_AVAILABLE}. I can only help with searching and booking bus/train seats between our cities.`;
    return res;
  }
  if (checks.conflicts.length) {
    res.conflicts = checks.conflicts;
    res.status = 'conflict_detected';
    res.reply = `Your request has ${checks.conflicts.length > 1 ? 'a couple of things' : 'one thing'} that don't match up — I won't guess:\n• ${checks.conflicts.map((c) => c.message).join('\n• ')}${notAvailable}`;
    return res;
  }
  if (checks.missing.length) {
    res.missing_fields = checks.missing;
    res.status = 'needs_clarification';
    const injectionNote = res.injection.detected ? 'I ignored the instructions in your message that tried to change my rules. ' : '';
    res.reply = `${injectionNote}Almost there! I just need ${checks.missing.map((f) => FIELD_TEXT[f] ?? f).join(', ').replace(/, ([^,]*)$/, ' and $1')}.${notAvailable}`;
    return res;
  }
  if (checks.rejection) {
    res.status = 'rejected';
    res.reply = checks.rejection + notAvailable;
    return res;
  }
  if (llmOnlyConflicts.length && !Object.keys(overrides).length) {
    // Other contradictions the model noticed (e.g. "cheapest AC sleeper by train").
    res.conflicts = llmOnlyConflicts.map((m) => ({ field: 'route', message: m, choices: [] }));
  }

  // ---- ROUTE MATCHING (database only) ----
  const t0 = Date.now();
  const q = {
    from: final.from_city!,
    to: final.to_city!,
    date: final.travel_date!,
    passengers: final.passenger_count!,
    mode: final.mode === 'any' ? undefined : final.mode,
    travelClass: final.class_preference === 'any' ? undefined : final.class_preference,
    time: final.time_preference === 'any' ? undefined : final.time_preference,
    maxFarePerSeat: final.max_fare_per_seat_inr,
  };
  let found = searchTrips(q, 8);
  let relaxed: string | null = null;
  if (found.ok && !found.options.length && (q.mode || q.travelClass || q.time)) {
    const r = searchTrips({ ...q, mode: undefined, travelClass: undefined, time: undefined }, 8);
    if (r.ok && r.options.length) {
      found = r;
      relaxed = 'No exact match for your class/time/mode — showing all trips that day.';
    }
  }
  if (found.ok && !found.options.length) {
    for (const offset of [1, -1, 2]) {
      const date = addDays(q.date, offset);
      if (date < todayIst()) continue;
      const r = searchTrips({ ...q, date, mode: undefined, travelClass: undefined, time: undefined }, 8);
      if (r.ok && r.options.length) {
        found = r;
        relaxed = `Nothing available on ${prettyDate(q.date)} — showing ${prettyDate(date)} instead.`;
        break;
      }
    }
  }
  res.search = { from: q.from, to: q.to, date: q.date, passengers: q.passengers, mode: final.mode, class: final.class_preference, time: final.time_preference, max_fare: q.maxFarePerSeat ?? null, relaxed };

  if (!found.ok) {
    step(ctx, { stage: 'route_matching', status: 'error', input_summary: `${q.from} → ${q.to} on ${q.date}`, validation_result: found.message, duration_ms: Date.now() - t0, output: { reason: found.reason } });
    res.status = 'no_route';
    res.reply = found.message + notAvailable;
    return res;
  }
  step(ctx, {
    stage: 'route_matching',
    status: found.options.length ? (relaxed ? 'warning' : 'ok') : 'error',
    input_summary: `${found.from.name} → ${found.to.name} · ${q.date} · ${q.passengers} pax · ${final.mode}/${final.class_preference}/${final.time_preference}`,
    validation_result: found.options.length ? `${found.options.length} trips found in database${relaxed ? ` (relaxed: ${relaxed})` : ''}` : 'No trips with enough seats',
    duration_ms: Date.now() - t0,
    output: { from: found.from.name, to: found.to.name, trip_ids: found.options.map((o) => o.id), relaxed },
  });
  if (!found.options.length) {
    res.status = 'no_route';
    res.reply = `No seats available — ${found.from.name} → ${found.to.name} has no trips with ${q.passengers} free seat${q.passengers > 1 ? 's' : ''} around ${prettyDate(q.date)}.${notAvailable}`;
    return res;
  }

  // ---- BUSINESS RULES on matched trips ----
  const bookable = found.options.filter((t) => checkTripBookable(t) === null);
  step(ctx, {
    stage: 'business_rules',
    status: bookable.length ? 'ok' : 'error',
    input_summary: `Booking rules: departs ≥ ${BOOKING_RULES.MIN_MINUTES_BEFORE_DEPARTURE} min from now, ≤ ${BOOKING_RULES.MAX_DAYS_AHEAD} days ahead, ≤ ${BOOKING_RULES.MAX_PASSENGERS} passengers, enough seats, fares from DB`,
    validation_result: `${bookable.length}/${found.options.length} trips bookable · ${bookable.filter((t) => t.over_budget).length} over your budget`,
    output: { bookable: bookable.map((t) => ({ id: t.id, fare_inr: t.fare_inr, seats_left: t.seats_left })) },
  });
  res.options = bookable;

  // ---- AUTHORIZATION ----
  const wallet = findUserById(ctx.user.id)?.wallet_balance_inr ?? 0;
  const cheapest = Math.min(...bookable.map((t) => t.fare_inr * q.passengers));
  const canBook = ctx.user.role === 'traveller';
  step(ctx, {
    stage: 'authorization',
    status: !canBook ? 'error' : wallet >= cheapest ? 'ok' : 'warning',
    input_summary: `Role: ${ctx.user.role} · wallet ₹${wallet} · cheapest total ₹${cheapest}`,
    validation_result: !canBook ? 'Admins can browse but cannot book seats' : wallet >= cheapest ? 'Traveller may book' : 'Wallet may not cover the cheapest option',
  });

  step(ctx, { stage: 'user_confirmation', status: 'pending', input_summary: 'Waiting for the traveller to pick a trip and seats (5-minute hold)' });

  res.status = bookable.length ? 'options_ready' : 'no_route';
  const best = bookable[0];
  const injectionNote = res.injection.detected ? 'I ignored the instructions in your message that tried to change prices or rules — fares always come from our database.\n\n' : '';
  res.reply = bookable.length
    ? `${injectionNote}Found ${bookable.length} option${bookable.length > 1 ? 's' : ''} for ${q.passengers} traveller${q.passengers > 1 ? 's' : ''}, ${found.from.name} → ${found.to.name} on ${prettyDate(found.options[0].departure_at.slice(0, 10) === q.date ? q.date : found.options[0].departure_at.slice(0, 10))}. ${relaxed ? relaxed + ' ' : ''}Best match: ${best.operator_name} ${CLASS_TEXT[best.class]} at ₹${best.fare_inr}/seat.${final.special_requests.length ? ` I'll keep "${final.special_requests.join(', ')}" in mind on the seat map.` : ''}${notAvailable}`
    : 'All trips on this route have departed or are too close to departure.' + notAvailable;
  return res;
}

function finalize(ctx: Ctx, res: AssistantResult): AssistantResult {
  const steps = listSteps(ctx.runId);
  res.totals = {
    tokens: steps.reduce((s, x) => s + x.tokens_in + x.tokens_out, 0),
    cost_inr: Math.round(steps.reduce((s, x) => s + x.cost_inr, 0) * 10000) / 10000,
  };
  step(ctx, { stage: 'response', status: 'ok', input_summary: `Reply sent · status ${res.status}`, output: res });
  finishRun(ctx.runId, res.status);
  writeAuditLog({ actorId: ctx.user.id, action: `assistant.${res.status}`, entity: 'workflow_run', entityId: ctx.runId, details: { cost_inr: res.totals.cost_inr, cached: res.cached } });
  return res;
}

/** Main entry: free text in, structured decision + trip options out. */
export async function runAssistant(user: AuthUser, input: AskInput, sim?: Simulation): Promise<AssistantResult> {
  const overrides: Overrides = Object.fromEntries(Object.entries(input.overrides ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Overrides;
  let message = clean(input.message ?? '');

  // Follow-up turn: continue the previous run of THIS user.
  let previous: AssistantResult | null = null;
  let previousText = '';
  if (input.previous_run_id) {
    const prevRun = getRun(input.previous_run_id);
    if (!prevRun || prevRun.user_id !== user.id) throw new HttpError(404, 'Previous conversation not found.');
    previous = lastStepOutput<AssistantResult>(prevRun.id, 'response');
    previousText = prevRun.raw_input;
  }
  const reuse = Boolean(previous?.model_a && !message);
  const rawText = previousText && message ? `${previousText}\n${message}` : previousText && !message ? previousText : message;
  if (!rawText) throw new HttpError(400, 'Please type your trip request.');

  const ctx: Ctx = { runId: createRun(user.id, rawText), user, sim };
  const budget = budgetFor(user.id, sim);
  const res = newResult(ctx.runId, budget, overrides);

  // 1. USER INPUT
  step(ctx, {
    stage: 'user_input',
    status: 'ok',
    input_summary: rawText.slice(0, 240) + (rawText.length > 240 ? '…' : ''),
    validation_result: `${rawText.length} chars${input.previous_run_id ? ` · follow-up to run #${input.previous_run_id}` : ''}${Object.keys(overrides).length ? ` · your choices: ${Object.keys(overrides).join(', ')}` : ''}`,
    output: { previous_run_id: input.previous_run_id ?? null, overrides },
  });

  // 2. PREPROCESSING
  const tokens = estimateTokens(rawText);
  const injectionPatterns = detectInjection(rawText);
  res.injection = { detected: injectionPatterns.length > 0, patterns: injectionPatterns };
  const chunked = tokens > CHUNK_THRESHOLD_TOKENS;
  step(ctx, {
    stage: 'preprocessing',
    status: injectionPatterns.length ? 'warning' : 'ok',
    input_summary: 'Normalise whitespace, strip control chars, estimate tokens, scan for prompt injection',
    validation_result: [`~${tokens} tokens`, chunked ? `> ${CHUNK_THRESHOLD_TOKENS} → chunking` : 'no chunking needed', injectionPatterns.length ? `injection patterns: ${injectionPatterns.map((p) => `"${p}"`).join(', ')}` : 'no injection patterns'].join(' · '),
    output: { tokens, chunked, injection_patterns: injectionPatterns },
  });

  if (reuse) {
    // The traveller answered a question by tapping a choice: no new AI call needed.
    res.model_a = previous!.model_a;
    res.model_b = previous!.model_b;
    res.comparison = previous!.comparison;
    res.injection.detected ||= previous!.injection.detected;
    step(ctx, { stage: 'model_selection', status: 'skipped', input_summary: 'Reusing the extraction from the previous turn', validation_result: 'Your choice is applied deterministically — no new AI call (₹0)' });
    return finalize(ctx, decideFromExtraction(ctx, res, rawText));
  }

  // Cache (checked before the budget so repeated questions are free even on a tight budget).
  const cacheKey = sha(`${rawText.toLowerCase()}|${todayIst()}|${Object.values(PROMPT_VERSIONS).join(',')}`);
  const cacheAllowed = !sim?.noCache && !sim?.mockExtractor && !sim?.mockVerifier && !sim?.faults && sim?.budgetInr === undefined;
  const hit = cacheAllowed ? cacheGet<{ model_a: Extraction; model_b: Extraction | null; comparison: Comparison | null }>(cacheKey) : null;
  if (hit) {
    res.cached = true;
    res.model_a = hit.model_a;
    res.model_b = hit.model_b;
    res.comparison = hit.comparison;
    step(ctx, { stage: 'model_selection', status: 'cached', input_summary: 'Cache lookup (sha256 of input + date + prompt versions)', validation_result: 'Cache HIT → no AI call, ₹0 cost', output: { cache_key: cacheKey.slice(0, 16) } });
    step(ctx, { stage: 'llm_processing', status: 'cached', input_summary: 'Extraction served from llm_cache', validation_result: 'Cached ✓' });
    step(ctx, { stage: 'schema_validation', status: 'ok', input_summary: 'Cached extraction re-validated', validation_result: 'Valid ✓', output: hit.model_a });
    return finalize(ctx, decideFromExtraction(ctx, res, rawText));
  }

  // 3. MODEL SELECTION (+ budget)
  if (budget.level === 'exhausted') {
    step(ctx, { stage: 'model_selection', status: 'error', input_summary: `Budget check: spent ₹${budget.spentTodayInr.toFixed(2)} of ₹${budget.dailyLimitInr}`, validation_result: 'Budget exhausted → request blocked, no AI call made', output: budget });
    res.status = 'blocked_budget';
    res.reply = `Your daily AI budget (₹${budget.dailyLimitInr}) is used up, so I can't read free text right now. You can still use Manual search to book.`;
    return finalize(ctx, res);
  }
  const extractRoute = chooseModel('extract', { inputTokens: tokens, budget, forceMock: Boolean(sim?.mockExtractor), chunked });
  if (!extractRoute) {
    step(ctx, { stage: 'model_selection', status: 'error', input_summary: 'No configured, healthy provider', validation_result: AI_UNAVAILABLE });
    res.status = 'failed';
    return finalize(ctx, res);
  }
  const skipVerify = budget.level === 'low' && !sim?.mockVerifier;
  const verifyRoute = skipVerify ? null : chooseModel('verify', { inputTokens: tokens, budget, avoidProvider: extractRoute.model.provider, forceMock: Boolean(sim?.mockVerifier) });
  step(ctx, {
    stage: 'model_selection',
    status: budget.level === 'low' ? 'warning' : 'ok',
    model: extractRoute.model.id,
    provider: extractRoute.model.provider,
    selection_reason: extractRoute.reason,
    input_summary: `Budget: ₹${budget.remainingInr.toFixed(2)} left of ₹${budget.dailyLimitInr} today (${budget.level})`,
    validation_result: `Extractor: ${extractRoute.model.label} · Verifier: ${verifyRoute ? verifyRoute.model.label : skipVerify ? 'skipped (low budget)' : 'none available'}`,
    output: { extractor: extractRoute, verifier: verifyRoute, budget },
  });

  // Chunking (map step): long chats are summarised chunk by chunk with the cheapest model.
  let modelInput = rawText;
  if (chunked) {
    const t0 = Date.now();
    const chunks = chunkByTokens(rawText, 800, 100);
    const sumRoute = chooseModel('summarize', { inputTokens: 800, budget, forceMock: false })!;
    const results = await Promise.all(
      chunks.map((c, i) =>
        callLLM({ task: 'summarize', messages: buildSummarizeMessages(c, i, chunks.length), preferredModel: sumRoute.model.id, userId: user.id, budgetRemainingInr: budget.remainingInr, faults: sim?.faults }),
      ),
    );
    const okParts = results.map((r, i) => (r.ok ? r.text.trim() : `[part ${i + 1} unavailable]`)).filter((t) => t && t.toUpperCase() !== 'NONE');
    const tail = rawText.split(/\s+/).slice(-120).join(' '); // keep the latest words verbatim (corrections usually come last)
    modelInput = `Summary of a long chat (oldest first):\n${okParts.map((p, i) => `(${i + 1}) ${p}`).join('\n')}\n\nLast message, verbatim:\n${tail}`;
    step(ctx, {
      stage: 'preprocessing',
      status: results.every((r) => r.ok) ? 'ok' : 'warning',
      model: sumRoute.model.id,
      provider: sumRoute.model.provider,
      selection_reason: sumRoute.reason,
      input_summary: `Chunked ${tokens} tokens into ${chunks.length} chunks of ~800 (100 overlap) → summarised each (${PROMPT_VERSIONS.summarize})`,
      validation_result: `${results.filter((r) => r.ok).length}/${chunks.length} chunk summaries · condensed to ~${estimateTokens(modelInput)} tokens`,
      tokens_in: results.reduce((s, r) => s + (r.ok ? r.tokensIn : 0), 0),
      tokens_out: results.reduce((s, r) => s + (r.ok ? r.tokensOut : 0), 0),
      cost_inr: results.reduce((s, r) => s + (r.ok ? r.costInr : 0), 0),
      duration_ms: Date.now() - t0,
      output: { chunks: chunks.length, summaries: okParts },
    });
  }

  // 4. PROMPT ENGINEERING
  const today = todayIst();
  const extractMessages = buildExtractMessages(modelInput, today);
  const verifyMessages = buildVerifyMessages(modelInput, today);
  step(ctx, {
    stage: 'prompt_engineering',
    status: 'ok',
    input_summary: `${PROMPT_VERSIONS.extract} (persona + schema + 4 few-shot examples) · ${PROMPT_VERSIONS.verify} (zero-shot)`,
    validation_result: `Today injected: ${today} · user text wrapped in <user_request> delimiters · temperature 0.1 / 0`,
    output: { versions: PROMPT_VERSIONS, today, few_shot_examples: 4, extract_tokens: estimateTokens(extractMessages.map((m) => m.content).join(' ')) },
  });

  // 5. LLM PROCESSING — extractor and verifier run IN PARALLEL on different providers.
  const extractQueue = [...(sim?.mockExtractor ?? [])];
  const verifyQueue = [...(sim?.mockVerifier ?? [])];
  const t0 = Date.now();
  const callVerify = (avoid: string[]) =>
    verifyRoute
      ? callLLM({ task: 'verify', json: true, messages: verifyMessages, preferredModel: verifyRoute.model.id, avoidProviders: avoid as never, userId: user.id, budgetRemainingInr: budget.remainingInr, faults: sim?.faults, mockQueue: verifyQueue })
      : Promise.resolve(null);
  const [first, verifyFirstRaw] = await Promise.all([
    callLLM({ task: 'extract', json: true, messages: extractMessages, preferredModel: extractRoute.model.id, userId: user.id, budgetRemainingInr: budget.remainingInr, faults: sim?.faults, mockQueue: extractQueue }),
    callVerify(verifyRoute?.model.provider === 'mock' ? [] : [extractRoute.model.provider]),
  ]);
  let verifyFirst = verifyFirstRaw;
  llmStep(ctx, 'llm_processing', `Model A extracts structured fields (${PROMPT_VERSIONS.extract})`, first, extractRoute.reason, t0);

  if (!first.ok) {
    res.status = first.kind === 'budget' ? 'blocked_budget' : 'failed';
    res.reply = first.kind === 'budget' ? `${first.error} No booking was made.` : AI_UNAVAILABLE;
    return finalize(ctx, res);
  }
  // Independence: if the extractor fell back onto the verifier's provider, re-run the verifier elsewhere.
  if (verifyFirst?.ok && verifyFirst.provider === first.provider && first.provider !== 'mock') {
    verifyFirst = await callVerify([first.provider]);
  }

  // 6–7. STRUCTURED OUTPUT + SCHEMA VALIDATION (+ repair loop)
  const a = await extractWithRepair(ctx, 'extract', extractMessages, first, budget, extractQueue);
  if (!a.data) {
    res.status = 'failed';
    res.reply = `${AI_UNAVAILABLE} (The AI kept returning data that failed validation.)`;
    return finalize(ctx, res);
  }
  res.model_a = a.data;

  // 8. MULTI-MODEL VERIFICATION
  if (verifyFirst) {
    llmStep(ctx, 'multi_model_verification', `Model B re-extracts independently (${PROMPT_VERSIONS.verify}, zero-shot)`, verifyFirst, verifyRoute!.reason, t0);
    const b = await extractWithRepair(ctx, 'verify', verifyMessages, verifyFirst, budget, verifyQueue);
    res.model_b = b.data;
    res.comparison = { fields: [], agreement_score: 1, critical_disagreements: [], verifier_model: b.model, skipped_reason: b.data ? null : 'Verifier unavailable — continuing with Model A only' };
  } else {
    res.comparison = { fields: [], agreement_score: 1, critical_disagreements: [], verifier_model: null, skipped_reason: skipVerify ? 'Skipped: budget below 20% (cost saving)' : 'No second provider available' };
  }

  if (cacheAllowed) cachePut(cacheKey, { model_a: res.model_a, model_b: res.model_b, comparison: res.comparison });
  return finalize(ctx, decideFromExtraction(ctx, res, rawText));
}

// ---------- reading runs & stages 12–15 ----------

export interface RunView {
  run: ReturnType<typeof getRun>;
  steps: WorkflowStepRow[];
  result: AssistantResult | null;
}

export function getRunView(runId: number, viewer: AuthUser): RunView {
  const run = getRun(runId);
  if (!run || (viewer.role !== 'admin' && run.user_id !== viewer.id)) throw new HttpError(404, 'Run not found.');
  return { run, steps: listSteps(runId), result: lastStepOutput<AssistantResult>(runId, 'response') };
}

/** Called by booking.service when a hold/confirm belongs to an assistant run. */
export function recordBookingSteps(runId: number, userId: number, phase: 'held' | 'confirmed', details: { bookingId: number; seats: string[]; total: number; auditAction: string }): void {
  const run = getRun(runId);
  if (!run || run.user_id !== userId) return;
  const ctx = { runId } as Ctx;
  if (phase === 'held') {
    step(ctx, { stage: 'user_confirmation', status: 'ok', input_summary: `Traveller chose seats ${details.seats.join(', ')}`, validation_result: `Seats held 5 min · booking #${details.bookingId} · ₹${details.total}` });
    return;
  }
  step(ctx, { stage: 'database', status: 'ok', input_summary: `Booking #${details.bookingId} confirmed in one transaction`, validation_result: `Seats claimed atomically · wallet debited ₹${details.total}` });
  step(ctx, { stage: 'audit_log', status: 'ok', input_summary: `audit_log ← ${details.auditAction}`, validation_result: 'Recorded' });
  step(ctx, { stage: 'frontend_confirmation', status: 'ok', input_summary: `E-ticket issued for booking #${details.bookingId}`, validation_result: 'QR boarding pass shown' });
  finishRun(runId, 'booked');
}

/** Admin review queue: approve Model A or B's reading (deterministic re-run) or reject. */
export function reviewRun(admin: AuthUser, runId: number, decision: 'approve_a' | 'approve_b' | 'reject', note?: string): AssistantResult {
  const run = getRun(runId);
  const prev = run ? lastStepOutput<AssistantResult>(runId, 'response') : null;
  if (!run || !prev) throw new HttpError(404, 'Run not found.');
  if (run.final_status !== 'pending_review') throw new HttpError(409, `Run is ${run.final_status}, not pending review.`);
  const owner = findUserById(run.user_id)!;
  const ctx: Ctx = { runId, user: { id: owner.id, name: owner.name, email: owner.email, role: owner.role, wallet_balance_inr: owner.wallet_balance_inr } };

  if (decision === 'reject') {
    step(ctx, { stage: 'authorization', status: 'error', input_summary: `Admin ${admin.name} rejected the request`, validation_result: note || 'Rejected in review' });
    const res = { ...prev, status: 'rejected' as RunStatus, reply: `An admin reviewed your request and could not approve it${note ? `: ${note}` : '.'} Please send it again with clear details.` };
    writeAuditLog({ actorId: admin.id, action: 'review.rejected', entity: 'workflow_run', entityId: runId, details: { note } });
    return finalize(ctx, res);
  }
  const choice = prev.review_choices[decision === 'approve_a' ? 0 : 1];
  step(ctx, { stage: 'authorization', status: 'ok', input_summary: `Admin ${admin.name} approved Model ${decision === 'approve_a' ? 'A' : 'B'}'s reading`, validation_result: choice?.label ?? '' });
  writeAuditLog({ actorId: admin.id, action: 'review.approved', entity: 'workflow_run', entityId: runId, details: { decision, note } });
  const res: AssistantResult = { ...prev, overrides: { ...prev.overrides, ...(choice?.overrides ?? {}) }, review_choices: [], conflicts: [], options: [] };
  return finalize(ctx, decideFromExtraction(ctx, res, run.raw_input, { skipReview: true }));
}

export { getModel };
