/**
 * THE single entry point for every LLM call in TripDesk.
 *
 *   callLLM(request)
 *     -> preferred model, then fallback chain (gemini -> groq -> openrouter), skipping
 *        avoided providers, unconfigured/unhealthy ones and models too expensive for the budget
 *     -> per provider: up to 2 retries with exponential backoff (500ms, 1000ms) on
 *        timeout / 429 / 5xx / network. 401/403 are NOT retried (a bad key will not fix itself).
 *     -> every attempt is written to ai_usage (tokens, ₹ cost, latency, error)
 *     -> all failed: { ok:false, error: "AI service unavailable — no booking was made." }
 */
import { config } from '../config';
import { costInr, FALLBACK_ORDER, getModel, MODEL_CATALOG, TASK_SETTINGS, type ModelInfo } from '../config/models';
import { insertAiUsage } from '../db';
import { getAdapter } from './adapters';
import { LLMError, simulatedError } from './errors';
import { isHealthy, recordFailure, recordSuccess } from './health';
import { estimateMessagesTokens, estimateTokens } from './tokens';
import type { AttemptLog, CallLLMRequest, LLMResult } from './types';

export const AI_UNAVAILABLE = 'AI service unavailable — no booking was made.';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function candidateModels(req: CallLLMRequest): ModelInfo[] {
  const preferred = getModel(req.preferredModel);
  if (preferred.provider === 'mock') return [preferred];
  const rest = FALLBACK_ORDER.filter((p) => p !== preferred.provider).map((p) => MODEL_CATALOG.find((m) => m.provider === p)!);
  return [preferred, ...rest].filter((m) => !req.avoidProviders?.includes(m.provider));
}

export async function callLLM(req: CallLLMRequest): Promise<LLMResult> {
  const settings = TASK_SETTINGS[req.task];
  const temperature = req.temperature ?? settings.temperature;
  const maxTokens = req.maxTokens ?? settings.maxTokens;
  const topP = req.topP ?? settings.topP;
  const estIn = estimateMessagesTokens(req.messages);
  const attempts: AttemptLog[] = [];
  let budgetSkips = 0;
  const candidates = candidateModels(req);
  const started = Date.now();

  for (const [index, model] of candidates.entries()) {
    const adapter = getAdapter(model.provider);
    const skip = (message: string) =>
      attempts.push({ provider: model.provider, model: model.id, attempt: 0, outcome: 'skipped', message, simulated: false, willRetry: false, latencyMs: 0 });

    if (!adapter.isConfigured()) {
      skip('No API key configured');
      continue;
    }
    if (model.provider !== 'mock' && !isHealthy(model.provider) && !req.faults?.[model.provider]) {
      skip('Provider marked unhealthy (3+ failures in 2 min)');
      continue;
    }
    // Pre-call cost estimate: skip a model that could not be paid for.
    const estCost = costInr(model, estIn, maxTokens);
    if (req.budgetRemainingInr !== undefined && estCost > req.budgetRemainingInr) {
      budgetSkips++;
      skip(`Estimated ₹${estCost.toFixed(4)} exceeds remaining budget ₹${req.budgetRemainingInr.toFixed(4)}`);
      continue;
    }

    for (let attempt = 1; attempt <= config.llm.maxRetries + 1; attempt++) {
      const t0 = Date.now();
      try {
        const fault = req.faults?.[model.provider];
        if (fault) {
          await sleep(fault === 'timeout' ? 150 : 30); // keep tests fast; the error is identical to a real one
          throw simulatedError(fault);
        }
        const res = await adapter.call({
          model: model.id,
          messages: req.messages,
          temperature,
          maxTokens,
          topP,
          json: Boolean(req.json),
          timeoutMs: config.llm.timeoutMs,
          mockQueue: req.mockQueue ?? [],
        });
        const usageEstimated = res.tokensIn == null || res.tokensOut == null;
        const tokensIn = res.tokensIn ?? estIn;
        const tokensOut = res.tokensOut ?? estimateTokens(res.text);
        const cost = costInr(model, tokensIn, tokensOut);
        const latencyMs = Date.now() - t0;
        attempts.push({ provider: model.provider, model: model.id, attempt, outcome: 'success', simulated: false, willRetry: false, latencyMs });
        insertAiUsage({ user_id: req.userId, provider: model.provider, model: model.id, task: req.task, attempt, success: true, error: null, tokens_in: tokensIn, tokens_out: tokensOut, cost_inr: cost, latency_ms: latencyMs });
        if (model.provider !== 'mock') recordSuccess(model.provider);
        return { ok: true, text: res.text, provider: model.provider, model: model.id, tokensIn, tokensOut, usageEstimated, costInr: cost, latencyMs: Date.now() - started, fallbackUsed: index > 0, attempts };
      } catch (raw) {
        const err = raw instanceof LLMError ? raw : new LLMError('network', (raw as Error).message);
        const willRetry = err.retryable && attempt <= config.llm.maxRetries;
        const latencyMs = Date.now() - t0;
        attempts.push({ provider: model.provider, model: model.id, attempt, outcome: 'error', errorKind: err.kind, message: err.message, simulated: err.simulated, willRetry, latencyMs });
        insertAiUsage({ user_id: req.userId, provider: model.provider, model: model.id, task: req.task, attempt, success: false, error: `${err.kind}: ${err.message}`.slice(0, 300), tokens_in: 0, tokens_out: 0, cost_inr: 0, latency_ms: latencyMs });
        // Rate limits are temporary quota, not an outage: they do not mark the provider unhealthy.
        if (!err.simulated && model.provider !== 'mock' && err.kind !== 'rate_limit') recordFailure(model.provider);
        console.warn(`[llm] ${model.provider} attempt ${attempt} failed: ${err.kind} — ${err.message}`);
        if (!willRetry) break;
        // Exponential backoff: 500ms, 1000ms (or the provider's Retry-After, capped). Shorter for simulated faults.
        const backoff = err.simulated ? 50 * 2 ** (attempt - 1) : (err.retryAfterMs ?? 500 * 2 ** (attempt - 1));
        await sleep(backoff);
      }
    }
  }

  const allBudget = budgetSkips > 0 && attempts.every((a) => a.outcome === 'skipped');
  return {
    ok: false,
    kind: allBudget ? 'budget' : 'unavailable',
    error: allBudget ? 'Daily AI budget reached — please try again tomorrow or use manual search.' : AI_UNAVAILABLE,
    attempts,
  };
}

/** Live key check for /api/health?deep=1 — lists models, spends no tokens. */
export async function pingProviders() {
  const out: Record<string, { status: 'ok' | 'error' | 'not_configured'; model: string; latencyMs?: number; error?: string }> = {};
  await Promise.all(
    FALLBACK_ORDER.map(async (p) => {
      const adapter = getAdapter(p);
      const model = MODEL_CATALOG.find((m) => m.provider === p)!.id;
      if (!adapter.isConfigured()) return void (out[p] = { status: 'not_configured', model });
      const t0 = Date.now();
      try {
        await adapter.ping();
        out[p] = { status: 'ok', model, latencyMs: Date.now() - t0 };
      } catch (e) {
        out[p] = { status: 'error', model, latencyMs: Date.now() - t0, error: (e as Error).message };
      }
    }),
  );
  return out;
}
