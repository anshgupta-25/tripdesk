import { migrate } from '../db';
import { callLLM, pingProviders } from '../llm/gateway';
import { MODEL_CATALOG } from '../config/models';
(async () => {
  migrate();
  console.log(await pingProviders());
  for (const m of MODEL_CATALOG.filter((x) => x.provider !== 'mock')) {
    const r = await callLLM({ task: 'extract', json: true, preferredModel: m.id, avoidProviders: ['gemini','groq','openrouter'].filter((p) => p !== m.provider) as any, userId: null, messages: [{ role: 'system', content: 'Reply with JSON {"city": string}' }, { role: 'user', content: 'Capital of India?' }] });
    console.log(m.provider, r.ok ? { text: r.text.slice(0, 80), tin: r.tokensIn, tout: r.tokensOut, cost: r.costInr, ms: r.latencyMs } : r);
  }
})();
