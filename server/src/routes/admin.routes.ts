import { Router } from 'express';
import { config } from '../config';
import { MODEL_CATALOG } from '../config/models';
import {
  cacheClear,
  listAllBookings,
  listAuditLog,
  listPromptVersions,
  listRoutes,
  listRuns,
  listTripsForAdmin,
  recentUsage,
  runStatusCounts,
  spentTotal,
  usageByDay,
  usageByModel,
  usageByUser,
  writeAuditLog,
} from '../db';
import { EVAL_CASES, runAllEvals, runEvalCase } from '../eval/cases';
import { getRunView, reviewRun } from '../orchestrator/pipeline';
import { currentUser, requireAuth, requireRole } from '../auth/middleware';
import { adminTripsQuerySchema, createTripSchema, idParamSchema, reviewSchema, updateTripSchema } from '../schemas/api.schemas';
import { createTrip, dashboardStats, updateTrip } from '../services/admin.service';
import { releaseExpiredHolds } from '../services/booking.service';
import { istDayRangeUtc } from '../utils/time';

/** Everything here is operator-only. */
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('admin'));

adminRouter.get('/stats', (_req, res) => {
  releaseExpiredHolds();
  res.json({ stats: dashboardStats() });
});

adminRouter.get('/bookings', (_req, res) => {
  res.json({ bookings: listAllBookings() });
});

adminRouter.get('/routes', (_req, res) => {
  res.json({ routes: listRoutes() });
});

adminRouter.get('/trips', (req, res) => {
  const q = adminTripsQuerySchema.parse(req.query);
  const [start, end] = istDayRangeUtc(q.date);
  res.json({ trips: listTripsForAdmin(start, end, q.route_id ?? null) });
});

adminRouter.post('/trips', (req, res) => {
  res.status(201).json({ trip: createTrip(currentUser(req), createTripSchema.parse(req.body)) });
});

adminRouter.patch('/trips/:id', (req, res) => {
  const id = idParamSchema.parse(req.params.id);
  res.json({ trip: updateTrip(currentUser(req), id, updateTripSchema.parse(req.body)) });
});

// ---------- AI operations: runs, review queue, audit, usage, evaluation ----------

adminRouter.get('/runs', (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  res.json({ runs: listRuns({ status, limit: 200 }) });
});

adminRouter.get('/runs/:id', (req, res) => {
  res.json(getRunView(idParamSchema.parse(req.params.id), currentUser(req)));
});

/** Review queue: approve Model A / Model B reading, or reject. */
adminRouter.post('/runs/:id/review', (req, res) => {
  const body = reviewSchema.parse(req.body);
  res.json({ result: reviewRun(currentUser(req), idParamSchema.parse(req.params.id), body.decision, body.note) });
});

adminRouter.get('/audit', (_req, res) => {
  res.json({ audit: listAuditLog(300) });
});

adminRouter.get('/usage', (_req, res) => {
  res.json({
    by_model: usageByModel(),
    by_day: usageByDay(14),
    by_user: usageByUser(),
    recent: recentUsage(60),
    run_statuses: runStatusCounts(),
    prompts: listPromptVersions(),
    budget: { daily_per_user_inr: config.dailyBudgetInr, project_inr: config.projectBudgetInr, project_spent_inr: spentTotal() },
    models: MODEL_CATALOG,
  });
});

adminRouter.post('/cache/clear', (req, res) => {
  cacheClear();
  writeAuditLog({ actorId: currentUser(req).id, action: 'cache.cleared', entity: 'llm_cache', entityId: null });
  res.json({ ok: true });
});

adminRouter.get('/eval/cases', (_req, res) => {
  res.json({ cases: EVAL_CASES.map(({ id, name, input, expected }) => ({ id, name, input, expected })) });
});

adminRouter.post('/eval/run/:id', async (req, res) => {
  res.json({ result: await runEvalCase(idParamSchema.parse(req.params.id)) });
});

adminRouter.post('/eval/run-all', async (req, res) => {
  const report = await runAllEvals();
  writeAuditLog({ actorId: currentUser(req).id, action: 'eval.run_all', entity: 'evaluation', entityId: null, details: { passed: report.passed, total: report.total, cost_inr: report.cost_inr } });
  res.json(report);
});
