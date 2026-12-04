import { cn } from '@/lib/utils';

/** Route-pin mark + wordmark. */
export function Logo({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 32 32" className="size-9 shrink-0 drop-shadow-[0_4px_10px_rgb(255_94_98/0.35)]" aria-hidden>
        <defs>
          <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff8a4c" />
            <stop offset="1" stopColor="#e8456b" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="10" fill="url(#logo-g)" />
        <path d="M8 21c4-9 12-9 16-9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 4.2" />
        <circle cx="8" cy="21" r="2.6" fill="#fff" />
        <path d="M24 8.5a3.5 3.5 0 0 1 3.5 3.5c0 2.6-3.5 6-3.5 6s-3.5-3.4-3.5-6A3.5 3.5 0 0 1 24 8.5z" fill="#fff" />
      </svg>
      <span className={cn('font-display text-xl font-semibold tracking-tight', light ? 'text-white' : 'text-ink')}>
        Trip<span className="text-sunset">Desk</span>
      </span>
    </div>
  );
}
