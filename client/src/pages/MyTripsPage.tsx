import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Luggage } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { BookingCard } from '@/components/bookings/BookingCard';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { Spinner } from '@/components/ui/spinner';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Booking } from '@/lib/types';
import { formatInr, pnr } from '@/lib/utils';

type Tab = 'upcoming' | 'past' | 'cancelled';

export function MyTripsPage() {
  const { refresh } = useAuth();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [tab, setTab] = useState<Tab>('upcoming');
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<{ bookings: Booking[] }>('/bookings/mine')
      .then(({ bookings }) => setBookings(bookings))
      .catch((err) => toast.error(errorMessage(err)));
  }, []);
  useEffect(load, [load]);

  const groups = useMemo(() => {
    const now = Date.now();
    const all = bookings ?? [];
    return {
      upcoming: all.filter((b) => !['cancelled', 'rejected'].includes(b.status) && Date.parse(b.departure_at) > now).reverse(),
      past: all.filter((b) => !['cancelled', 'rejected'].includes(b.status) && Date.parse(b.departure_at) <= now),
      cancelled: all.filter((b) => ['cancelled', 'rejected'].includes(b.status)),
    };
  }, [bookings]);

  async function confirmCancel() {
    if (!cancelling) return;
    setBusy(true);
    try {
      const { booking } = await api<{ booking: Booking }>(`/bookings/${cancelling.id}/cancel`, { method: 'POST' });
      toast.success(booking.refund_inr > 0 ? `Cancelled · ${formatInr(booking.refund_inr)} refunded to your wallet` : 'Cancelled');
      setCancelling(null);
      await refresh();
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const list = groups[tab];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">My trips</h1>
          <p className="mt-1 text-ink-muted">Tickets, past journeys and cancellations.</p>
        </div>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upcoming', label: `Upcoming (${groups.upcoming.length})` },
            { value: 'past', label: `Past (${groups.past.length})` },
            { value: 'cancelled', label: `Cancelled (${groups.cancelled.length})` },
          ]}
        />
      </div>

      {bookings === null ? (
        <div className="grid place-items-center py-20"><Spinner className="size-7" /></div>
      ) : list.length === 0 ? (
        <Card className="flex flex-col items-center px-6 py-16 text-center">
          <Luggage className="size-10 text-ink-faint" />
          <p className="mt-3 text-ink-muted">Nothing here yet.</p>
          <Link to="/" className="mt-4"><Button>Plan a trip</Button></Link>
        </Card>
      ) : (
        <ul className="space-y-3">
          <AnimatePresence initial={false}>
            {list.map((b, i) => (
              <BookingCard key={b.id} booking={b} index={i} onCancel={tab === 'upcoming' ? () => setCancelling(b) : undefined} />
            ))}
          </AnimatePresence>
        </ul>
      )}

      <Dialog open={!!cancelling} onClose={() => setCancelling(null)} title={`Cancel ${cancelling ? pnr(cancelling.id) : ''}?`}>
        {cancelling?.refund_quote && (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted">{cancelling.from_city} → {cancelling.to_city} · {cancelling.passenger_count} seat(s)</p>
            <div className="rounded-2xl bg-surface-2 p-4">
              <div className="flex justify-between text-sm"><span className="text-ink-muted">Paid</span><span>{formatInr(cancelling.total_fare_inr)}</span></div>
              <div className="mt-2 flex justify-between text-sm font-semibold text-ink">
                <span>Refund ({cancelling.refund_quote.refund_percent}%)</span>
                <span className="text-emerald-600 dark:text-emerald-400">{formatInr(cancelling.refund_quote.refund_inr)}</span>
              </div>
              <p className="mt-2 text-xs text-ink-faint">{cancelling.refund_quote.reason}</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCancelling(null)}>Keep booking</Button>
              <Button variant="danger" loading={busy} onClick={confirmCancel}>Cancel booking</Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
