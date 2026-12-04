import { motion } from 'framer-motion';
import { ArrowRight, Sparkles, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { TripOption } from '@/lib/types';
import { cn, formatDate, formatInr, formatTime } from '@/lib/utils';
import { ClassBadge, ModePill } from './labels';
import { RouteLine } from './RouteLine';

export function TripCard({ trip, index = 0, onSelect }: { trip: TripOption; index?: number; onSelect: () => void }) {
  const fewLeft = trip.seats_left <= 5;
  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.06 }}
      whileHover={{ y: -2 }}
      className={cn(
        'glass group relative overflow-hidden rounded-2xl p-5 transition-shadow hover:shadow-[0_18px_50px_-20px_rgb(15_27_61/0.3)]',
        trip.best_match && 'ring-2 ring-accent/60',
      )}
    >
      {trip.best_match && (
        <div className="bg-sunset absolute right-0 top-0 flex items-center gap-1 rounded-bl-2xl px-3 py-1 text-[11px] font-semibold text-white">
          <Sparkles className="size-3" /> Best match
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <ModePill mode={trip.mode} />
        <span className="text-sm font-semibold text-ink">{trip.operator_name}</span>
        <ClassBadge travelClass={trip.class} />
      </div>

      <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-4">
          <div className="text-left">
            <p className="font-display text-2xl font-semibold tabular-nums text-ink">{formatTime(trip.departure_at)}</p>
            <p className="text-xs text-ink-muted">{trip.from_city}</p>
          </div>
          <RouteLine mode={trip.mode} durationMin={trip.duration_min} />
          <div className="text-right">
            <p className="font-display text-2xl font-semibold tabular-nums text-ink">{formatTime(trip.arrival_at)}</p>
            <p className="text-xs text-ink-muted">
              {trip.to_city}
              {formatDate(trip.arrival_at) !== formatDate(trip.departure_at) && <span className="ml-1 text-accent-ink">+1</span>}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-5 border-t border-line pt-4 sm:w-56 sm:flex-col sm:items-end sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
          <div className="sm:text-right">
            <p className="font-display text-2xl font-bold text-ink">{formatInr(trip.fare_inr)}</p>
            <p className="text-[11px] text-ink-faint">per seat</p>
            {trip.over_budget && <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">Over your budget</p>}
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className={cn('inline-flex items-center gap-1 text-xs font-medium', fewLeft ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>
              <Users className="size-3.5" /> {trip.seats_left} seats left
            </span>
            <Button size="sm" onClick={onSelect} className="group/btn">
              Select seats <ArrowRight className="size-3.5 transition-transform group-hover/btn:translate-x-0.5" />
            </Button>
          </div>
        </div>
      </div>
    </motion.article>
  );
}
