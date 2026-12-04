import { Router } from 'express';
import { config } from '../config';
import { pingDatabase } from '../db';
import { pingProviders } from '../llm/gateway';

/**
 * GET /api/health          -> database check (fast, for uptime monitors)
 * GET /api/health?deep=1   -> also pings each LLM provider with its key (lists models, no tokens used)
 */
export const healthRouter = Router();
healthRouter.get('/', async (req, res) => {
  let database: 'ok' | 'error' = 'error';
  try {
    database = pingDatabase() ? 'ok' : 'error';
  } catch (err) {
    console.error('[health] database check failed', err);
  }
  const providers = req.query.deep ? await pingProviders() : undefined;
  const anyProvider = !providers || Object.values(providers).some((p) => p.status === 'ok');
  const healthy = database === 'ok' && anyProvider;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    checks: { database, ...(providers ? { providers } : {}) },
    models: config.llm.models,
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
  });
});
