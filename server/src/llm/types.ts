/**
 * Types for the LLM gateway. Every provider sits behind the same interface, so the
 * rest of the app never knows (or cares) which company answered.
 */

export const PROVIDERS = ['gemini', 'groq', 'openrouter', 'mock'] as const;
export type ProviderName = (typeof PROVIDERS)[number];
export type RealProvider = Exclude<ProviderName, 'mock'>;

/** What a call is FOR — each task has its own temperature / max_tokens / top_p. */
export const LLM_TASKS = ['extract', 'verify', 'summarize', 'repair'] as const;
export type LLMTask = (typeof LLM_TASKS)[number];

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Failures we can inject on purpose (Evaluation Lab only — never from the public API). */
export type SimulatedFault = 'timeout' | 'rate_limit' | 'invalid_key' | 'server_error';

export interface Simulation {
  faults?: Partial<Record<ProviderName, SimulatedFault>>;
  /** Extractor uses the mock provider with these scripted replies (first reply, then repairs). */
  mockExtractor?: string[];
  /** Verifier uses the mock provider with these scripted replies. */
  mockVerifier?: string[];
  /** Override the per-user daily budget / amount already spent (budget test). */
  budgetInr?: number;
  spentInr?: number;
  noCache?: boolean;
}

export interface CallLLMRequest {
  task: LLMTask;
  messages: LLMMessage[];
  /** Ask the provider for JSON output (JSON mode). Validation happens in schemas/. */
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  /** Model the router chose; the gateway falls back to other providers if it fails. */
  preferredModel: string;
  /** Providers that must NOT be used (the verifier must differ from the extractor). */
  avoidProviders?: ProviderName[];
  /** Money left in the budget; models whose estimated cost exceeds it are skipped. */
  budgetRemainingInr?: number;
  userId: number | null;
  faults?: Simulation['faults'];
  /** Shared queue the mock provider pops scripted replies from. */
  mockQueue?: string[];
}

export interface AdapterRequest {
  model: string;
  messages: LLMMessage[];
  temperature: number;
  maxTokens: number;
  topP: number;
  json: boolean;
  timeoutMs: number;
  mockQueue: string[];
}

export interface AdapterResponse {
  text: string;
  /** null when the provider did not report usage — the gateway then estimates (chars / 4). */
  tokensIn: number | null;
  tokensOut: number | null;
}

export interface ProviderAdapter {
  name: ProviderName;
  isConfigured(): boolean;
  call(req: AdapterRequest): Promise<AdapterResponse>;
  /** Cheap key/reachability check (lists models; uses no tokens). */
  ping(): Promise<void>;
}

/** One row per attempt — shown in the UI timeline and inspected by evaluation tests. */
export interface AttemptLog {
  provider: ProviderName;
  model: string;
  attempt: number; // 1-based, per provider
  outcome: 'success' | 'error' | 'skipped';
  errorKind?: string;
  message?: string;
  simulated: boolean;
  willRetry: boolean;
  latencyMs: number;
}

export interface LLMSuccess {
  ok: true;
  text: string;
  provider: ProviderName;
  model: string;
  tokensIn: number;
  tokensOut: number;
  usageEstimated: boolean;
  costInr: number;
  latencyMs: number;
  fallbackUsed: boolean;
  attempts: AttemptLog[];
}

export interface LLMFailure {
  ok: false;
  error: string; // safe, user-facing
  kind: 'unavailable' | 'budget';
  attempts: AttemptLog[];
}

export type LLMResult = LLMSuccess | LLMFailure;
