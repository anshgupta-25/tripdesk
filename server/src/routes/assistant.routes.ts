import { Router } from 'express';
import { currentUser, requireAuth } from '../auth/middleware';
import { budgetFor } from '../llm/budget';
import { getRunView, runAssistant } from '../orchestrator/pipeline';
import { askSchema, idParamSchema } from '../schemas/api.schemas';

/** The chat endpoint. Simulation flags are NOT accepted here (askSchema is strict). */
export const assistantRouter = Router();
assistantRouter.use(requireAuth);

assistantRouter.post('/ask', async (req, res) => {
  const body = askSchema.parse(req.body);
  const result = await runAssistant(currentUser(req), body);
  res.json({ result, steps: getRunView(result.run_id, currentUser(req)).steps });
});

assistantRouter.get('/runs/:id', (req, res) => {
  res.json(getRunView(idParamSchema.parse(req.params.id), currentUser(req)));
});

assistantRouter.get('/budget', (req, res) => {
  res.json({ budget: budgetFor(currentUser(req).id) });
});
