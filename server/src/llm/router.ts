/**
 * Model router: picks a model per task and records WHY (shown in the workflow timeline).
 *
 *  extract   -> Gemini 2.5 Flash (best structured-JSON quality per rupee); long input is chunked first
 *  verify    -> a model from a DIFFERENT provider than the extractor (independent second opinion)
 *  summarize -> cheapest model (low-stakes text)
 *  low budget-> cheapest model for everything
 *  unhealthy -> skip a provider that failed 3+ times in 2 minutes
 */
import { defaultModelFor, FALLBACK_ORDER, MODEL_CATALOG, type ModelInfo } from '../config/models';
import { getAdapter } from './adapters';
import type { BudgetState } from './budget';
import { isHealthy } from './health';
import type { LLMTask, ProviderName, RealProvider } from './types';

export interface RouteDecision {
  model: ModelInfo;
  reason: string;
}

export interface RouteContext {
  inputTokens: number;
  budget: BudgetState;
  avoidProvider?: ProviderName;
  forceMock?: boolean;
  chunked?: boolean;
}

const usable = (p: RealProvider) => getAdapter(p).isConfigured() && isHealthy(p);

export function chooseModel(task: LLMTask, ctx: RouteContext): RouteDecision | null {
  if (ctx.forceMock) {
    return { model: MODEL_CATALOG.find((m) => m.provider === 'mock')!, reason: 'Evaluation test → scripted mock provider (no cost)' };
  }
  const healthy = FALLBACK_ORDER.filter(usable).filter((p) => p !== ctx.avoidProvider);
  const skipped = FALLBACK_ORDER.filter((p) => !usable(p)).map((p) => `${p} unavailable`);
  const note = skipped.length ? ` (${skipped.join(', ')})` : '';
  if (!healthy.length) return null;

  const cheapest = healthy.includes('openrouter') ? 'openrouter' : healthy[healthy.length - 1];

  if (ctx.budget.level === 'low') {
    const left = ctx.budget.remainingInr.toFixed(2);
    return { model: defaultModelFor(cheapest), reason: `Budget low (₹${left} left, < 20%) → cheapest model ${defaultModelFor(cheapest).label}${note}` };
  }
  if (task === 'summarize') {
    return { model: defaultModelFor(cheapest), reason: `Summary is low-stakes → cheapest model ${defaultModelFor(cheapest).label}${note}` };
  }
  if (task === 'verify') {
    // Independent second opinion: prefer Groq; if the extractor WAS Groq, use OpenRouter / Gemini.
    const pick = (['groq', 'openrouter', 'gemini'] as RealProvider[]).find((p) => healthy.includes(p))!;
    return { model: defaultModelFor(pick), reason: `Verifier must differ from extractor (${ctx.avoidProvider ?? 'n/a'}) → ${defaultModelFor(pick).label}${note}` };
  }
  // extract / repair
  const pick = healthy[0];
  const size = ctx.chunked
    ? `Long input (${ctx.inputTokens} tokens, chunked)`
    : `Short input (${ctx.inputTokens} tokens)`;
  return { model: defaultModelFor(pick), reason: `${size} + normal budget → ${defaultModelFor(pick).label}${note}` };
}
