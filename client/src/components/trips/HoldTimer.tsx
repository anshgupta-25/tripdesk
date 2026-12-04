import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Counts down a seat hold (5 minutes, set by the server) and calls onExpire at zero. */
export function HoldTimer({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const [msLeft, setMsLeft] = useState(() => Date.parse(expiresAt) - Date.now());

  useEffect(() => {
    const id = setInterval(() => {
      const left = Date.parse(expiresAt) - Date.now();
      setMsLeft(left);
      if (left <= 0) {
        clearInterval(id);
        onExpire();
      }
    }, 250);
    return () => clearInterval(id);
  }, [expiresAt, onExpire]);

  const total = Math.max(0, Math.ceil(msLeft / 1000));
  const urgent = total <= 60;
  const share = Math.min(1, Math.max(0, msLeft / (5 * 60_000)));

  return (
    <div className={cn('rounded-2xl border p-3', urgent ? 'border-rose-300 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10' : 'border-amber-200 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-400/10')}>
      <div className="flex items-center justify-between text-sm">
        <span className={cn('flex items-center gap-1.5 font-medium', urgent ? 'text-rose-700 dark:text-rose-300' : 'text-amber-800 dark:text-amber-200')}>
          <Timer className="size-4" /> Seats held for you
        </span>
        <span className={cn('font-display text-lg font-semibold tabular-nums', urgent ? 'text-rose-700 dark:text-rose-300' : 'text-amber-900 dark:text-amber-100')}>
          {Math.floor(total / 60)}:{String(total % 60).padStart(2, '0')}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
        <div className={cn('h-full rounded-full transition-[width] duration-300', urgent ? 'bg-rose-500' : 'bg-amber-500')} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}
