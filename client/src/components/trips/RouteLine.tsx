import type { Mode } from '@/lib/types';
import { cn, formatDuration } from '@/lib/utils';
import { ModeIcon } from './labels';

/** Departure ●┈┈┈[bus]┈┈┈● arrival, with the duration under the vehicle. */
export function RouteLine({ mode, durationMin, className }: { mode: Mode; durationMin: number; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col items-center gap-1', className)}>
      <div className="flex w-full items-center">
        <span className="size-2.5 shrink-0 rounded-full border-2 border-accent bg-surface" />
        <span className="h-px flex-1 border-t-2 border-dashed border-line-strong" />
        <span className="mx-1 grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink">
          <ModeIcon mode={mode} className="size-3.5" />
        </span>
        <span className="h-px flex-1 border-t-2 border-dashed border-line-strong" />
        <span className="size-2.5 shrink-0 rounded-full bg-accent" />
      </div>
      <span className="text-[11px] font-medium text-ink-faint">{formatDuration(durationMin)}</span>
    </div>
  );
}
