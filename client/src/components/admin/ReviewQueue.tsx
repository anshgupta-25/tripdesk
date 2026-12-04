import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Eye, X } from 'lucide-react';
import { toast } from 'sonner';
import { ModelComparison } from '@/components/assistant/ModelComparison';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { api, errorMessage } from '@/lib/api';
import type { AssistantResult, WorkflowRun } from '@/lib/assistant';
import { formatDate, formatTime } from '@/lib/utils';
import { RunDrawer } from './RunDrawer';

/** Runs where Model A and Model B disagreed on a critical field. Admin approves A, B or rejects. */
export function ReviewQueue({ onChange }: { onChange?: () => void }) {
  const [runs, setRuns] = useState<WorkflowRun[] | null>(null);
  const [details, setDetails] = useState<Record<number, AssistantResult | null>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(() => {
    api<{ runs: WorkflowRun[] }>('/admin/runs?status=pending_review')
      .then(async ({ runs }) => {
        setRuns(runs);
        const entries = await Promise.all(runs.slice(0, 20).map((r) => api<{ result: AssistantResult | null }>(`/admin/runs/${r.id}`).then((x) => [r.id, x.result] as const)));
        setDetails(Object.fromEntries(entries));
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, []);
  useEffect(load, [load]);

  async function decide(id: number, decision: 'approve_a' | 'approve_b' | 'reject') {
    setBusy(id);
    try {
      const { result } = await api<{ result: AssistantResult }>(`/admin/runs/${id}/review`, { method: 'POST', body: { decision } });
      toast.success(decision === 'reject' ? `Run #${id} rejected` : `Run #${id} approved → ${result.status.replace(/_/g, ' ')}`);
      load();
      onChange?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (!runs) return <div className="grid place-items-center py-8"><Spinner /></div>;
  if (!runs.length) return <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-ink-muted">All clear — no AI disagreements waiting for review.</p>;

  return (
    <>
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {runs.map((run) => {
            const r = details[run.id];
            return (
              <motion.li key={run.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-ink-faint">
                      Run #{run.id} · {run.user_name} · {formatDate(run.created_at)} {formatTime(run.created_at)}
                    </p>
                    <p className="mt-1 line-clamp-2 text-sm font-medium text-ink">“{run.raw_input}”</p>
                    {r?.comparison && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">Disagree on: {r.comparison.critical_disagreements.join(', ').replace(/_/g, ' ')}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setOpen(run.id)}>
                      <Eye className="size-3.5" /> Pipeline
                    </Button>
                    <Button size="sm" variant="secondary" loading={busy === run.id} onClick={() => decide(run.id, 'approve_a')}>
                      <Check className="size-3.5" /> Approve A{r?.review_choices[0] ? `: ${r.review_choices[0].label}` : ''}
                    </Button>
                    <Button size="sm" variant="secondary" loading={busy === run.id} onClick={() => decide(run.id, 'approve_b')}>
                      <Check className="size-3.5" /> Approve B{r?.review_choices[1] ? `: ${r.review_choices[1].label}` : ''}
                    </Button>
                    <Button size="sm" variant="danger" loading={busy === run.id} onClick={() => decide(run.id, 'reject')}>
                      <X className="size-3.5" /> Reject
                    </Button>
                  </div>
                </div>
                {r && <div className="mt-3"><ModelComparison result={r} /></div>}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      <RunDrawer runId={open} onClose={() => setOpen(null)} />
    </>
  );
}
