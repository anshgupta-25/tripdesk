/**
 * Groq and OpenRouter both speak the OpenAI "chat completions" format, so one adapter
 * factory serves both — only the base URL, key and headers differ.
 */
import { LLMError, requestJson } from '../errors';
import type { ProviderAdapter, ProviderName } from '../types';

export function createOpenAICompatibleAdapter(opts: {
  name: ProviderName;
  baseUrl: string;
  apiKey: () => string;
  extraHeaders?: Record<string, string>;
}): ProviderAdapter {
  const headers = () => ({ Authorization: `Bearer ${opts.apiKey()}`, ...opts.extraHeaders });

  return {
    name: opts.name,
    isConfigured: () => Boolean(opts.apiKey()),

    async call(req) {
      const data = await requestJson(
        `${opts.baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: headers(),
          body: {
            model: req.model,
            messages: req.messages,
            temperature: req.temperature,
            top_p: req.topP,
            max_tokens: req.maxTokens,
            ...(req.json ? { response_format: { type: 'json_object' } } : {}),
          },
        },
        req.timeoutMs,
      );
      const raw: string = data.choices?.[0]?.message?.content ?? '';
      // Some open-weight models wrap hidden reasoning in <think>…</think>; drop it.
      const text = raw.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (!text) throw new LLMError('invalid_response', `Empty reply (finish_reason: ${data.choices?.[0]?.finish_reason ?? 'unknown'})`);
      return { text, tokensIn: data.usage?.prompt_tokens ?? null, tokensOut: data.usage?.completion_tokens ?? null };
    },

    async ping() {
      await requestJson(`${opts.baseUrl}/models`, { method: 'GET', headers: headers() }, 6000);
    },
  };
}
