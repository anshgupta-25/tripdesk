/** Types + labels for the AI assistant (mirrors server/src/orchestrator/pipeline.ts). */
import type { TripOption } from './types';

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
  | 'booked'
  | 'approved';

export interface Extraction {
  from_city: string | null;
  to_city: string | null;
  travel_date: string | null;
  time_preference: string;
  mode: string;
  class_preference: string;
  passenger_count: number | null;
  passengers: { name: string; age: number | null; gender: 'M' | 'F' | 'O' | null }[];
  max_fare_per_seat_inr: number | null;
  special_requests: string[];
  missing_fields: string[];
  conflicts: string[];
  unsupported_requests: string[];
  injection_detected: boolean;
  confidence: number;
}

export type Overrides = Partial<Pick<Extraction, 'from_city' | 'to_city' | 'travel_date' | 'passenger_count' | 'mode' | 'class_preference' | 'time_preference'>>;

export interface Comparison {
  fields: { field: string; model_a: unknown; model_b: unknown; agree: boolean; critical: boolean; resolution: string }[];
  agreement_score: number;
  critical_disagreements: string[];
  verifier_model: string | null;
  skipped_reason: string | null;
}

export interface Conflict {
  field: string;
  message: string;
  choices: { label: string; overrides: Overrides }[];
}

export interface BudgetState {
  dailyLimitInr: number;
  spentTodayInr: number;
  remainingInr: number;
  level: 'normal' | 'low' | 'exhausted';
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

export interface WorkflowStep {
  id: number;
  step_order: number;
  stage: string;
  status: 'ok' | 'warning' | 'error' | 'skipped' | 'pending' | 'cached';
  model: string | null;
  provider: string | null;
  selection_reason: string | null;
  input_summary: string | null;
  output_json: string | null;
  validation_result: string | null;
  error: string | null;
  tokens_in: number;
  tokens_out: number;
  cost_inr: number;
  duration_ms: number;
}

export interface WorkflowRun {
  id: number;
  user_id: number;
  user_name?: string;
  raw_input: string;
  final_status: RunStatus | null;
  total_tokens: number;
  total_cost_inr: number;
  created_at: string;
}

/** The 15 pipeline stages, in order (plus "response", hidden in the timeline). */
export const STAGES: { key: string; label: string; short: string }[] = [
  { key: 'user_input', label: 'User input', short: 'Input' },
  { key: 'preprocessing', label: 'Preprocessing', short: 'Clean' },
  { key: 'model_selection', label: 'Model selection', short: 'Route' },
  { key: 'prompt_engineering', label: 'Prompt engineering', short: 'Prompt' },
  { key: 'llm_processing', label: 'LLM processing', short: 'LLM' },
  { key: 'structured_output', label: 'Structured output', short: 'JSON' },
  { key: 'schema_validation', label: 'Schema validation', short: 'Zod' },
  { key: 'multi_model_verification', label: 'Multi-model verification', short: 'Verify' },
  { key: 'route_matching', label: 'Route matching (DB)', short: 'DB' },
  { key: 'business_rules', label: 'Business rules', short: 'Rules' },
  { key: 'authorization', label: 'Authorization', short: 'Auth' },
  { key: 'user_confirmation', label: 'User confirmation', short: 'You' },
  { key: 'database', label: 'Database / booking', short: 'Book' },
  { key: 'audit_log', label: 'Audit log', short: 'Audit' },
  { key: 'frontend_confirmation', label: 'Frontend confirmation', short: 'Ticket' },
];

export const stageLabel = (key: string) => STAGES.find((s) => s.key === key)?.label ?? key.replace(/_/g, ' ');

export const STATUS_META: Record<string, { label: string; tone: string }> = {
  options_ready: { label: 'Trips found', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/30' },
  booked: { label: 'Booked', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/30' },
  needs_clarification: { label: 'Needs details', tone: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/30' },
  conflict_detected: { label: 'Conflict', tone: 'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/30' },
  pending_review: { label: 'Pending review', tone: 'bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-400/10 dark:text-violet-300 dark:ring-violet-400/30' },
  no_route: { label: 'No route', tone: 'bg-slate-100 text-slate-700 ring-slate-500/20 dark:bg-white/5 dark:text-slate-300 dark:ring-white/15' },
  unsupported: { label: 'Not available', tone: 'bg-slate-100 text-slate-700 ring-slate-500/20 dark:bg-white/5 dark:text-slate-300 dark:ring-white/15' },
  rejected: { label: 'Rejected', tone: 'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-400/10 dark:text-rose-300 dark:ring-rose-400/30' },
  failed: { label: 'Failed', tone: 'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-400/10 dark:text-rose-300 dark:ring-rose-400/30' },
  blocked_budget: { label: 'Budget blocked', tone: 'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-400/10 dark:text-rose-300 dark:ring-rose-400/30' },
};

export const PROVIDER_LABEL: Record<string, string> = { gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', mock: 'Mock' };

export const formatCost = (inr: number) => (inr === 0 ? '₹0' : inr < 0.01 ? `₹${inr.toFixed(4)}` : `₹${inr.toFixed(3)}`);
