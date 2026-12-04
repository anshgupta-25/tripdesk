import { motion } from 'framer-motion';
import { ArrowRight, CalendarDays, Clock, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { BookingStatusBadge, ModeIcon } from '@/components/trips/labels';
import type { Booking } from '@/lib/types';
import { CLASS_LABELS, cityCode, formatDate, formatInr, formatTime, pnr } from '@/lib/utils';

/** Compact trip card for "My Trips" and the home page. */
export function BookingCard({ booking, index = 0, onCancel }: { booking: Booking; index?: number; onCancel?: () => void }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05 }}
      className="glass overflow-hidden rounded-2xl"
    >
      <div className="flex flex-col sm:flex-row">
        <div className="bg-dusk flex items-center gap-3 px-5 py-4 text-white sm:w-56 sm:flex-col sm:items-start sm:justify-center">
          <div className="flex items-center gap-2 font-display text-2xl font-bold tracking-tight">
            {cityCode(booking.from_city)}
            <ArrowRight className="size-4 text-white/60" />
            {cityCode(booking.to_city)}
          </div>
          <p className="text-xs text-white/70">
            {booking.from_city} → {booking.to_city}
          </p>
        </div>

        <div className="flex flex-1 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-ink">
                <ModeIcon mode={booking.mode} className="size-4 text-accent" /> {booking.operator_name}
              </span>
              <BookingStatusBadge status={booking.status} />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" /> {formatDate(booking.departure_at)}</span>
              <span className="inline-flex items-center gap-1"><Clock className="size-3.5" /> {formatTime(booking.departure_at)}</span>
              <span className="inline-flex items-center gap-1"><Users className="size-3.5" /> {booking.passenger_count} · seats {booking.passengers.map((p) => p.seat_no).join(', ')}</span>
              <span>{CLASS_LABELS[booking.class]}</span>
              <span className="font-mono text-ink-faint">{pnr(booking.id)}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:flex-col sm:items-end">
            <p className="font-display text-xl font-bold text-ink">{formatInr(booking.total_fare_inr)}</p>
            <div className="flex gap-2">
              {onCancel && booking.refund_quote?.allowed && (booking.status === 'confirmed' || booking.status === 'held') && (
                <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
              )}
              <Link to={`/booking/${booking.id}`}>
                <Button size="sm" variant="secondary">View ticket</Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </motion.li>
  );
}
