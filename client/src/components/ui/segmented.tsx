import { motion } from 'framer-motion';
import { useId } from 'react';
import { cn } from '@/lib/utils';

/** Pill-style toggle group with a sliding highlight. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = 'md',
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: React.ComponentType<{ className?: string }> }[];
  className?: string;
  size?: 'sm' | 'md';
}) {
  const id = useId();
  return (
    <div className={cn('inline-flex rounded-xl bg-surface-2 p-1', className)} role="radiogroup">
      {options.map(({ value: v, label, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'relative flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors',
            size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-sm',
            value === v ? 'text-ink' : 'text-ink-muted hover:text-ink',
          )}
        >
          {value === v && (
            <motion.span
              layoutId={`seg-${id}`}
              className="absolute inset-0 rounded-lg bg-surface shadow-sm ring-1 ring-line"
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          <span className="relative flex items-center gap-1.5">
            {Icon && <Icon className="size-3.5" />}
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}
