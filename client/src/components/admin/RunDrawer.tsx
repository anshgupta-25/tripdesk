import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { ModelComparison } from '@/components/assistant/ModelComparison';
import { StageStrip, WorkflowTimeline } from '@/components/assistant/WorkflowTimeline';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/api';
import { formatCost, STATUS_META, type AssistantResult, type WorkflowRun, type WorkflowStep } from '@/lib/assistant';

/** Slide-over with the full recorded pipeline of one run. */
export function RunDrawer({ runId, onClose }: { runId: number | null; onClose: () => void }) {
  const [data, setData] = useState<{ run: WorkflowRun; steps: WorkflowStep[]; result: AssistantResult | null } | null>(null);
  useEffect(() => {
    setData(null);
    if (runId) api<{ run: WorkflowRun; steps: WorkflowStep[]; result: AssistantResult | null }>(`/admin/runs/${runId}`).then(setData);
  }, [runId]);

  return (
    <AnimatePresence>
      {runId && (
        <motion.div className="fixed inset-0 z-50 flex justify-end bg-navy/30 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.aside
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-2xl overflow-y-auto border-l border-line bg-canvas p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-ink-faint">Workflow run #{runId}{data ? ` · ${data.run.user_name}` : ''}</p>
                <h2 className="mt-1 font-display text-lg font-semibold text-ink">Pipeline trace</h2>
              </div>
              <button onClick={onClose} className="cursor-pointer rounded-lg p-1.5 text-ink-faint hover:bg-surface-2 hover:text-ink" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            {!data ? (
              <div className="grid place-items-center py-20"><Spinner /></div>
            ) : (
              <div className="mt-5 space-y-5">
                <div className="rounded-2xl bg-surface p-4 ring-1 ring-line">
                  <p className="whitespace-pre-line text-sm text-ink">“{data.run.raw_input.slice(0, 800)}{data.run.raw_input.length > 800 ? '…' : ''}”</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    {data.run.final_status && <Badge className={STATUS_META[data.run.final_status]?.tone}>{STATUS_META[data.run.final_status]?.label ?? data.run.final_status}</Badge>}
                    <span>{data.run.total_tokens.toLocaleString()} tokens · {formatCost(data.run.total_cost_inr)}</span>
                  </div>
                  {data.result && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface-2/70 p-3 text-xs text-ink-muted">🤖 {data.result.reply}</p>}
                </div>
                <StageStrip steps={data.steps} />
                {data.result?.final && <ModelComparison result={data.result} />}
                <WorkflowTimeline steps={data.steps} />
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
