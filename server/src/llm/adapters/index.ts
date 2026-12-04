import { config } from '../../config';
import { LLMError } from '../errors';
import type { ProviderAdapter, ProviderName } from '../types';
import { geminiAdapter } from './gemini';
import { createOpenAICompatibleAdapter } from './openaiCompatible';

const groqAdapter = createOpenAICompatibleAdapter({
  name: 'groq',
  baseUrl: 'https://api.groq.com/openai/v1',
  apiKey: () => config.llm.keys.groq,
});

const openRouterAdapter = createOpenAICompatibleAdapter({
  name: 'openrouter',
  baseUrl: 'https://openrouter.ai/api/v1',
  apiKey: () => config.llm.keys.openrouter,
  extraHeaders: { 'X-Title': 'TripDesk' },
});

/** Scripted replies for evaluation tests (malformed JSON, disagreeing verifier…). Costs nothing. */
const mockAdapter: ProviderAdapter = {
  name: 'mock',
  isConfigured: () => true,
  async call(req) {
    await new Promise((r) => setTimeout(r, 40));
    const reply = req.mockQueue.shift();
    if (reply === undefined) throw new LLMError('invalid_response', 'Mock provider has no scripted reply left');
    return { text: reply, tokensIn: null, tokensOut: null };
  },
  async ping() {},
};

const ADAPTERS: Record<ProviderName, ProviderAdapter> = {
  gemini: geminiAdapter,
  groq: groqAdapter,
  openrouter: openRouterAdapter,
  mock: mockAdapter,
};

export const getAdapter = (provider: ProviderName) => ADAPTERS[provider];
