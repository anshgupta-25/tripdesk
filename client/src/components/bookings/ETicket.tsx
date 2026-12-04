import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { Logo } from '@/components/brand/Logo';
import { ModeIcon } from '@/components/trips/labels';
import type { Booking } from '@/lib/types';
import { CLASS_LABELS, cityCode, cn, formatDuration, formatInr, formatLongDate, formatTime, pnr } from '@/lib/utils';

/** Boarding-pass style e-ticket. Everything shown comes from the server's booking record. */
export function ETicket({ booking }: { booking: Booking }) {
  const duration = Math.round((Date.parse(booking.arrival_at) - Date.parse(booking.departure_at)) / 60000);
  const qrValue = JSON.stringify({ pnr: pnr(booking.id), trip: booking.trip_id, seats: booking.passengers.map((p) => p.seat_no) });
  const stamp =
    booking.status === 'confirmed' ? { text: 'Confirmed', cls: 'text-emerald-500 border-emerald-500' }
    : booking.status === 'cancelled' ? { text: 'Cancelled', cls: 'text-rose-500 border-rose-500' }
    : { text: booking.status.replace('_', ' '), cls: 'text-amber-500 border-amber-500' };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, rotateX: 8 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ type: 'spring', stiffness: 120, damping: 18 }}
      className="print-area relative mx-auto w-full max-w-3xl overflow-hidden rounded-[28px] bg-surface shadow-[0_30px_80px_-30px_rgb(15_27_61/0.45)] ring-1 ring-line"
    >
      {/* Header band */}
      <div className="bg-dusk relative px-7 pb-8 pt-6 text-white">
        <div className="flex items-center justify-between">
          <Logo light />
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-[0.2em] text-white/60">E-ticket · PNR</p>
            <p className="font-display text-xl font-semibold tracking-wider">{pnr(booking.id)}</p>
          </div>
        </div>

        <div className="mt-7 flex items-center gap-4">
          <div>
            <p className="font-display text-5xl font-bold tracking-tight">{cityCode(booking.from_city)}</p>
            <p className="text-sm text-white/70">{booking.from_city}</p>
            <p className="mt-1 font-display text-lg font-semibold">{formatTime(booking.departure_at)}</p>
          </div>
          <div className="flex flex-1 flex-col items-center gap-1.5">
            <div className="flex w-full items-center">
              <span className="h-px flex-1 border-t-2 border-dashed border-white/40" />
              <span className="bg-sunset mx-2 grid size-10 place-items-center rounded-full shadow-lg">
                <ModeIcon mode={booking.mode} className="size-5" />
              </span>
              <span className="h-px flex-1 border-t-2 border-dashed border-white/40" />
            </div>
            <span className="text-xs text-white/70">{formatDuration(duration)}</span>
          </div>
          <div className="text-right">
            <p className="font-display text-5xl font-bold tracking-tight">{cityCode(booking.to_city)}</p>
            <p className="text-sm text-white/70">{booking.to_city}</p>
            <p className="mt-1 font-display text-lg font-semibold">{formatTime(booking.arrival_at)}</p>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-[1fr_auto_220px]">
        {/* Details */}
        <div className="space-y-5 p-7">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Info label="Date" value={formatLongDate(booking.departure_at)} wide />
            <Info label="Operator" value={booking.operator_name} />
            <Info label="Class" value={CLASS_LABELS[booking.class]} />
            <Info label="Travellers" value={String(booking.passenger_count)} />
            <Info label="Booked by" value={booking.user_name} />
          </div>

          <div className="overflow-hidden rounded-2xl border border-line">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-[11px] uppercase tracking-wider text-ink-faint">
                <tr>
                  <th className="px-4 py-2 font-semibold">Passenger</th>
                  <th className="px-4 py-2 font-semibold">Age / Sex</th>
                  <th className="px-4 py-2 text-right font-semibold">Seat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {booking.passengers.map((p) => (
                  <tr key={p.seat_no}>
                    <td className="px-4 py-2.5 font-medium text-ink">{p.name}</td>
                    <td className="px-4 py-2.5 text-ink-muted">{p.age} / {p.gender}</td>
                    <td className="px-4 py-2.5 text-right font-display font-semibold text-accent-ink">{p.seat_no}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Perforation */}
        <div className="relative hidden md:block">
          <div className="absolute -top-4 left-1/2 size-8 -translate-x-1/2 rounded-full bg-canvas" />
          <div className="mx-4 h-full border-l-2 border-dashed border-line" />
          <div className="absolute -bottom-4 left-1/2 size-8 -translate-x-1/2 rounded-full bg-canvas" />
        </div>

        {/* Stub */}
        <div className="flex flex-col items-center justify-center gap-4 border-t-2 border-dashed border-line p-7 md:border-t-0">
          <div className="rounded-2xl bg-white p-3 ring-1 ring-line">
            <QRCodeSVG value={qrValue} size={132} fgColor="#0f1b3d" level="M" />
          </div>
          <div className="text-center">
            <p className="text-[11px] uppercase tracking-wider text-ink-faint">{booking.status === 'cancelled' ? 'Refunded' : 'Total paid'}</p>
            <p className="font-display text-2xl font-bold text-ink">
              {formatInr(booking.status === 'cancelled' ? booking.refund_inr : booking.total_fare_inr)}
            </p>
          </div>
          <span className={cn('-rotate-6 rounded-lg border-2 px-3 py-1 font-display text-sm font-bold uppercase tracking-widest', stamp.cls)}>
            {stamp.text}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

function Info({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn(wide && 'col-span-2 sm:col-span-3')}>
      <p className="text-[11px] uppercase tracking-wider text-ink-faint">{label}</p>
      <p className="mt-0.5 font-medium text-ink">{value}</p>
    </div>
  );
}
