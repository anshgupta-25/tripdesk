/** Workflow runs/steps, AI usage, LLM cache and prompt versions. */
import { db } from '../connection';

// ---------- workflow runs & steps ----------
export interface WorkflowRunRow {
  id: number;
  user_id: number;
  user_name?: string;
  raw_input: string;
  final_status: string | null;
  total_tokens: number;
  total_cost_inr: number;
  created_at: string;
}

export interface WorkflowStepRow {
  id: number;
  run_id: number;
  step_order: number;
  stage: string;
  status: string;
  model: string | null;
  provider: string | null;
  selection_reason: string | null;
  input_summary: string | null;
  output_json: string | null;
  validation_result: string | null;
  error: string | null;
  tokens_in: number;
  tokens_out: number;
  cost_inr: number;
  duration_ms: number;
  created_at: string;
}

export type NewStep = Partial<Omit<WorkflowStepRow, 'id' | 'run_id' | 'step_order' | 'created_at'>> & { stage: string; status: string };

export function createRun(userId: number, rawInput: string): number {
  return Number(db.prepare('INSERT INTO workflow_runs (user_id, raw_input) VALUES (?, ?)').run(userId, rawInput).lastInsertRowid);
}

export function finishRun(runId: number, status: string): void {
  db.prepare(
    `UPDATE workflow_runs SET final_status = ?,
       total_tokens = (SELECT COALESCE(SUM(tokens_in + tokens_out), 0) FROM workflow_steps WHERE run_id = ?),
       total_cost_inr = (SELECT COALESCE(SUM(cost_inr), 0) FROM workflow_steps WHERE run_id = ?)
     WHERE id = ?`,
  ).run(status, runId, runId, runId);
}

export function addStep(runId: number, step: NewStep): number {
  const order = (db.prepare('SELECT COALESCE(MAX(step_order), 0) + 1 AS n FROM workflow_steps WHERE run_id = ?').get(runId) as { n: number }).n;
  const info = db
    .prepare(
      `INSERT INTO workflow_steps (run_id, step_order, stage, status, model, provider, selection_reason, input_summary,
         output_json, validation_result, error, tokens_in, tokens_out, cost_inr, duration_ms)
       VALUES (@run_id, @step_order, @stage, @status, @model, @provider, @selection_reason, @input_summary,
         @output_json, @validation_result, @error, @tokens_in, @tokens_out, @cost_inr, @duration_ms)`,
    )
    .run({
      run_id: runId,
      step_order: order,
      model: null,
      provider: null,
      selection_reason: null,
      input_summary: null,
      output_json: null,
      validation_result: null,
      error: null,
      tokens_in: 0,
      tokens_out: 0,
      cost_inr: 0,
      duration_ms: 0,
      ...step,
    });
  return Number(info.lastInsertRowid);
}

export function getRun(runId: number): WorkflowRunRow | undefined {
  return db.prepare('SELECT r.*, u.name AS user_name FROM workflow_runs r JOIN users u ON u.id = r.user_id WHERE r.id = ?').get(runId) as WorkflowRunRow | undefined;
}

export function listSteps(runId: number): WorkflowStepRow[] {
  return db.prepare('SELECT * FROM workflow_steps WHERE run_id = ? ORDER BY step_order').all(runId) as WorkflowStepRow[];
}

export function listRuns(opts: { status?: string; limit?: number } = {}): WorkflowRunRow[] {
  const where = opts.status ? 'WHERE r.final_status = @status' : '';
  return db
    .prepare(`SELECT r.*, u.name AS user_name FROM workflow_runs r JOIN users u ON u.id = r.user_id ${where} ORDER BY r.id DESC LIMIT @limit`)
    .all({ status: opts.status, limit: opts.limit ?? 100 }) as WorkflowRunRow[];
}

/** The output_json of the last step with this stage (e.g. the comparison used by the review queue). */
export function lastStepOutput<T>(runId: number, stage: string): T | null {
  const row = db.prepare('SELECT output_json FROM workflow_steps WHERE run_id = ? AND stage = ? ORDER BY step_order DESC LIMIT 1').get(runId, stage) as
    | { output_json: string | null }
    | undefined;
  return row?.output_json ? (JSON.parse(row.output_json) as T) : null;
}

// ---------- AI usage ----------
export interface UsageRow {
  user_id: number | null;
  provider: string;
  model: string;
  task: string;
  attempt: number;
  success: boolean;
  error: string | null;
  tokens_in: number;
  tokens_out: number;
  cost_inr: number;
  latency_ms: number;
}

export function insertAiUsage(u: UsageRow): void {
  db.prepare(
    `INSERT INTO ai_usage (user_id, provider, model, task, attempt, success, error, tokens_in, tokens_out, cost_inr, latency_ms)
     VALUES (@user_id, @provider, @model, @task, @attempt, @success, @error, @tokens_in, @tokens_out, @cost_inr, @latency_ms)`,
  ).run({ ...u, success: u.success ? 1 : 0 });
}

export function spentByUserSince(userId: number, sinceUtc: string): number {
  return (db.prepare('SELECT COALESCE(SUM(cost_inr), 0) AS s FROM ai_usage WHERE user_id = ? AND created_at >= ?').get(userId, sinceUtc) as { s: number }).s;
}

export function spentTotal(): number {
  return (db.prepare('SELECT COALESCE(SUM(cost_inr), 0) AS s FROM ai_usage').get() as { s: number }).s;
}

export function usageByModel() {
  return db
    .prepare(
      `SELECT provider, model, COUNT(*) AS calls, SUM(success) AS ok_calls, SUM(tokens_in) AS tokens_in, SUM(tokens_out) AS tokens_out,
         ROUND(SUM(cost_inr), 4) AS cost_inr, ROUND(AVG(latency_ms)) AS avg_latency_ms
       FROM ai_usage GROUP BY provider, model ORDER BY calls DESC`,
    )
    .all();
}

export function usageByDay(days = 14) {
  return db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day, provider, ROUND(SUM(cost_inr), 4) AS cost_inr, SUM(tokens_in + tokens_out) AS tokens, COUNT(*) AS calls
       FROM ai_usage WHERE created_at >= date('now', ?) GROUP BY day, provider ORDER BY day`,
    )
    .all(`-${days} days`);
}

export function usageByUser() {
  return db
    .prepare(
      `SELECT u.name, COUNT(a.id) AS calls, ROUND(COALESCE(SUM(a.cost_inr), 0), 4) AS cost_inr
       FROM ai_usage a JOIN users u ON u.id = a.user_id GROUP BY a.user_id ORDER BY cost_inr DESC`,
    )
    .all();
}

export function recentUsage(limit = 50) {
  return db.prepare('SELECT * FROM ai_usage ORDER BY id DESC LIMIT ?').all(limit);
}

export function runStatusCounts() {
  return db.prepare('SELECT COALESCE(final_status, \'running\') AS status, COUNT(*) AS count FROM workflow_runs GROUP BY final_status').all();
}

// ---------- cache ----------
export function cacheGet<T>(hash: string): T | null {
  const row = db.prepare('SELECT response_json FROM llm_cache WHERE hash = ?').get(hash) as { response_json: string } | undefined;
  return row ? (JSON.parse(row.response_json) as T) : null;
}

export function cachePut(hash: string, value: unknown): void {
  db.prepare('INSERT OR REPLACE INTO llm_cache (hash, response_json) VALUES (?, ?)').run(hash, JSON.stringify(value));
}

export function cacheClear(): void {
  db.prepare('DELETE FROM llm_cache').run();
}

// ---------- prompt versions ----------
export function registerPromptVersion(name: string, version: string, content: string): void {
  db.prepare('INSERT OR IGNORE INTO prompt_versions (name, version, content) VALUES (?, ?, ?)').run(name, version, content);
}

export function listPromptVersions() {
  return db.prepare('SELECT id, name, version, length(content) AS chars, created_at FROM prompt_versions ORDER BY name, version').all();
}
