/** Google Gemini adapter (REST generateContent). The key goes in a header, never in the URL. */
import { config } from '../../config';
import { LLMError, requestJson } from '../errors';
import type { ProviderAdapter } from '../types';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const headers = () => ({ 'x-goog-api-key': config.llm.keys.gemini });

export const geminiAdapter: ProviderAdapter = {
  name: 'gemini',
  isConfigured: () => Boolean(config.llm.keys.gemini),

  async call(req) {
    // Gemini takes the system prompt separately and calls the assistant role "model".
    const system = req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const contents = req.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));

    const generationConfig: Record<string, unknown> = {
      temperature: req.temperature,
      topP: req.topP,
      maxOutputTokens: req.maxTokens,
      ...(req.json ? { responseMimeType: 'application/json' } : {}),
    };
    // Extraction does not need "thinking" tokens: switching them off is faster and cheaper.
    if (req.model.startsWith('gemini-2.5')) generationConfig.thinkingConfig = { thinkingBudget: 0 };

    const data = await requestJson(
      `${BASE}/models/${req.model}:generateContent`,
      { method: 'POST', headers: headers(), body: { systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents, generationConfig } },
      req.timeoutMs,
    );

    const candidate = data.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .filter((p: { thought?: boolean }) => !p.thought)
      .map((p: { text?: string }) => p.text ?? '')
      .join('');
    if (!text) {
      throw new LLMError('invalid_response', `Empty reply (finishReason: ${candidate?.finishReason ?? data.promptFeedback?.blockReason ?? 'unknown'})`);
    }
    const usage = data.usageMetadata ?? {};
    return {
      text,
      tokensIn: usage.promptTokenCount ?? null,
      tokensOut: usage.candidatesTokenCount != null ? usage.candidatesTokenCount + (usage.thoughtsTokenCount ?? 0) : null,
    };
  },

  async ping() {
    await requestJson(`${BASE}/models?pageSize=1`, { method: 'GET', headers: headers() }, 6000);
  },
};
