/**
 * Provider health: a provider with 3+ real failures in the last 2 minutes is treated as
 * "unhealthy" and skipped by the router until it recovers. Simulated (test) faults are not counted.
 */
import type { ProviderName } from './types';

const WINDOW_MS = 2 * 60_000;
const THRESHOLD = 3;
const failures = new Map<ProviderName, number[]>();

export function recordFailure(provider: ProviderName): void {
  const now = Date.now();
  const recent = (failures.get(provider) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  failures.set(provider, recent);
}

export function recordSuccess(provider: ProviderName): void {
  failures.delete(provider);
}

export function isHealthy(provider: ProviderName): boolean {
  const now = Date.now();
  return (failures.get(provider) ?? []).filter((t) => now - t < WINDOW_MS).length < THRESHOLD;
}
