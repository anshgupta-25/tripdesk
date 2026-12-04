import { BusFront, TrainFront } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { BookingStatus, Mode, TravelClass } from '@/lib/types';
import { CLASS_LABELS, cn, humanize } from '@/lib/utils';

export function ModeIcon({ mode, className }: { mode: Mode; className?: string }) {
  const Icon = mode === 'bus' ? BusFront : TrainFront;
  return <Icon className={className} />;
}

export function ModePill({ mode }: { mode: Mode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
        mode === 'bus'
          ? 'bg-orange-100 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300'
          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300',
      )}
    >
      <ModeIcon mode={mode} className="size-3" /> {mode}
    </span>
  );
}

export function ClassBadge({ travelClass }: { travelClass: TravelClass }) {
  const ac = travelClass.startsWith('ac') || travelClass === '3ac' || travelClass === '2ac' || travelClass === 'chair_car';
  return (
    <Badge
      className={
        ac
          ? 'bg-sky-50 text-sky-700 ring-sky-600/15 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/20'
          : 'bg-surface-2 text-ink-muted ring-line'
      }
    >
      {ac && <span className="text-[10px]">❄</span>}
      {CLASS_LABELS[travelClass]}
    </Badge>
  );
}

const STATUS_STYLES: Record<BookingStatus, string> = {
  held: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20',
  confirmed: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  cancelled: 'bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-400/10 dark:text-rose-300 dark:ring-rose-400/20',
  pending_review: 'bg-violet-50 text-violet-700 ring-violet-600/15 dark:bg-violet-400/10 dark:text-violet-300 dark:ring-violet-400/20',
  rejected: 'bg-stone-100 text-stone-600 ring-stone-500/15 dark:bg-stone-400/10 dark:text-stone-300 dark:ring-stone-400/20',
};
const STATUS_DOTS: Record<BookingStatus, string> = {
  held: 'bg-amber-500',
  confirmed: 'bg-emerald-500',
  cancelled: 'bg-rose-500',
  pending_review: 'bg-violet-500',
  rejected: 'bg-stone-400',
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return (
    <Badge className={STATUS_STYLES[status]}>
      <span className={cn('size-1.5 rounded-full', STATUS_DOTS[status])} />
      {humanize(status)}
    </Badge>
  );
}
