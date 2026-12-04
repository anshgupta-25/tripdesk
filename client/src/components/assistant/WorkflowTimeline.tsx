import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Check, ChevronDown, CircleDashed, Clock, Database, Loader2, SkipForward, X } from 'lucide-react';
import { formatCost, PROVIDER_LABEL, stageLabel, STAGES, type WorkflowStep } from '@/lib/assistant';
import { cn } from '@/lib/utils';

const ICON = {
  ok: { icon: Check, cls: 'bg-emerald-500 text-white' },
  warning: { icon: AlertTriangle, cls: 'bg-amber-500 text-white' },
  error: { icon: X, cls: 'bg-rose-500 text-white' },
  skipped: { icon: SkipForward, cls: 'bg-surface-2 text-ink-faint ring-1 ring-line' },
  pending: { icon: Clock, cls: 'bg-sky-500 text-white' },
  cached: { icon: Database, cls: 'bg-violet-500 text-white' },
} as const;

/** Stage strip: one dot per pipeline stage, coloured by the worst status recorded for it. */
export function StageStrip({ steps, running }: { steps: WorkflowStep[]; running?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {STAGES.map((s, i) => {
        const mine = steps.filter((x) => x.stage === s.key);
        const status = running !== undefined ? (i < running ? 'ok' : i === running ? 'running' : 'todo') : worst(mine);
        return (
          <div key={s.key} title={s.label} className="flex items-center gap-1">
            <span
              className={cn(
                'grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[9px] font-semibold uppercase tracking-wide transition-colors',
                status === 'ok' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                status === 'warning' && 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                status === 'error' && 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
                status === 'cached' && 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
                status === 'pending' && 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
                status === 'running' && 'bg-accent text-white',
                (status === 'todo' || status === 'skipped' || status === 'none') && 'bg-surface-2 text-ink-faint',
              )}
            >
              {status === 'running' ? <Loader2 className="size-3 animate-spin" /> : s.short}
            </span>
            {i < STAGES.length - 1 && <span className="h-px w-1.5 bg-line" />}
          </div>
        );
      })}
    </div>
  );
}

function worst(steps: WorkflowStep[]): string {
  if (!steps.length) return 'none';
  for (const s of ['error', 'warning', 'pending', 'cached', 'ok', 'skipped']) if (steps.some((x) => x.status === s)) return s;
  return 'none';
}

/** Full vertical timeline of recorded steps: model, why it was chosen, tokens, cost, timing. */
export function WorkflowTimeline({ steps, compact }: { steps: WorkflowStep[]; compact?: boolean }) {
  const visible = steps.filter((s) => s.stage !== 'response');
  return (
    <ol className="relative space-y-1">
      {visible.map((s, i) => (
        <TimelineItem key={s.id} step={s} last={i === visible.length - 1} compact={compact} />
      ))}
    </ol>
  );
}

function TimelineItem({ step, last, compact }: { step: WorkflowStep; last: boolean; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const meta = ICON[step.status] ?? { icon: CircleDashed, cls: 'bg-surface-2 text-ink-faint' };
  const Icon = meta.icon;
  const hasDetail = Boolean(step.output_json || step.error || step.selection_reason);
  return (
    <li className="relative flex gap-3">
      {!last && <span className="absolute left-[11px] top-7 h-[calc(100%-12px)] w-px bg-line" />}
      <span className={cn('relative z-10 mt-1 grid size-6 shrink-0 place-items-center rounded-full', meta.cls)}>
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 pb-2">
        <button type="button" onClick={() => hasDetail && setOpen((o) => !o)} className={cn('flex w-full items-start gap-2 text-left', hasDetail && 'cursor-pointer')}>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 text-[13px] font-semibold text-ink">
              {stageLabel(step.stage)}
              {step.provider && (
                <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                  {PROVIDER_LABEL[step.provider] ?? step.provider} · {step.model}
                </span>
              )}
            </p>
            {step.input_summary && <p className={cn('text-xs text-ink-muted', compact && 'line-clamp-1')}>{step.input_summary}</p>}
            {step.validation_result && (
              <p className={cn('mt-0.5 text-xs font-medium', step.status === 'error' ? 'text-rose-600 dark:text-rose-400' : step.status === 'warning' ? 'text-amber-700 dark:text-amber-300' : 'text-ink')}>
                {step.validation_result}
              </p>
            )}
          </div>
          <div className="shrink-0 text-right text-[10px] tabular-nums text-ink-faint">
            {step.tokens_in + step.tokens_out > 0 && <p>{step.tokens_in + step.tokens_out} tok · {formatCost(step.cost_inr)}</p>}
            {step.duration_ms > 0 && <p>{step.duration_ms} ms</p>}
          </div>
          {hasDetail && <ChevronDown className={cn('mt-1 size-3.5 shrink-0 text-ink-faint transition-transform', open && 'rotate-180')} />}
        </button>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="mt-2 space-y-2 rounded-xl bg-surface-2/70 p-3 text-[11px]">
                {step.selection_reason && (
                  <p>
                    <span className="font-semibold text-ink">Why this model: </span>
                    <span className="text-ink-muted">{step.selection_reason}</span>
                  </p>
                )}
                {step.error && <p className="font-mono text-rose-600 dark:text-rose-400">{step.error}</p>}
                {step.output_json && <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all font-mono text-ink-muted">{pretty(step.output_json)}</pre>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </li>
  );
}

function pretty(json: string) {
  try {
    return JSON.stringify(JSON.parse(json), null, 2).slice(0, 4000);
  } catch {
    return json;
  }
}
