/**
 * Error handling for provider calls: one LLMError type with a "kind" that decides
 * whether the gateway retries (429 / 5xx / timeout / network) or falls back at once (401, 400…).
 */
import type { SimulatedFault } from './types';

export type LLMErrorKind = 'timeout' | 'rate_limit' | 'auth' | 'server' | 'network' | 'bad_request' | 'not_found' | 'invalid_response';

const RETRYABLE: LLMErrorKind[] = ['timeout', 'rate_limit', 'server', 'network'];

export class LLMError extends Error {
  constructor(
    public readonly kind: LLMErrorKind,
    message: string,
    public readonly status?: number,
    public readonly retryAfterMs?: number,
    public readonly simulated = false,
  ) {
    super(message);
  }
  get retryable(): boolean {
    return RETRYABLE.includes(this.kind);
  }
}

export function errorFromStatus(status: number, body: string, retryAfter: string | null): LLMError {
  const snippet = body.replace(/\s+/g, ' ').slice(0, 160);
  if (status === 401 || status === 403) return new LLMError('auth', `Invalid or unauthorised API key (HTTP ${status}) — not retried`, status);
  if (status === 429) {
    const wait = retryAfter ? Math.min(Number(retryAfter) * 1000 || 0, 4000) : undefined;
    return new LLMError('rate_limit', 'Rate limited by provider (HTTP 429)', status, wait);
  }
  if (status === 408) return new LLMError('timeout', 'Provider timed out (HTTP 408)', status);
  if (status === 404) return new LLMError('not_found', `Model not found (HTTP 404): ${snippet}`, status);
  if (status >= 500) return new LLMError('server', `Provider error (HTTP ${status})`, status);
  return new LLMError('bad_request', `Request rejected (HTTP ${status}): ${snippet}`, status);
}

/** fetch() with a hard timeout (AbortController) and error mapping. */
export async function requestJson(
  url: string,
  init: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: unknown },
  timeoutMs: number,
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: init.method,
      headers: { 'Content-Type': 'application/json', ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw errorFromStatus(res.status, text, res.headers.get('retry-after'));
    try {
      return JSON.parse(text);
    } catch {
      throw new LLMError('invalid_response', 'Provider returned a non-JSON body');
    }
  } catch (err) {
    if (err instanceof LLMError) throw err;
    if ((err as Error).name === 'AbortError') throw new LLMError('timeout', `No response within ${timeoutMs / 1000}s (timeout)`);
    throw new LLMError('network', `Network error: ${(err as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}

/** Builds the error a simulated fault would produce — same shape as a real one. */
export function simulatedError(fault: SimulatedFault): LLMError {
  switch (fault) {
    case 'timeout':
      return new LLMError('timeout', '[simulated] No response within 15s (timeout)', undefined, undefined, true);
    case 'rate_limit':
      return new LLMError('rate_limit', '[simulated] Rate limited by provider (HTTP 429)', 429, undefined, true);
    case 'invalid_key':
      return new LLMError('auth', '[simulated] Invalid API key (HTTP 401) — not retried', 401, undefined, true);
    case 'server_error':
      return new LLMError('server', '[simulated] Provider outage (HTTP 503)', 503, undefined, true);
  }
}
