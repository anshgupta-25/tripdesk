import { useEffect, useMemo, useState } from 'react';
import { Activity, Coins, Cpu, Gauge, ScrollText, Workflow, type LucideIcon } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { RunDrawer } from '@/components/admin/RunDrawer';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { Spinner } from '@/components/ui/spinner';
import { api, errorMessage } from '@/lib/api';
import { formatCost, PROVIDER_LABEL, STATUS_META, type WorkflowRun } from '@/lib/assistant';
import { cn, formatDate, formatTime } from '@/lib/utils';

interface Usage {
  by_model: { provider: string; model: string; calls: number; ok_calls: number; tokens_in: number; tokens_out: number; cost_inr: number; avg_latency_ms: number }[];
  by_day: { day: string; provider: string; cost_inr: number; tokens: number; calls: number }[];
  by_user: { name: string; calls: number; cost_inr: number }[];
  recent: { id: number; provider: string; model: string; task: string; attempt: number; success: number; error: string | null; tokens_in: number; tokens_out: number; cost_inr: number; latency_ms: number; created_at: string }[];
  run_statuses: { status: string; count: number }[];
  prompts: { id: number; name: string; version: string; chars: number; created_at: string }[];
  budget: { daily_per_user_inr: number; project_inr: number; project_spent_inr: number };
}
interface AuditRow {
  id: number;
  actor_name: string | null;
  action: string;
  entity: string;
  entity_id: number | null;
  details_json: string | null;
  created_at: string;
}

const PROVIDER_COLOR: Record<string, string> = { gemini: '#4f7cff', groq: '#ff6a3d', openrouter: '#14b8a6', mock: '#a78bfa' };
const STATUS_COLOR: Record<string, string> = {
  options_ready: '#10b981', booked: '#059669', needs_clarification: '#0ea5e9', conflict_detected: '#f59e0b', pending_review: '#8b5cf6',
  no_route: '#94a3b8', unsupported: '#cbd5e1', rejected: '#f43f5e', failed: '#e11d48', blocked_budget: '#be123c',
};

export function AuditUsagePage() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [tab, setTab] = useState<'runs' | 'calls' | 'audit' | 'prompts'>('runs');
  const [openRun, setOpenRun] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([api<Usage>('/admin/usage'), api<{ audit: AuditRow[] }>('/admin/audit'), api<{ runs: WorkflowRun[] }>('/admin/runs')])
      .then(([u, a, r]) => {
        setUsage(u);
        setAudit(a.audit);
        setRuns(r.runs);
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, []);

  const byDay = useMemo(() => {
    const map = new Map<string, Record<string, number | string>>();
    for (const row of usage?.by_day ?? []) {
      const d = map.get(row.day) ?? { day: row.day.slice(5) };
      d[row.provider] = Number(row.cost_inr);
      map.set(row.day, d);
    }
    return [...map.values()];
  }, [usage]);

  if (!usage) return <div className="grid place-items-center py-24"><Spinner className="size-7" /></div>;

  const totalCalls = usage.by_model.reduce((s, m) => s + m.calls, 0);
  const okCalls = usage.by_model.reduce((s, m) => s + m.ok_calls, 0);
  const totalTokens = usage.by_model.reduce((s, m) => s + m.tokens_in + m.tokens_out, 0);
  const providers = [...new Set(usage.by_day.map((d) => d.provider))];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Audit & AI usage</h1>
        <p className="mt-1 text-ink-muted">Every model call, its cost in rupees, every pipeline run and every booking decision.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon={Coins} label="AI spend (project)" value={`₹${usage.budget.project_spent_inr.toFixed(2)}`} hint={`of ₹${usage.budget.project_inr} budget · ₹${usage.budget.daily_per_user_inr}/user/day`} />
        <Stat icon={Cpu} label="Model calls" value={totalCalls.toLocaleString()} hint={`${totalCalls ? Math.round((okCalls / totalCalls) * 100) : 0}% succeeded (rest = retried/fell back)`} />
        <Stat icon={Activity} label="Tokens" value={totalTokens.toLocaleString()} hint="input + output, all providers" />
        <Stat icon={Workflow} label="Pipeline runs" value={usage.run_statuses.reduce((s, r) => s + r.count, 0).toLocaleString()} hint={`${runs.filter((r) => r.final_status === 'pending_review').length} pending review`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>AI cost per day (₹)</CardTitle>
            <CardDescription>Stacked by provider — last 14 days</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byDay}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--ink-faint)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--ink-faint)' }} axisLine={false} tickLine={false} width={44} />
                <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, fontSize: 12 }} formatter={(v) => `₹${Number(v).toFixed(4)}`} />
                <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => PROVIDER_LABEL[v] ?? v} />
                {providers.map((p, i) => (
                  <Bar key={p} dataKey={p} stackId="a" fill={PROVIDER_COLOR[p] ?? '#64748b'} radius={i === providers.length - 1 ? [6, 6, 0, 0] : 0} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Run outcomes</CardTitle>
            <CardDescription>Final status of every assistant run</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={usage.run_statuses} dataKey="count" nameKey="status" innerRadius={55} outerRadius={90} paddingAngle={2}>
                  {usage.run_statuses.map((s) => <Cell key={s.status} fill={STATUS_COLOR[s.status] ?? '#94a3b8'} />)}
                </Pie>
                <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, fontSize: 12 }} formatter={(v, n) => [v, STATUS_META[String(n)]?.label ?? n]} />
                <Legend wrapperStyle={{ fontSize: 11 }} formatter={(v) => STATUS_META[v]?.label ?? v} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Per model</CardTitle>
          <CardDescription>Calls, success rate, tokens, cost and average latency</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-faint">
              <tr>{['Provider', 'Model', 'Calls', 'Success', 'Tokens in / out', 'Cost', 'Avg latency'].map((h) => <th key={h} className="pb-2 pr-4 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {usage.by_model.map((m) => (
                <tr key={m.model}>
                  <td className="py-2 pr-4"><span className="inline-flex items-center gap-2 font-medium text-ink"><span className="size-2 rounded-full" style={{ background: PROVIDER_COLOR[m.provider] }} />{PROVIDER_LABEL[m.provider] ?? m.provider}</span></td>
                  <td className="py-2 pr-4 font-mono text-xs text-ink-muted">{m.model}</td>
                  <td className="py-2 pr-4 tabular-nums">{m.calls}</td>
                  <td className="py-2 pr-4 tabular-nums">{Math.round((m.ok_calls / m.calls) * 100)}%</td>
                  <td className="py-2 pr-4 tabular-nums text-ink-muted">{(m.tokens_in ?? 0).toLocaleString()} / {(m.tokens_out ?? 0).toLocaleString()}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatCost(m.cost_inr ?? 0)}</td>
                  <td className="py-2 pr-4 tabular-nums text-ink-muted">{m.avg_latency_ms} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Logs</CardTitle>
          <Segmented
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'runs', label: 'Pipeline runs', icon: Workflow },
              { value: 'calls', label: 'AI calls', icon: Cpu },
              { value: 'audit', label: 'Audit log', icon: ScrollText },
              { value: 'prompts', label: 'Prompts', icon: Gauge },
            ]}
          />
        </CardHeader>
        <CardContent className="max-h-[520px] overflow-auto">
          {tab === 'runs' && (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {runs.map((r) => (
                  <tr key={r.id} onClick={() => setOpenRun(r.id)} className="cursor-pointer hover:bg-surface-2/60">
                    <td className="py-2 pr-3 text-xs text-ink-faint">#{r.id}</td>
                    <td className="py-2 pr-3 text-xs text-ink-muted">{formatDate(r.created_at)} {formatTime(r.created_at)}</td>
                    <td className="py-2 pr-3 text-xs">{r.user_name}</td>
                    <td className="max-w-md truncate py-2 pr-3 text-ink">{r.raw_input}</td>
                    <td className="py-2 pr-3">{r.final_status && <Badge className={STATUS_META[r.final_status]?.tone}>{STATUS_META[r.final_status]?.label ?? r.final_status}</Badge>}</td>
                    <td className="py-2 text-right text-xs tabular-nums text-ink-muted">{formatCost(r.total_cost_inr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'calls' && (
            <table className="w-full text-xs">
              <thead className="text-left text-ink-faint"><tr>{['Time', 'Provider', 'Task', 'Try', 'Result', 'Tokens', 'Cost', 'Latency'].map((h) => <th key={h} className="pb-2 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {usage.recent.map((c) => (
                  <tr key={c.id}>
                    <td className="py-1.5 pr-3 text-ink-faint">{formatTime(c.created_at)}</td>
                    <td className="py-1.5 pr-3 font-medium">{PROVIDER_LABEL[c.provider] ?? c.provider}</td>
                    <td className="py-1.5 pr-3">{c.task}</td>
                    <td className="py-1.5 pr-3 tabular-nums">{c.attempt}</td>
                    <td className={cn('max-w-xs truncate py-1.5 pr-3', c.success ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')} title={c.error ?? ''}>{c.success ? 'ok' : c.error}</td>
                    <td className="py-1.5 pr-3 tabular-nums">{c.tokens_in + c.tokens_out}</td>
                    <td className="py-1.5 pr-3 tabular-nums">{formatCost(c.cost_inr)}</td>
                    <td className="py-1.5 tabular-nums text-ink-muted">{c.latency_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'audit' && (
            <ul className="divide-y divide-line text-sm">
              {audit.map((a) => (
                <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 py-2">
                  <span className="text-xs tabular-nums text-ink-faint">{formatDate(a.created_at)} {formatTime(a.created_at)}</span>
                  <span className={cn('font-mono text-xs font-semibold', /rejected|failed|blocked/.test(a.action) ? 'text-rose-600 dark:text-rose-400' : 'text-ink')}>{a.action}</span>
                  <span className="text-xs text-ink-muted">{a.actor_name ?? 'system'} · {a.entity}{a.entity_id ? ` #${a.entity_id}` : ''}</span>
                  {a.details_json && a.details_json !== '{}' && <span className="w-full truncate font-mono text-[11px] text-ink-faint">{a.details_json}</span>}
                </li>
              ))}
            </ul>
          )}
          {tab === 'prompts' && (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-faint"><tr>{['Prompt', 'Version', 'Size', 'Registered'].map((h) => <th key={h} className="pb-2 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {usage.prompts.map((p) => (
                  <tr key={p.id}><td className="py-2 pr-3 font-medium">{p.name}</td><td className="py-2 pr-3 font-mono text-xs">{p.version}</td><td className="py-2 pr-3 text-xs text-ink-muted">{p.chars.toLocaleString()} chars</td><td className="py-2 text-xs text-ink-muted">{formatDate(p.created_at)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
      <RunDrawer runId={openRun} onClose={() => setOpenRun(null)} />
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <div className="bg-sunset grid size-9 place-items-center rounded-xl text-white"><Icon className="size-4" /></div>
        <p className="text-xs font-medium text-ink-faint">{label}</p>
      </div>
      <p className="mt-3 font-display text-2xl font-semibold text-ink">{value}</p>
      <p className="mt-1 text-[11px] text-ink-faint">{hint}</p>
    </Card>
  );
}
