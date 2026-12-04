/**
 * Model catalogue: price table (approximate, INR per 1K tokens) and per-task sampling settings.
 * Prices are converted from the providers' USD-per-million list prices at ₹88 per USD.
 */
import { config } from './index';
import type { LLMTask, ProviderName, RealProvider } from '../llm/types';

export interface ModelInfo {
  id: string;
  provider: ProviderName;
  label: string;
  inputInrPer1k: number;
  outputInrPer1k: number;
  tier: 'standard' | 'cheap' | 'test';
}

const USD_TO_INR = 88;
const perK = (usdPerMillion: number) => (usdPerMillion * USD_TO_INR) / 1000;

export const MODEL_CATALOG: ModelInfo[] = [
  { id: config.llm.models.gemini, provider: 'gemini', label: 'Gemini 2.5 Flash', inputInrPer1k: perK(0.3), outputInrPer1k: perK(2.5), tier: 'standard' },
  { id: config.llm.models.groq, provider: 'groq', label: 'Qwen3 27B · Groq (open-weight)', inputInrPer1k: perK(0.29), outputInrPer1k: perK(0.59), tier: 'standard' },
  { id: config.llm.models.openrouter, provider: 'openrouter', label: 'Llama 3.1 8B · OpenRouter (open-weight)', inputInrPer1k: perK(0.05), outputInrPer1k: perK(0.08), tier: 'cheap' },
  { id: 'mock-model', provider: 'mock', label: 'Mock provider (tests only)', inputInrPer1k: 0, outputInrPer1k: 0, tier: 'test' },
];

/** Fallback order when the chosen model fails. */
export const FALLBACK_ORDER: RealProvider[] = ['gemini', 'groq', 'openrouter'];

/**
 * Sampling settings per task.
 * Extraction/verification/repair use low temperature: we want the SAME answer every time,
 * not creativity. Summaries get a little more freedom and a smaller output limit.
 */
export const TASK_SETTINGS: Record<LLMTask, { temperature: number; maxTokens: number; topP: number }> = {
  extract: { temperature: 0.1, maxTokens: 700, topP: 0.9 },
  verify: { temperature: 0, maxTokens: 700, topP: 1 },
  repair: { temperature: 0, maxTokens: 700, topP: 1 },
  summarize: { temperature: 0.2, maxTokens: 300, topP: 0.9 },
};

export function getModel(id: string): ModelInfo {
  return MODEL_CATALOG.find((m) => m.id === id) ?? MODEL_CATALOG[0];
}

export function defaultModelFor(provider: RealProvider): ModelInfo {
  return MODEL_CATALOG.find((m) => m.provider === provider)!;
}

export function costInr(model: ModelInfo, tokensIn: number, tokensOut: number): number {
  return (tokensIn / 1000) * model.inputInrPer1k + (tokensOut / 1000) * model.outputInrPer1k;
}
