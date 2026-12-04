import { motion } from 'framer-motion';
import { TrainFront } from 'lucide-react';
import { buildLayout, POSITION_SHORT, type SeatGroup } from '@/lib/seatLayout';
import type { Seat, TravelClass } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * Clickable seat map for buses (2+2 seater, 2+1 sleeper decks) and train coaches (bays).
 * Colours: free = outline, selected = sunset gradient, booked = greyed & disabled.
 */
export function SeatMap({
  travelClass,
  seats,
  selected,
  onToggle,
}: {
  travelClass: TravelClass;
  seats: Seat[];
  selected: string[];
  onToggle: (seatNo: string) => void;
}) {
  const layout = buildLayout(travelClass, seats.length);
  const bySeat = new Map(seats.map((s) => [s.seat_no, s]));

  return (
    <div>
      <div className={cn('grid gap-4', layout.vehicle === 'train' ? 'sm:grid-cols-2' : layout.groups.length > 1 ? 'sm:grid-cols-2' : '')}>
        {layout.groups.map((group, gi) => (
          <Group
            key={group.title}
            group={group}
            vehicle={layout.vehicle}
            showFront={gi === 0}
            bySeat={bySeat}
            selected={selected}
            onToggle={onToggle}
          />
        ))}
      </div>
      <Legend />
    </div>
  );
}

function Group({
  group,
  vehicle,
  showFront,
  bySeat,
  selected,
  onToggle,
}: {
  group: SeatGroup;
  vehicle: 'bus' | 'train';
  showFront: boolean;
  bySeat: Map<string, Seat>;
  selected: string[];
  onToggle: (seatNo: string) => void;
}) {
  return (
    <div className={cn('rounded-3xl border-2 border-line bg-surface-2/50 p-4', vehicle === 'bus' && 'rounded-t-[2.5rem]')}>
      <div className="mb-3 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
        <span>{group.title}</span>
        {showFront && (vehicle === 'bus' ? <SteeringWheel /> : <TrainFront className="size-4" />)}
      </div>
      <div className="space-y-2">
        {group.rows.map((row, ri) => (
          <div key={ri} className="flex justify-center gap-2">
            {row.map((cell, ci) => {
              if (cell.kind === 'aisle') return <div key={ci} className="w-5 shrink-0" />;
              if (cell.kind === 'gap') return <div key={ci} className={cn('shrink-0', group.berth ? 'h-9 w-14' : 'size-10')} />;
              const seat = bySeat.get(cell.seatNo);
              if (!seat) return <div key={ci} className="size-10" />;
              return (
                <SeatButton
                  key={ci}
                  seat={seat}
                  berth={group.berth}
                  selected={selected.includes(seat.seat_no)}
                  onClick={() => onToggle(seat.seat_no)}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function SeatButton({ seat, berth, selected, onClick }: { seat: Seat; berth: boolean; selected: boolean; onClick: () => void }) {
  const tag = POSITION_SHORT[seat.position];
  return (
    <motion.button
      type="button"
      disabled={seat.is_booked}
      onClick={onClick}
      whileTap={{ scale: 0.9 }}
      animate={selected ? { scale: [1, 1.08, 1] } : { scale: 1 }}
      title={`Seat ${seat.seat_no} · ${seat.position.replace('_', ' ')}${seat.is_booked ? ' · booked' : ''}`}
      aria-pressed={selected}
      aria-label={`Seat ${seat.seat_no}, ${seat.position.replace('_', ' ')}${seat.is_booked ? ', booked' : ''}`}
      className={cn(
        'relative flex shrink-0 cursor-pointer flex-col items-center justify-center rounded-lg border-2 text-[11px] font-semibold leading-none transition-colors',
        berth ? 'h-9 w-14' : 'size-10 rounded-t-xl',
        seat.is_booked && 'cursor-not-allowed border-transparent bg-line/70 text-ink-faint/70 [background-image:repeating-linear-gradient(135deg,transparent,transparent_4px,rgb(0_0_0/0.04)_4px,rgb(0_0_0/0.04)_8px)]',
        !seat.is_booked && !selected && 'border-line-strong bg-surface text-ink hover:border-accent hover:text-accent',
        selected && 'bg-sunset border-transparent text-white shadow-[0_6px_16px_-6px_rgb(255_94_98/0.8)]',
      )}
    >
      <span>{seat.seat_no}</span>
      {tag && <span className={cn('mt-0.5 text-[8px] font-medium opacity-70')}>{tag}</span>}
    </motion.button>
  );
}

function Legend() {
  const item = (cls: string, label: string) => (
    <span className="flex items-center gap-1.5">
      <span className={cn('size-3.5 rounded border-2', cls)} /> {label}
    </span>
  );
  return (
    <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
      {item('border-line-strong bg-surface', 'Available')}
      {item('bg-sunset border-transparent', 'Selected')}
      {item('border-transparent bg-line', 'Booked')}
      <span className="text-ink-faint">W window · A aisle · LB/MB/UB lower/middle/upper · SL/SU side berths</span>
    </div>
  );
}

function SteeringWheel() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Driver">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 14v7M10 12H3.5M14 12h6.5" />
    </svg>
  );
}
