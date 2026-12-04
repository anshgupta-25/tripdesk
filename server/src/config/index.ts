import { randomBytes } from 'crypto';
/**
 * Central configuration. Every environment variable is read HERE and nowhere else,
 * so it is easy to see what the server depends on.
 */
import path from 'path';
import dotenv from 'dotenv';

// server/src/config (dev) and server/dist/config (prod) are three levels below the repo root.
const ROOT_DIR = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true });

const isProduction = process.env.NODE_ENV === 'production';

function resolveJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret !== 'change-me-to-a-long-random-string') return secret;
  if (isProduction) {
    // No secret configured (e.g. a container without .env): use a random one so the app still starts safely.
    // Logins are invalidated on restart; set JWT_SECRET to keep them.
    console.warn('[config] JWT_SECRET not set — generated a random secret for this run.');
    return randomBytes(48).toString('hex');
  }
  console.warn('[config] JWT_SECRET not set — using an insecure development secret.');
  return 'dev-only-insecure-secret';
}

export const config = {
  rootDir: ROOT_DIR,
  isProduction,
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: '8h',
  databasePath: path.resolve(ROOT_DIR, process.env.DATABASE_PATH ?? 'server/data/tripdesk.db'),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  clientDistDir: path.join(ROOT_DIR, 'client', 'dist'),
  /** Per-user daily AI budget and overall project AI budget, in rupees. */
  dailyBudgetInr: Number(process.env.DAILY_BUDGET_INR ?? 5),
  projectBudgetInr: Number(process.env.PROJECT_BUDGET_INR ?? 200),

  llm: {
    /** Abort a provider call that takes longer than this. */
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS ?? 15000),
    /** Retries per provider on retryable errors (429 / 5xx / timeout / network). */
    maxRetries: 2,
    /** API keys — read here, used only by server/src/llm/adapters. Never sent to the browser. */
    keys: {
      gemini: process.env.GEMINI_API_KEY ?? '',
      groq: process.env.GROQ_API_KEY ?? '',
      openrouter: process.env.OPENROUTER_API_KEY ?? '',
    },
    /** Model per provider (overridable because providers retire models often). */
    models: {
      gemini: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      groq: process.env.GROQ_MODEL || 'qwen/qwen3.8-27b',
      openrouter: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct',
    },
  },
} as const;
