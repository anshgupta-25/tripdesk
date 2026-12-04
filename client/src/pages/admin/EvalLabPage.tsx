import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, ChevronDown, Download, FlaskConical, Loader2, Play, PlayCircle, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { RunDrawer } from '@/components/admin/RunDrawer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api, errorMessage } from '@/lib/api';
import { formatCost } from '@/lib/assistant';
import { cn } from '@/lib/utils';

interface EvalCase {
  id: number;
  name: string;
  input: string;
  expected: string;
}
interface EvalResult extends EvalCase {
  actual: string;
  passed: boolean;
  checks: { label: string; pass: boolean; detail?: string }[];
  run_ids: number[];
  cost_inr: number;
  duration_ms: number;
  error?: string;
}

export function EvalLabPage() {
  const [cases, setCases] = useState<EvalCase[]>([]);
  const [results, setResults] = useState<Record<number, EvalResult>>({});
  const [running, setRunning] = useState<Set<number>>(new Set());
  const [allBusy, setAllBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [drawer, setDrawer] = useState<number | null>(null);

  useEffect(() => {
    api<{ cases: EvalCase[] }>('/admin/eval/cases').then(({ cases }) => setCases(cases)).catch((e) => toast.error(errorMessage(e)));
  }, []);

  async function runOne(id: number) {
    setRunning((s) => new Set(s).add(id));
    try {
      const { result } = await api<{ result: EvalResult }>(`/admin/eval/run/${id}`, { method: 'POST' });
      setResults((r) => ({ ...r, [id]: result }));
      return result;
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRunning((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  async function runAll() {
    setAllBusy(true);
    setResults({});
    let passed = 0;
    for (const c of cases) {
      const r = await runOne(c.id); // one by one so the table fills live
      if (r?.passed) passed++;
      await new Promise((res) => setTimeout(res, 800));
    }
    setAllBusy(false);
    toast[passed === cases.length ? 'success' : 'error'](`${passed}/${cases.length} tests passed`);
  }

  const done = Object.values(results);
  const passed = done.filter((r) => r.passed).length;
  const cost = done.reduce((s, r) => s + r.cost_inr, 0);

  function download(kind: 'json' | 'csv') {
    const rows = cases.map((c) => results[c.id]).filter(Boolean);
    let blob: Blob;
    if (kind === 'json') {
      blob = new Blob([JSON.stringify({ ran_at: new Date().toISOString(), passed, total: cases.length, cost_inr: cost, results: rows }, null, 2)], { type: 'application/json' });
    } else {
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [['id', 'name', 'input', 'expected', 'actual', 'passed', 'checks', 'cost_inr', 'duration_ms', 'run_ids'].join(',')];
      for (const r of rows) lines.push([r.id, r.name, r.input, r.expected, r.actual, r.passed, r.checks.map((c) => `${c.pass ? 'PASS' : 'FAIL'} ${c.label}`).join(' | '), r.cost_inr, r.duration_ms, r.run_ids.join(' ')].map(esc).join(','));
      blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tripdesk-eval-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${kind}`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight text-ink">
            <FlaskConical className="size-7 text-accent" /> Evaluation Lab
          </h1>
          <p className="mt-1 max-w-2xl text-ink-muted">Ten scripted scenarios run through the real pipeline — real models where possible, injected faults and scripted replies where a failure has to be forced.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" disabled={!done.length} onClick={() => download('json')}><Download className="size-3.5" /> JSON</Button>
          <Button variant="secondary" size="sm" disabled={!done.length} onClick={() => download('csv')}><Download className="size-3.5" /> CSV</Button>
          <Button onClick={runAll} loading={allBusy}><PlayCircle className="size-4" /> Run all 10</Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Card className="p-5"><p className="text-xs text-ink-faint">Passed</p><p className={cn('mt-1 font-display text-3xl font-semibold', done.length && passed === done.length ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink')}>{passed}<span className="text-lg text-ink-faint">/{cases.length}</span></p></Card>
        <Card className="p-5"><p className="text-xs text-ink-faint">Run</p><p className="mt-1 font-display text-3xl font-semibold text-ink">{done.length}</p></Card>
        <Card className="p-5"><p className="text-xs text-ink-faint">AI cost of this run</p><p className="mt-1 font-display text-3xl font-semibold text-ink">{formatCost(cost)}</p></Card>
      </div>

      <div className="space-y-3">
        {cases.map((c, i) => {
          const r = results[c.id];
          const busy = running.has(c.id);
          const expanded = open === c.id;
          return (
            <motion.div key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <Card className={cn('overflow-hidden', r && (r.passed ? 'ring-1 ring-emerald-500/30' : 'ring-1 ring-rose-500/40'))}>
                <div className="flex items-start gap-4 p-4">
                  <div className="mt-0.5">
                    {busy ? <Loader2 className="size-6 animate-spin text-accent" /> : r ? r.passed ? <CheckCircle2 className="size-6 text-emerald-500" /> : <XCircle className="size-6 text-rose-500" /> : <span className="grid size-6 place-items-center rounded-full bg-surface-2 text-xs font-semibold text-ink-muted">{c.id}</span>}
                  </div>
                  <button className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => setOpen(expanded ? null : c.id)}>
                    <p className="font-semibold text-ink">#{c.id} · {c.name}</p>
                    <p className="mt-0.5 line-clamp-1 text-sm text-ink-muted">{c.input}</p>
                    {r && <p className={cn('mt-1 line-clamp-2 text-xs', r.passed ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400')}>{r.error ?? r.actual}</p>}
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    {r && <span className="hidden text-[11px] tabular-nums text-ink-faint sm:inline">{(r.duration_ms / 1000).toFixed(1)}s · {formatCost(r.cost_inr)}</span>}
                    <Button size="sm" variant="secondary" onClick={() => runOne(c.id)} disabled={busy || allBusy}><Play className="size-3.5" /> Run</Button>
                    <ChevronDown className={cn('size-4 cursor-pointer text-ink-faint transition-transform', expanded && 'rotate-180')} onClick={() => setOpen(expanded ? null : c.id)} />
                  </div>
                </div>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
                      <div className="grid gap-4 border-t border-line bg-surface-2/40 p-4 text-sm md:grid-cols-2">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Input</p>
                          <p className="mt-1 text-ink">{c.input}</p>
                          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-faint">Expected</p>
                          <p className="mt-1 text-ink">{c.expected}</p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Checks</p>
                          {r ? (
                            <ul className="mt-1 space-y-1">
                              {r.checks.map((ch) => (
                                <li key={ch.label} className="flex gap-2 text-[13px]">
                                  {ch.pass ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-rose-500" />}
                                  <span className="text-ink">{ch.label}{ch.detail && <span className="block text-xs text-ink-muted">{ch.detail}</span>}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-1 text-ink-muted">Not run yet.</p>
                          )}
                          {r && r.run_ids.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {r.run_ids.map((id) => (
                                <button key={id} onClick={() => setDrawer(id)} className="cursor-pointer rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-accent ring-1 ring-line hover:ring-accent/40">trace run #{id}</button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Card>
            </motion.div>
          );
        })}
      </div>
      <RunDrawer runId={drawer} onClose={() => setDrawer(null)} />
    </div>
  );
}
